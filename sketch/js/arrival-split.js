// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Whether the rays that sample one beam arrive together or in parts of their own.
//
// The paths of a beam's rays always differ: by many millimetres across a wide beam
// on a tilted crystal, and across the cone of a focused one. That is one beam, so the
// spread itself says nothing.
//
// Most of it is only where the surface cuts each ray. Along one wavefront the path
// changes from a ray to its neighbour as the light runs from the one point to the other
// (Malus), and `delayBetween` leaves that out. What remains is the delay between the two,
// and what an ideal lens leaves out of its path, which changes smoothly over the beam. A
// delay in part of the beam makes a step there between two neighbours, and a step is told
// by its two sides: it stands out from what is before it and from what is after it. A
// curve that bends one way and a kink have no such place at all, however steep they are.

// Exact for parallel rays and for two that come from one point, or run to one, at any angle.
function delayBetween(a, b) {
  if (!a.at || !b.at) return b.path - a.path;
  const way = ((a.d.x + b.d.x) * (b.at.x - a.at.x) + (a.d.y + b.d.y) * (b.at.y - a.at.y)) / Math.max(0.1, 1 + a.d.x * b.d.x + a.d.y * b.d.y);
  return b.path - a.path - (a.index || 1) * way;
}

// How far that can be off where neighbours part, as those beside and through the rim of a
// lens do: they did not start from one point, and by how much is not known here.
function doubtBetween(a, b) {
  if (!a.at || !b.at) return 0;
  const x = b.at.x - a.at.x, y = b.at.y - a.at.y, gap = Math.max(Math.abs(a.d.x * y - a.d.y * x), Math.abs(b.d.x * y - b.d.y * x));
  return (a.index || 1) * gap * Math.abs(a.d.x * b.d.y - a.d.y * b.d.x);
}

// How many times the change of slope beside it a step must have: at the edge of a
// beam only one side is there to compare with, and a steep aberration also grows there.
// Several steps together are told from a steep stretch as strictly.
const STRICT_FACTOR = 8, STEP_FACTOR = 3;
// Steps can follow each other from ray to ray, where delays overlap or cover one ray.
const MAX_STEPS_TOGETHER = 3;

// The steps between neighbouring rays, 0 where there is none. `slopes[i]` is the delay from
// ray i to the next one per place across the beam, and `middles[i]` the place between the
// two: rays that are missing leave wide gaps. A step, or a few of them together, lies
// outside of the slopes on both sides, by more than those slopes change over the same
// distance there: on both sides, or where another step is near on one of them. `least[i]` is
// what counts at all.
function stepsIn(slopes, middles, least) {
  const quiet = slopes.map((_, i) => i), found = [];   // the gaps that are no steps, and those that are
  const between = (at, left, right) => (left === undefined ? slopes[right] : right === undefined ? slopes[left]
    : slopes[left] + (slopes[right] - slopes[left]) * (middles[at] - middles[left]) / (middles[right] - middles[left]));
  const run = (from, size, changeOf) => {
    const [l2, l1, r1, r2] = [from - 2, from - 1, from + size, from + size + 1].map(at => quiet[at]);
    const sides = [l1, r1].filter(at => at !== undefined).map(at => slopes[at]), edge = sides.length < 2;
    const rates = [[l1, l2], [r1, r2]].filter(pair => !pair.includes(undefined)).map(([near, far]) => [near, Math.abs((slopes[near] - slopes[far]) / (middles[near] - middles[far]))]);
    if (!rates.length || (edge && (size > 1 || slopes.length < 7))) return null;
    const factor = edge || size > 1 ? STRICT_FACTOR : STEP_FACTOR, own = quiet.slice(from, from + size);
    const outside = at => Math.max(slopes[at] - Math.max(...sides), Math.min(...sides) - slopes[at]);
    const change = at => changeOf(...rates.map(([near, rate]) => rate * Math.abs(middles[at] - middles[near])));
    return own.every(at => outside(at) > Math.max(factor * change(at), least[at])) ? { own, size: Math.max(...own.map(outside)) } : null;
  };
  const next = () => {
    for (const changeOf of [Math.max, Math.min]) for (let size = 1; size <= MAX_STEPS_TOGETHER; size++) {
      const runs = quiet.map((_, from) => (from + size <= quiet.length ? run(from, size, changeOf) : null)).filter(Boolean);
      if (runs.length) return runs.reduce((best, one) => (one.size > best.size ? one : best)).own;
    }
    return null;
  };
  for (let own = next(); own; own = next()) {
    found.push(...own);
    quiet.splice(quiet.indexOf(own[0]), own.length);
  }
  // How high each is shows only against gaps that are no steps, once all of them are known.
  const steps = slopes.map(() => 0);
  for (const at of found) steps[at] = slopes[at] - between(at, quiet.findLast(i => i < at), quiet.find(i => i > at));
  return steps;
}

