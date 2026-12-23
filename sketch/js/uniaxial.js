// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Uniaxial crystals in the drawing plane (step P3 of the Physics in 2D
// track, docs/physics/uniaxial.md). DOM-free; sketch/js/raytrace.js traces
// the beam displacer with these functions.
//
// A wave in the crystal is described by its index vector N = n·k̂: its
// direction is the wave normal k̂ and its length the index n the wave sees.
// At a face the component of N along the face is conserved (phase matching
// across the boundary), so a face only has to solve for the component along
// its normal.
//
// Two orientations of the optic axis ĉ, the two in which the drawing plane is
// a plane of symmetry and s and p stay decoupled at every face:
//
//   in the plane   the ordinary wave is s (E out of the plane, ⟂ ĉ) and sees
//                  n_o in every direction; the extraordinary wave is p and
//                  obeys the index surface
//                      N_c² / n_o² + N_⊥² / n_e² = 1,
//                  N_c the component of N along ĉ and N_⊥ the in-plane
//                  component across it, which is 1/n(θ)² = cos²θ/n_o² +
//                  sin²θ/n_e² for a wave normal at θ to ĉ. Its energy
//                  (Poynting) direction is the normal to that surface,
//                      Ŝ ∝ (N_c / n_o²) ĉ + (N_⊥ / n_e²) ĉ⊥,
//                  which walks off k̂ by ρ, tan ρ = ½ n(θ)² (1/n_e² − 1/n_o²)
//                  sin 2θ. ρ > 0 means Ŝ lies further from the optic axis
//                  than k̂ (a negative crystal such as calcite); ρ < 0 nearer
//                  to it (a positive crystal such as YVO₄).
//   perpendicular  s has E along ĉ and sees n_e; p has E across ĉ and sees
//                  n_o (the ordinary wave). Both are isotropic in the plane:
//                  no walk-off.
//
// With N = N_t t̂ + q m̂ (t̂ along the face, m̂ the normal pointing to the
// side the wave travels into) the extraordinary index surface is a quadratic
// in q, a q² + b q + c = 0, solved in closed form (J. Lekner, "Reflection
// and refraction by uniaxial crystals", J. Phys.: Condens. Matter 3, 6121
// (1991)). Of its two roots the wave that carries energy into the side m̂
// points to is the one with Ŝ·m̂ > 0, which is 2 a q + b > 0: the root
// (−b + √D) / 2a. The other root is the wave travelling back, the one a
// face reflects into. D < 0 (no real root) means the face cannot transmit
// that wave: total reflection.
//
// Not modelled here: the Fresnel coefficients of an anisotropic face (the
// tracer applies the element's per-surface transmission), absorption, and
// any orientation of ĉ out of these two.

import { MATERIAL_RECORDS, fitIndex } from './materials/catalogue.js';

const EPS = 1e-12;

// The crystals a beam displacer offers: the catalogue's uniaxial records cut
// as displacers (α-BBO waits for a citable fit, issue #313 A3), and custom
// principal indices, the same at every wavelength.
export const DISPLACER_MATERIALS = Object.freeze(['calcite', 'yvo4']);
export const DISPLACER_MATERIAL_OPTIONS = Object.freeze([
  ...DISPLACER_MATERIALS.map(id => [id, MATERIAL_RECORDS.get(id).label]),
  ['custom', 'Custom indices'],
]);
// The lowest and highest custom index accepted: the tracer's optical path
// takes indices up to 3.
export const CUSTOM_INDEX_RANGE = Object.freeze([1.0, 3.0]);
const clampIndex = v => Math.min(CUSTOM_INDEX_RANGE[1], Math.max(CUSTOM_INDEX_RANGE[0], v));

