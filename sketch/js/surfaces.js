// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The app's rotationally symmetric surfaces, shared by the canvas (aspheric
// and thick lenses, lens groups, conic mirrors) and the lens designer: sag,
// normal, ray intersection and refraction. DOM-free. A surface sits at its own
// vertex, axis z, and is the even asphere
//
//   z(ρ) = c ρ / (1 + √(1 − (1+k) c² ρ)) + A4 ρ² + A6 ρ³ + … + A16 ρ⁸,
//
// written in ρ = x² + y² so that nothing divides by the radial distance on
// the axis (A4 multiplies r⁴). The canvas works in the meridional section,
// where ρ = r² and the axis is an element's local +x.
//
// Two intersections, for two uses (test/surfaces.test.js holds them to each
// other):
//   intersect           a ray in 3D, one crossing: a conic in closed form, a
//                       surface with polynomial terms by Newton iteration from
//                       its conic. For the designer, whose rays run through
//                       the surfaces in order.
//   meridionalCrossing  a ray in the section, the nearest crossing inside a
//                       finite aperture, found by isolating every root. For the
//                       canvas, where a ray can meet a face from either side,
//                       twice, or at a graze.
// A ray that cannot meet the surface is reported, never moved.

export const NEWTON_TOLERANCE_MM = 1e-12;
export const NEWTON_MAX_ITERATIONS = 40;

export function makeSurface({ radius = 0, conic = 0, asphere = [] } = {}) {
  const c = radius ? 1 / radius : 0;
  const a = asphere.map(v => Number(v) || 0);
  while (a.length && a[a.length - 1] === 0) a.pop();
  return { c, k: conic, a, hasAsphere: a.length > 0 };
}

// Largest ρ a conic is defined at (Infinity for paraboloids, hyperboloids
// and planes).
export function conicDomain(surf) {
  const q = (1 + surf.k) * surf.c * surf.c;
  return q > 0 ? 1 / q : Infinity;
}

// The conic's own sag; NaN past its domain.
export function conicSag(c, k, rho) {
  if (!c) return 0;
  const disc = 1 - (1 + k) * c * c * rho;
  return disc < 0 ? NaN : c * rho / (1 + Math.sqrt(disc));
}

// The same for drawing: held at the rim past the conic's domain, never NaN.
export function heldConicSag(c, k, rho) {
  const q = (1 + k) * c * c;
  const inside = q > 0 ? Math.min(rho, 1 / q) : rho;
  return c ? c * inside / (1 + Math.sqrt(Math.max(0, 1 - q * inside))) : 0;
}
// A sphere's sag at height y, for a radius that is 0 where the face is flat.
export const sphereSag = (y, radius) => (radius ? heldConicSag(1 / radius, 0, y * y) : 0);

export function sag(surf, rho) {
  const { c, k, a } = surf;
  let z = conicSag(c, k, rho);
  let p = rho;
  for (let i = 0; i < a.length; i++) { p *= rho; z += a[i] * p; }
  return z;
}

// dz/dρ. For the conic part this is c / (2√(1 − (1+k)c²ρ)), finite on axis.
export function sagSlopeRho(surf, rho) {
  const { c, k, a } = surf;
  let d = 0;
  if (c) {
    const disc = 1 - (1 + k) * c * c * rho;
    if (disc <= 0) return NaN;
    d = c / (2 * Math.sqrt(disc));
  }
  let p = 1;
  for (let i = 0; i < a.length; i++) { p *= rho; d += (i + 2) * a[i] * p; }
  return d;
}

// Unit normal at (x, y) on the surface, pointing toward +z.
export function normalAt(surf, x, y) {
  const g = sagSlopeRho(surf, x * x + y * y);
  const nx = -2 * x * g, ny = -2 * y * g;
  const len = Math.sqrt(nx * nx + ny * ny + 1);
  return [nx / len, ny / len, 1 / len];
}

