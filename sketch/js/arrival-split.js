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
// ray i to the next one per place across the beam. A step, or a few of them together, lies
// outside of the slopes on both sides, by more than those slopes change there: on both
// sides, or where another step is near on one of them. `least[i]` is what counts at all.
function stepsIn(slopes, least) {
  const steps = slopes.map(() => 0), quiet = slopes.map((_, i) => i);   // the gaps that are no steps
  const run = (from, size, changeOf) => {
    const [l2, l1, r1, r2] = [from - 2, from - 1, from + size, from + size + 1].map(at => quiet[at]);
    if (l1 === undefined && r1 === undefined) return null;
    const edge = l1 === undefined || r1 === undefined, sides = [l1, r1].filter(at => at !== undefined).map(at => slopes[at]);
    const changes = [[l1, l2], [r1, r2]].filter(pair => !pair.includes(undefined)).map(([x, y]) => Math.abs(slopes[x] - slopes[y]));
    if (!changes.length || (edge && (size > 1 || slopes.length < 7))) return null;
    const change = (edge || size > 1 ? STRICT_FACTOR : STEP_FACTOR) * changeOf(...changes), own = quiet.slice(from, from + size);
    if (!own.every(at => Math.max(slopes[at] - Math.max(...sides), Math.min(...sides) - slopes[at]) > Math.max(change, least[at]))) return null;
    return own.map(at => [at, slopes[at] - (edge ? sides[0] : sides[0] + (sides[1] - sides[0]) * (at - l1) / (r1 - l1))]);
  };
  const next = () => {
    for (const changeOf of [Math.max, Math.min]) for (let size = 1; size <= MAX_STEPS_TOGETHER; size++) {
      const found = quiet.map((_, from) => (from + size <= quiet.length ? run(from, size, changeOf) : null)).filter(Boolean);
      if (found.length) return found.reduce((best, one) => (Math.abs(one[0][1]) > Math.abs(best[0][1]) ? one : best));
    }
    return null;
  };
  for (let found = next(); found; found = next()) for (const [at, step] of found) {
    steps[at] = step;
    quiet.splice(quiet.indexOf(at), 1);
  }
  return steps;
}

// `rays`: { place, path, weight } of each, `place` its number across the beam, and where
// it crosses the element (`at`), its direction (`d`) and the index there. Two parts
// are apart where they arrive more than `apartMm` from each other; whole periods of
// the pulse train (`periodMm`) between them say nothing.
//
// Null for one arrival, and wherever the rays do not tell. Otherwise the arrivals in
// their order, { path, rays }: which rays, and when they arrive as part of the whole beam,
// the mean over all of it plus the part's own delay. The mean over the part's rays alone
// would have the tilt of the beam in it, and any partner has that too.
export function splitArrivals(rays, { apartMm, periodMm = 0 }) {
  if (rays.length < 5 || !(apartMm > 0) || !rays.every(ray => Number.isInteger(ray.place) && Number.isFinite(ray.path))) return null;
  const order = rays.map((_, i) => i).sort((a, b) => rays[a].place - rays[b].place);
  const gaps = order.slice(1).map((ray, i) => rays[ray].place - rays[order[i]].place);
  if (gaps.includes(0)) return null;
  const slopes = gaps.map((gap, i) => delayBetween(rays[order[i]], rays[order[i + 1]]) / gap);
  const steps = stepsIn(slopes, gaps.map((gap, i) => (apartMm + doubtBetween(rays[order[i]], rays[order[i + 1]])) / gap));
  if (!steps.some(step => step !== 0)) return null;
  // How far each ray is behind the first, by steps alone.
  const late = new Array(rays.length).fill(0);
  for (let i = 0; i < gaps.length; i++) late[order[i + 1]] = late[order[i]] + steps[i] * gaps[i];
  const inPeriod = mm => (periodMm > 0 ? mm - periodMm * Math.round(mm / periodMm) : mm);
  const parts = [];
  for (const i of order) {
    const part = parts.find(({ late: at }) => Math.abs(inPeriod(late[i] - at)) <= apartMm);
    if (part) part.rays.push(i); else parts.push({ late: late[i], rays: [i] });
  }
  const weighed = rays.some(ray => ray.weight > 0), weight = i => (weighed ? Math.max(0, rays[i].weight || 0) : 1);
  const mean = (list, of) => { const all = list.reduce((sum, i) => sum + weight(i), 0); return list.reduce((sum, i) => sum + (all > 0 ? weight(i) / all : 1 / list.length) * of(i), 0); };
  const whole = mean(order, i => rays[i].path - late[i]);
  // Rays of one part can be whole periods apart: it is timed by the first of them.
  return parts.map(({ late: at, rays: own }) => ({ rays: own, path: whole + at + mean(own, i => inPeriod(late[i] - at)) })).sort((a, b) => a.path - b.path);
}