// The principal indices of an element's crystal at a vacuum wavelength:
// { no, ne } (with `record` for a catalogue crystal), or { issue, range }
// where the crystal's fits do not cover the wavelength.
export function principalIndices(params, wavelengthNm) {
  const nm = Number(wavelengthNm);
  if (!(nm > 0)) return { issue: 'no wavelength' };
  if (params.material === 'custom') {
    const no = Number(params.noCustom), ne = Number(params.neCustom);
    if (!Number.isFinite(no) || !Number.isFinite(ne)) return { issue: 'no indices are set' };
    return { no: clampIndex(no), ne: clampIndex(ne) };
  }
  const id = DISPLACER_MATERIALS.includes(params.material) ? params.material : DISPLACER_MATERIALS[0];
  const record = MATERIAL_RECORDS.get(id);
  const no = fitIndex(record.ordinary, nm), ne = fitIndex(record.extraordinary, nm);
  if (no === null || ne === null) {
    const lo = Math.max(record.ordinary.range[0], record.extraordinary.range[0]);
    const hi = Math.min(record.ordinary.range[1], record.extraordinary.range[1]);
    return { issue: `${crystalName(record)} has index data only for ${lo}–${hi} nm`, range: [lo, hi] };
  }
  return { no, ne, record };
}
// "Calcite, CaCO₃" -> "Calcite".
export const crystalName = record => record.label.replace(/,.*$/, '');

const dot = (a, b) => a.x * b.x + a.y * b.y;
const unit = v => {
  const l = Math.hypot(v.x, v.y);
  return l > 0 ? { x: v.x / l, y: v.y / l } : null;
};
// ĉ⊥: ĉ turned by +90° in the plane.
const across = c => ({ x: -c.y, y: c.x });

// The extraordinary index for a wave normal at θ (radians) to the optic
// axis.
export function extraordinaryIndex(no, ne, thetaRad) {
  const c = Math.cos(thetaRad), s = Math.sin(thetaRad);
  return 1 / Math.sqrt(c * c / (no * no) + s * s / (ne * ne));
}

// The walk-off angle ρ (radians) of the extraordinary wave whose normal lies
// at θ to the optic axis; positive away from the axis.
export function walkoffAngle(no, ne, thetaRad) {
  const n = extraordinaryIndex(no, ne, thetaRad);
  return Math.atan(0.5 * n * n * (1 / (ne * ne) - 1 / (no * no)) * Math.sin(2 * thetaRad));
}

// The largest walk-off of a crystal and the wave-normal angle θ at which it
// occurs, tan θ = n_e / n_o: tan ρ_max = |n_o² − n_e²| / (2 n_o n_e).
export function maximumWalkoff(no, ne) {
  return {
    thetaRad: Math.atan(ne / no),
    rhoRad: Math.sign(no - ne) * Math.atan(Math.abs(no * no - ne * ne) / (2 * no * ne)),
  };
}

// The index a wave sees, its energy direction and its wave normal, for a
// wave of the given kind ('o' or 'e') whose index vector has the component
// `nt` along the face tangent `t`, travelling into the side the unit normal
// `m` points to. `crystal` is { no, ne, axis }: `axis` a unit vector in the
// plane, or null for an optic axis perpendicular to the plane. Returns
// { N, k, ray, index, phaseIndex } — N the index vector, k̂ its direction,
// `ray` the unit energy direction, `index` |N| and `phaseIndex` N·ray, the
// phase accumulated per unit length along the drawn ray — or null when no
// such wave exists (total reflection).
export function crystalWave(kind, nt, t, m, crystal) {
  const { no, ne, axis } = crystal;
  if (!(no > 0) || !(ne > 0) || !Number.isFinite(nt)) return null;
  // Isotropic in the plane: the ordinary wave with the axis in the plane;
  // both waves with the axis perpendicular (s sees n_e, p sees n_o).
  const isotropicIndex = !axis ? (kind === 'e' ? ne : no) : kind === 'o' ? no : null;
  if (isotropicIndex !== null) {
    const q2 = isotropicIndex * isotropicIndex - nt * nt;
    if (q2 < -EPS) return null;
    const q = Math.sqrt(Math.max(0, q2));
    const N = { x: nt * t.x + q * m.x, y: nt * t.y + q * m.y };
    const k = unit(N);
    if (!k) return null;
    return { N, k, ray: k, index: isotropicIndex, phaseIndex: isotropicIndex };
  }
  const c = axis, cp = across(c);
  const tc = dot(t, c), tp = dot(t, cp), mc = dot(m, c), mp = dot(m, cp);
  const io = 1 / (no * no), ie = 1 / (ne * ne);
  const a = mc * mc * io + mp * mp * ie;
  const b = 2 * nt * (tc * mc * io + tp * mp * ie);
  const c0 = nt * nt * (tc * tc * io + tp * tp * ie) - 1;
  const D = b * b - 4 * a * c0;
  if (D < -EPS || !(a > 0)) return null;
  const q = (-b + Math.sqrt(Math.max(0, D))) / (2 * a);
  const N = { x: nt * t.x + q * m.x, y: nt * t.y + q * m.y };
  const Nc = dot(N, c), Np = dot(N, cp);
  const ray = unit({ x: Nc * io * c.x + Np * ie * cp.x, y: Nc * io * c.y + Np * ie * cp.y });
  const k = unit(N);
  if (!ray || !k) return null;
  return { N, k, ray, index: Math.hypot(N.x, N.y), phaseIndex: dot(N, ray) };
}