// Distance t along the ray P + tD (P relative to the vertex) to the surface,
// or { fail } when there is none. `minT` rejects intersections behind the
// ray; the first surface of a system passes -Infinity because its rays start
// on the entrance-pupil plane, which may lie behind it.
export function intersect(surf, P, D, minT = -1e-9) {
  const [px, py, pz] = P, [dx, dy, dz] = D;
  const { c, k } = surf;
  // Both roots of the conic, each kept only if it lies on the surface's own
  // sheet (the one the sag formula describes, not the far side of a sphere
  // or the other nappe of a hyperboloid). A ray starting beyond the centre
  // of curvature (an entrance pupil far behind the first surface) has its
  // real intersection at the root the numerically stable formula does not
  // pick first, so neither root is preferred until both are checked.
  const roots = [];
  if (!c) {
    if (Math.abs(dz) < 1e-15) return { fail: 'miss' };
    roots.push(-pz / dz);
  } else {
    // c(x² + y² + (1+k) z²) − 2z = 0 along the ray: A t² + 2B t + C = 0.
    const A = c * (dx * dx + dy * dy + (1 + k) * dz * dz);
    const B = c * (px * dx + py * dy + (1 + k) * pz * dz) - dz;
    const C = c * (px * px + py * py + (1 + k) * pz * pz) - 2 * pz;
    const disc = B * B - A * C;
    if (disc < 0) return { fail: 'miss' };
    const q = -B + (B <= 0 ? 1 : -1) * Math.sqrt(disc);
    if (q !== 0) roots.push(C / q);
    if (A !== 0) roots.push(q / A);
  }
  // The roots solve the bare conic, so they are checked against it; the
  // polynomial terms enter only in the Newton refinement below. Checking
  // them against the full sag would reject a good seed of an asphere.
  const conic = surf.hasAsphere ? { c, k, a: [] } : surf;
  const onSheet = t => {
    const x = px + t * dx, y = py + t * dy, rho = x * x + y * y;
    if (!Number.isFinite(t) || rho > conicDomain(surf) * (1 + 1e-12)) return false;
    const z = pz + t * dz;
    return Math.abs(z - sag(conic, rho)) <= 1e-7 * Math.max(1, Math.abs(z));
  };
  const valid = roots.filter(onSheet).sort((a, b) => a - b);
  // The first crossing along the ray that is not behind it. For the first
  // surface (minT = −∞) that is the first crossing of a ray arriving from the
  // object side.
  let t = valid.find(v => v >= minT);
  if (!surf.hasAsphere) {
    if (t !== undefined) return { t };
    return valid.length ? { fail: 'behind' } : { fail: 'miss' };
  }
  if (t === undefined) t = valid[0];
  // Newton on f(t) = z(t) − sag(ρ(t)), from the conic (or plane) solution.
  if (!Number.isFinite(t)) t = Math.abs(dz) > 1e-15 ? -pz / dz : 0;
  for (let i = 0; i < NEWTON_MAX_ITERATIONS; i++) {
    const x = px + t * dx, y = py + t * dy, rho = x * x + y * y;
    const s = sag(surf, rho), g = sagSlopeRho(surf, rho);
    if (!Number.isFinite(s) || !Number.isFinite(g)) return { fail: 'miss' };
    const f = pz + t * dz - s;
    const df = dz - g * 2 * (x * dx + y * dy);
    if (Math.abs(df) < 1e-14) return { fail: 'no-convergence' };
    const step = f / df;
    t -= step;
    if (Math.abs(step) < NEWTON_TOLERANCE_MM) return t >= minT ? { t } : { fail: 'behind' };
  }
  return { fail: 'no-convergence' };
}

// Vector Snell's law. N is the unit normal on the +z side, D the unit
// direction; returns the refracted unit direction, or null for total internal
// reflection.
export function refract(D, N, n1, n2) {
  if (n1 === n2) return D;
  let cosI = D[0] * N[0] + D[1] * N[1] + D[2] * N[2];
  let nx = N[0], ny = N[1], nz = N[2];
  if (cosI < 0) { cosI = -cosI; nx = -nx; ny = -ny; nz = -nz; }
  const mu = n1 / n2;
  const sin2T = mu * mu * (1 - cosI * cosI);
  if (sin2T > 1) return null;
  const g = Math.sqrt(1 - sin2T) - mu * cosI;
  return [mu * D[0] + g * nx, mu * D[1] + g * ny, mu * D[2] + g * nz];
}

// ---------------------------------------------------------------- the section

// Rows of Pascal's triangle up to the degree of a conic with terms to A16:
// its implicit equation squares a polynomial of degree 16.
const BINOMIAL = Array.from({ length: 33 }, (_, n) => {
  const row = Array(n + 1).fill(1);
  for (let k = 1; k < n; k++) row[k] = row[k - 1] * (n - k + 1) / k;
  return row;
});