// The same where it is known what each ray met on its way: a delay in part of the beam can
// only stand between two rays that met different surfaces (`differ`), and all other gaps
// show the beam without steps. So each step is measured on its own, however many follow
// each other and however near the edge they are. Null with too few of the others.
function stepsWhereWaysDiffer(slopes, middles, least, differ) {
  const quiet = slopes.map((_, i) => i).filter(i => !differ[i]);
  if (quiet.length < 4) return null;
  const line = (a, b, i) => slopes[a] + (slopes[b] - slopes[a]) * (middles[i] - middles[a]) / (middles[b] - middles[a]);
  return slopes.map((slope, i) => {
    if (!differ[i]) return 0;
    const l1 = quiet.findLast(at => at < i), r1 = quiet.find(at => at > i), l2 = quiet.findLast(at => at < l1), r2 = quiet.find(at => at > r1);
    // What the slope is there without a step, and how far that can be off: between two
    // sides by what either of them alone foretells, at an edge by all that it changes.
    const ends = [[l1, l2], [r1, r2]].filter(pair => !pair.includes(undefined)).map(([near, far]) => line(near, far, i));
    const both = l1 !== undefined && r1 !== undefined, base = both ? line(l1, r1, i) : ends[0];
    const off = both ? Math.max(...ends.map(end => Math.abs(end - base))) : Math.abs(base - slopes[l1 ?? r1]);
    return Math.abs(slope - base) > Math.max(2 * off, least[i]) ? slope - base : 0;
  });
}

// `rays`: { place, path, weight } of each, `place` its number across the beam, and where
// it crosses the element (`at`), its direction (`d`) and the index there, and what it met on
// its way there (`met`, where that is known). Two parts
// are apart where they arrive more than `apartMm` from each other, also by a whole
// period of the pulse train: a modulator further on tells one pulse from the next.
//
// Null for one arrival, and wherever the rays do not tell. Otherwise the arrivals in
// their order, { path, rays }: which rays, and when they arrive as part of the whole beam,
// the mean over all of it plus the part's own delay. The mean over the part's rays alone
// would have the tilt of the beam in it, and any partner has that too.
export function splitArrivals(rays, { apartMm }) {
  if (rays.length < 5 || !(apartMm > 0) || !rays.every(ray => Number.isInteger(ray.place) && Number.isFinite(ray.path))) return null;
  const order = rays.map((_, i) => i).sort((a, b) => rays[a].place - rays[b].place);
  const gaps = order.slice(1).map((ray, i) => rays[ray].place - rays[order[i]].place);
  if (gaps.includes(0)) return null;
  const slopes = gaps.map((gap, i) => delayBetween(rays[order[i]], rays[order[i + 1]]) / gap);
  const middles = gaps.map((gap, i) => rays[order[i]].place + gap / 2);
  const least = gaps.map((gap, i) => (apartMm + doubtBetween(rays[order[i]], rays[order[i + 1]])) / gap);
  const known = rays.every(ray => ray.met !== undefined)
    && stepsWhereWaysDiffer(slopes, middles, least, gaps.map((_, i) => rays[order[i]].met !== rays[order[i + 1]].met));
  const steps = known || stepsIn(slopes, middles, least);
  if (!steps.some(step => step !== 0)) return null;
  // How far each ray is behind the first, by steps alone.
  const late = new Array(rays.length).fill(0);
  for (let i = 0; i < gaps.length; i++) late[order[i + 1]] = late[order[i]] + steps[i] * gaps[i];
  const parts = [];
  for (const i of order) {
    const part = parts.find(({ late: at }) => Math.abs(late[i] - at) <= apartMm);
    if (part) part.rays.push(i); else parts.push({ late: late[i], rays: [i] });
  }
  if (parts.length < 2) return null;
  const weighed = rays.some(ray => ray.weight > 0), weight = i => (weighed ? Math.max(0, rays[i].weight || 0) : 1);
  const mean = (list, of) => { const all = list.reduce((sum, i) => sum + weight(i), 0); return list.reduce((sum, i) => sum + (all > 0 ? weight(i) / all : 1 / list.length) * of(i), 0); };
  const whole = mean(order, i => rays[i].path - late[i]);
  return parts.map(({ rays: own }) => ({ rays: own, path: whole + mean(own, i => late[i]) })).sort((a, b) => a.path - b.path);
}