// The face geometry the functions above take, from a surface's direction
// `along` (any vector along the face) and a normal `out` pointing out of the
// crystal.
export function faceFrame(along, out) {
  const t = unit(along), m = unit(out);
  return t && m ? { t, out: m, into: { x: -m.x, y: -m.y } } : null;
}

// Light arriving from an isotropic medium of index n1 along the unit
// direction d enters the crystal as the wave `kind`, or null (no such wave).
export function enterCrystal(kind, d, n1, frame, crystal) {
  return crystalWave(kind, n1 * dot(d, frame.t), frame.t, frame.into, crystal);
}

// A wave inside (index vector N) reaching a face: the direction it leaves in
// into an isotropic medium of index n2, or null where it is totally
// reflected.
export function leaveCrystal(N, n2, frame) {
  const nt = dot(N, frame.t);
  const q2 = n2 * n2 - nt * nt;
  if (q2 < 0) return null;
  return unit({ x: nt * frame.t.x + Math.sqrt(q2) * frame.out.x, y: nt * frame.t.y + Math.sqrt(q2) * frame.out.y });
}

// The wave a face reflects back into the crystal: the same kind (s and p do
// not mix in these orientations), the same component along the face.
export function reflectInCrystal(kind, N, frame, crystal) {
  return crystalWave(kind, dot(N, frame.t), frame.t, frame.into, crystal);
}

// The figures of a plate at normal incidence: the extraordinary wave normal
// lies along the face normal, so θ is the axis angle to that normal.
// Returns { thetaDeg, rhoDeg, displacementMm, ne_theta }. With the axis
// perpendicular to the plane there is no walk-off.
export function plateWalkoff(no, ne, axisToNormalDeg, lengthMm, axisInPlane = true) {
  if (!(no > 0) || !(ne > 0)) return null;
  if (!axisInPlane) return { thetaDeg: 90, rhoDeg: 0, displacementMm: 0, extraordinaryIndex: ne };
  const theta = axisToNormalDeg * Math.PI / 180;
  const rho = walkoffAngle(no, ne, theta);
  return {
    thetaDeg: axisToNormalDeg,
    rhoDeg: rho * 180 / Math.PI,
    displacementMm: lengthMm * Math.tan(rho),
    extraordinaryIndex: extraordinaryIndex(no, ne, theta),
  };
}

// ---------------------------------------------------------------------------
// The wave a ray inside the crystal carries, from its own direction.
//
// The tracer draws a ray along its energy direction Ŝ. The wave with that
// energy direction is unique: for the ordinary wave (and for both waves with
// the axis out of the plane) N = n Ŝ; for the extraordinary wave Ŝ is the
// normal of the index ellipse N_c²/n_o² + N_⊥²/n_e² = 1, whose gradient is
// (N_c/n_o², N_⊥/n_e²), so N_c = λ n_o² S_c, N_⊥ = λ n_e² S_⊥ with
// λ = 1/√(n_o² S_c² + n_e² S_⊥²). A ray just beside another (the Gaussian
// beam's companions) so gets its own wave, not its neighbour's.
export function waveFromDirection(kind, S, crystal) {
  const { no, ne, axis } = crystal;
  const s = unit(S);
  if (!s || !(no > 0) || !(ne > 0)) return null;
  const isotropicIndex = !axis ? (kind === 'e' ? ne : no) : kind === 'o' ? no : null;
  if (isotropicIndex !== null) return { x: isotropicIndex * s.x, y: isotropicIndex * s.y };
  const c = axis, cp = across(c);
  const Sc = dot(s, c), Sp = dot(s, cp);
  const lambda = 1 / Math.sqrt(no * no * Sc * Sc + ne * ne * Sp * Sp);
  const Nc = lambda * no * no * Sc, Np = lambda * ne * ne * Sp;
  return { x: Nc * c.x + Np * cp.x, y: Nc * c.y + Np * cp.y };
}