// Polynomials on [0, 1] by their Bernstein coefficients. Everything is built in
// that basis: the powers of t of a degree-32 equation cancel by ten orders of
// magnitude when they are converted to it, which loses its roots.
// The share of each pair of coefficients in a product, kept per pair of degrees.
const PRODUCT_WEIGHTS = new Map();
function productWeights(m, n) {
  const key = 64 * m + n;
  if (!PRODUCT_WEIGHTS.has(key)) {
    PRODUCT_WEIGHTS.set(key, Float64Array.from({ length: (m + 1) * (n + 1) }, (_, i) => {
      const j = Math.floor(i / (n + 1)), l = i % (n + 1);
      return BINOMIAL[m][j] * BINOMIAL[n][l] / BINOMIAL[m + n][j + l];
    }));
  }
  return PRODUCT_WEIGHTS.get(key);
}
function multiplyBernstein(a, b) {
  const m = a.length - 1, n = b.length - 1, weights = productWeights(m, n), product = Array(m + n + 1).fill(0);
  for (let j = 0, at = 0; j <= m; j++) for (let l = 0; l <= n; l++) product[j + l] += weights[at++] * a[j] * b[l];
  return product;
}
function raiseDegree(a, degree) {
  const m = a.length - 1, n = degree - m;
  if (!n) return a.slice();
  const weights = productWeights(m, n), raised = Array(degree + 1).fill(0);
  for (let j = 0, at = 0; j <= m; j++) for (let l = 0; l <= n; l++) raised[j + l] += weights[at++] * a[j];
  return raised;
}
// (from (1 − u) + to u)ⁿ.
const linearPower = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from ** (n - i) * to ** i);

function splitBernsteinHalf(coefficients) {
  const degree = coefficients.length - 1;
  let level = coefficients;
  const left = [level[0]];
  const right = [level[degree]];
  for (let depth = 1; depth <= degree; depth++) {
    const next = Array(level.length - 1);
    for (let i = 0; i < next.length; i++) next[i] = (level[i] + level[i + 1]) / 2;
    left.push(next[0]);
    right.push(next.at(-1));
    level = next;
  }
  right.reverse();
  return [left, right];
}

// The distance along the ray (z0 + dz t, r0 + dr t), (dz, dr) of unit length,
// to its nearest crossing with the section z = sag(r²) at |r| ≤ halfAperture,
// t ≥ minT, that `accept(t)` takes; null when there is none.
//
// The section is single-valued, so the finite aperture bounds the search. A ray
// of constant r is solved directly. For any other, putting the ray and the
// polynomial terms into the conic's implicit equation gives a polynomial in t
// (degree 16 for terms to A8, 32 for terms to A16). Bernstein subdivision
// isolates every root, including two crossings whose endpoint residuals share a
// sign. Roots on the conic's unused second branch are rejected against the
// explicit sag. A ray that grazes the surface exactly can still be lost to
// rounding; one moved by 1e-10 mm either way is not.
export function meridionalCrossing(surf, { z0, r0, dz, dr }, { halfAperture: h, minT, accept = () => true }) {
  const heightAt = t => r0 + dr * t;
  const valueAt = t => { const r = heightAt(t); return z0 + dz * t - sag(surf, r * r); };
  const taken = t => Number.isFinite(t) && t >= minT && Math.abs(heightAt(t)) <= h + 1e-7 && accept(t);

  if (Math.abs(dr) < 1e-10) {
    if (Math.abs(r0) > h + 1e-7 || Math.abs(dz) < 1e-12) return null;
    const t = (sag(surf, r0 * r0) - z0) / dz;
    return taken(t) ? t : null;
  }

  const edgeA = (-h - r0) / dr;
  const edgeB = (h - r0) / dr;
  let lo = Math.max(minT, Math.min(edgeA, edgeB));
  const hi = Math.max(edgeA, edgeB);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return null;

  // Moving a hair beyond the threshold prevents a ray launched from this
  // surface from rediscovering the same numerical root at exactly minT.
  lo += 1e-9;

  // In the normalized parameter u = (t - lo) / span the ray runs from
  // (za, ra) to (zb, rb). w = z - P(r) is the conic-only sag, P the polynomial
  // terms. For a non-plane conic it obeys r² - 2Rw + (1+k)w² = 0; for a plane
  // base, w itself is the equation.
  const span = hi - lo;
  const [ra, rb] = [heightAt(lo), heightAt(hi)];
  const degree = surf.a.length ? 2 * surf.a.length + 2 : 1;
  const w = raiseDegree([z0 + dz * lo, z0 + dz * hi], degree);
  surf.a.forEach((coefficient, i) => {
    raiseDegree(linearPower(ra, rb, 2 * i + 4), degree).forEach((value, j) => { w[j] -= coefficient * value; });
  });
  let equation = w;
  if (surf.c) {
    const squared = multiplyBernstein(w, w), raised = raiseDegree(w, 2 * degree);
    equation = raiseDegree(linearPower(ra, rb, 2), 2 * degree)
      .map((value, i) => value - 2 * raised[i] / surf.c + (1 + surf.k) * squared[i]);
  }

  const residualTolerance = 1e-9;
  const polishRoot = (leftT, rightT) => {
    let leftValue = valueAt(leftT);
    let rightValue = valueAt(rightT);
    if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) return null;
    if (Math.abs(leftValue) <= residualTolerance) return leftT;
    if (Math.abs(rightValue) <= residualTolerance) return rightT;
    if (leftValue * rightValue < 0) {
      for (let iteration = 0; iteration < 56; iteration++) {
        const middle = (leftT + rightT) / 2;
        const middleValue = valueAt(middle);
        if (!Number.isFinite(middleValue)) return null;
        if (Math.abs(middleValue) <= 1e-12) return middle;
        if (leftValue * middleValue <= 0) {
          rightT = middle;
          rightValue = middleValue;
        } else {
          leftT = middle;
          leftValue = middleValue;
        }
      }
      return (leftT + rightT) / 2;
    }

    // An even-multiplicity tangency has no sign-changing bracket. Start from
    // the best point in the isolated interval and polish with safeguarded
    // Newton steps using the exact analytic derivative.
    const middle = (leftT + rightT) / 2;
    const samples = [
      { t: leftT, value: leftValue },
      { t: middle, value: valueAt(middle) },
      { t: rightT, value: rightValue },
    ];
    let best = samples.reduce((a, b) => Math.abs(b.value) < Math.abs(a.value) ? b : a);
    for (let iteration = 0; iteration < 12; iteration++) {
      if (!Number.isFinite(best.value) || Math.abs(best.value) <= residualTolerance) break;
      const r = heightAt(best.t);
      const derivative = dz - dr * 2 * r * sagSlopeRho(surf, r * r);
      if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-14) break;
      const nextT = best.t - best.value / derivative;
      if (!(nextT > leftT && nextT < rightT)) break;
      const next = { t: nextT, value: valueAt(nextT) };
      if (!Number.isFinite(next.value) || Math.abs(next.value) >= Math.abs(best.value)) break;
      best = next;
    }
    return Math.abs(best.value) <= residualTolerance ? best.t : null;
  };

  if (equation.every(coefficient => coefficient === 0)) {
    const candidate = polishRoot(lo, hi);
    return candidate !== null && taken(candidate) ? candidate : null;
  }

  const stack = [{ coefficients: equation, u0: 0, u1: 1, depth: 0 }];
  while (stack.length) {
    const interval = stack.pop();
    const scale = Math.max(1, ...interval.coefficients.map(Math.abs));
    const coefficientTolerance = 256 * Number.EPSILON * scale;
    const minimum = Math.min(...interval.coefficients);
    const maximum = Math.max(...interval.coefficients);
    if (minimum > coefficientTolerance || maximum < -coefficientTolerance) continue;

    const width = interval.u1 - interval.u0;
    if (interval.depth >= 56 || width <= 2 ** -48) {
      const candidate = polishRoot(lo + span * interval.u0, lo + span * interval.u1);
      if (candidate !== null && taken(candidate)) return candidate;
      continue;
    }

    const middleU = (interval.u0 + interval.u1) / 2;
    const [leftCoefficients, rightCoefficients] = splitBernsteinHalf(interval.coefficients);
    // LIFO order keeps the search increasing in t, so the first accepted root
    // is the nearest physical hit even when one interval contains a pair.
    stack.push({ coefficients: rightCoefficients, u0: middleU, u1: interval.u1, depth: interval.depth + 1 });
    stack.push({ coefficients: leftCoefficients, u0: interval.u0, u1: middleU, depth: interval.depth + 1 });
  }
  return null;
}