// The index a Gaussian beam carried by this wave diffracts with, in the
// drawing plane: the radius of curvature of the index curve at N. A paraxial
// beam's spread is set by how its plane-wave components' phase per unit
// length varies across them, which is that curvature; for an isotropic
// medium it is the circle's radius, n. For the ellipse with semi-axes n_o
// (along ĉ) and n_e (across it) the radius at (N_c, N_⊥) is
// n_o² n_e² (N_c²/n_o⁴ + N_⊥²/n_e⁴)^{3/2}. In the frame of the energy
// direction (widths across Ŝ, distance along it) the beam then follows the
// isotropic q law with this index (docs/physics/uniaxial.md).
export function beamIndex(kind, N, crystal) {
  const { no, ne, axis } = crystal;
  if (!axis || kind === 'o') return !axis && kind === 'e' ? ne : no;
  const c = axis, cp = across(c);
  const Nc = dot(N, c), Np = dot(N, cp);
  return no * no * ne * ne * (Nc * Nc / no ** 4 + Np * Np / ne ** 4) ** 1.5;
}

// The wave a crystal ray carries at another vacuum wavelength: the same
// tangential index at the face it entered by (light from a non-dispersive
// medium keeps it at every wavelength), and at each face that has reflected
// it since, the tangential component of the wave before. `wave` is the
// tracer's record: { kind, nt0, frames: [{ t, into }], params, axis }.
// Returns N, or null where the crystal's data or a face do not allow it.
export function waveAtWavelength(wave, wavelengthNm) {
  const indices = principalIndices(wave.params, wavelengthNm);
  if (indices.issue) return null;
  const crystal = { no: indices.no, ne: indices.ne, axis: wave.axis };
  let nt = wave.nt0, N = null;
  for (const frame of wave.frames) {
    if (N) nt = dot(N, frame.t);
    const w = crystalWave(wave.kind, nt, frame.t, frame.into, crystal);
    if (!w) return null;
    N = w.N;
  }
  return N;
}

// c in mm/fs.
const C_MM_PER_FS = 2.99792458e-4;
const NM_FS_PER_RAD = 2 * Math.PI * 299.792458; // λ (nm) = this / ω (rad/fs)
// The spectral phase ψ(ω) = (ω/c)·N(ω)·Δr a crystal ray gathers along the
// straight stretch Δr (mm), and its first two derivatives at the vacuum
// wavelength λ: the group delay (fs) and the GDD (fs²) of that stretch. The
// plane wave's own N at each frequency is used, so the variation of its
// direction with frequency (which, for the extraordinary wave, changes its
// index) is included. Central differences in ω with a step of 2·10⁻⁴ ω;
// null outside the crystal's data.
export function crystalStretchDispersion(wave, wavelengthNm, dr) {
  const w0 = NM_FS_PER_RAD / wavelengthNm, h = 2e-4 * w0;
  const psi = w => {
    const N = waveAtWavelength(wave, NM_FS_PER_RAD / w);
    return N ? (w / C_MM_PER_FS) * (N.x * dr.x + N.y * dr.y) : null;
  };
  const a = psi(w0 - h), b = psi(w0), c = psi(w0 + h);
  if (a === null || b === null || c === null) return null;
  return { delayFs: (c - a) / (2 * h), gddFs2: (c - 2 * b + a) / (h * h) };
}
