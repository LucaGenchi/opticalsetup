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
// and what an ideal lens leaves out of its path, which changes smoothly over the beam.
//
// A delay in part of the beam makes a step there, and it can only stand between two
// neighbours that met different things on their way: a delay line, glass, the other half
// of a phase step. All other pairs show how the beam changes without a step. That two
// rays met different things only permits a step; it takes a delay to make one.

// Exact for parallel rays and for two that come from one point, or run to one, at any angle.
const wayBetween = (from, to, d, e) => ((d.x + e.x) * (to.x - from.x) + (d.y + e.y) * (to.y - from.y)) / Math.max(0.1, 1 + d.x * e.x + d.y * e.y);
function delayBetween(a, b) {
  if (!a.at || !b.at) return b.path - a.path;
  return b.path - a.path - (a.index || 1) * wayBetween(a.at, b.at, a.d, b.d);
}

// How much more the ideal lenses that both rays passed (`bends`) leave out of the path of b
// than of a's. A lens turns the wavefront, so its own path from the one point to the other
// is the way after it less the way before. A lens that only one of them passed says nothing.
function leftOutBetween(a, b) {
  let sum = 0, next = 0;
  for (const bend of a.bends || []) {
    const at = (b.bends || []).findIndex((other, i) => i >= next && other.key === bend.key);
    if (at < 0) continue;
    const other = b.bends[at];
    next = at + 1;
    sum += bend.index * (wayBetween(bend.at, other.at, bend.to, other.to) - wayBetween(bend.at, other.at, bend.from, other.from));
  }
  return sum;
}

// How far that can be off where neighbours part, as those beside and through the rim of a
// lens do: they did not start from one point, and by how much is not known here.
function doubtBetween(a, b) {
  if (!a.at || !b.at) return 0;
  const x = b.at.x - a.at.x, y = b.at.y - a.at.y, gap = Math.max(Math.abs(a.d.x * y - a.d.y * x), Math.abs(b.d.x * y - b.d.y * x));
  return (a.index || 1) * gap * Math.abs(a.d.x * b.d.y - a.d.y * b.d.x);
}

// Paths are sums of many numbers: less than this is none.
const ROUNDING_MM = 1e-7;
// Fewer rays, or fewer pairs of neighbours that met the same, cannot tell a step.
const LEAST_RAYS = 5, LEAST_QUIET = 3;

// The steps between neighbouring rays, 0 where there is none. `slopes[i]` is the delay from
// ray i to the next one per place across the beam, `middles[i]` the place between the two
// (rays that are missing leave wide gaps), `differ[i]` whether they met different things,
// and `least[i]` what can be told at all. How long the pulse is plays no part here: short
// delays add up. Null with too few of the other gaps to compare with.
function stepsIn(slopes, middles, least, differ) {
  const quiet = slopes.map((_, i) => i).filter(i => !differ[i]);
  if (quiet.length < LEAST_QUIET) return null;
  const line = (a, b, i) => slopes[a] + (slopes[b] - slopes[a]) * (middles[i] - middles[a]) / (middles[b] - middles[a]);
  return slopes.map((slope, i) => {
    if (!differ[i]) return 0;
    const after = quiet.findIndex(at => at > i), split = after < 0 ? quiet.length : after;
    const [l2, l1, r1, r2] = [split - 2, split - 1, split, split + 1].map(at => quiet[at]);
    // What the slope is there without a step, and how far that can be off: between two
    // sides by what either of them foretells alone, at the edge by all that it changes.
    const ends = [[l1, l2], [r1, r2]].filter(pair => !pair.includes(undefined)).map(([near, far]) => line(near, far, i));
    const inside = l1 !== undefined && r1 !== undefined, base = inside ? line(l1, r1, i) : ends[0];
    const off = inside ? Math.max(...ends.map(end => Math.abs(end - base))) : Math.abs(base - slopes[l1 ?? r1]);
    return Math.abs(slope - base) > Math.max(2 * off, least[i]) ? slope - base : 0;
  });
}

// `rays`: { place, path, weight } of each, `place` its number across the beam, and where
// it crosses the element (`at`), its direction (`d`) and the index there, and what it met
// on its way (`met`). What comes within `apartMm` of the first light of an arrival belongs
// to it, and what is later to the next. A whole period of the pulse train counts too: a
// modulator further on tells one pulse from the next.
//
// Null for one arrival, and wherever the rays do not tell. Otherwise the arrivals in
// their order, { path, rays }: which rays, and when they arrive as part of the whole beam,
// the mean over all of it plus the part's own delay. The mean over the part's rays alone
// would have the tilt of the beam in it, and any partner has that too.
export function splitArrivals(rays, { apartMm }) {
  if (rays.length < LEAST_RAYS || !(apartMm > 0) || !rays.every(ray => Number.isInteger(ray.place) && Number.isFinite(ray.path))) return null;
  const order = rays.map((_, i) => i).sort((a, b) => rays[a].place - rays[b].place);
  const gaps = order.slice(1).map((ray, i) => rays[ray].place - rays[order[i]].place);
  if (gaps.includes(0)) return null;
  const slopes = gaps.map((gap, i) => delayBetween(rays[order[i]], rays[order[i + 1]]) / gap);
  const middles = gaps.map((gap, i) => rays[order[i]].place + gap / 2);
  const least = gaps.map((gap, i) => (ROUNDING_MM + doubtBetween(rays[order[i]], rays[order[i + 1]])) / gap);
  const steps = stepsIn(slopes, middles, least, gaps.map((_, i) => rays[order[i]].met !== rays[order[i + 1]].met));
  if (!steps?.some(step => step !== 0)) return null;
  // How far each ray is behind the first, by steps alone.
  const late = new Array(rays.length).fill(0);
  for (let i = 0; i < gaps.length; i++) late[order[i + 1]] = late[order[i]] + steps[i] * gaps[i];
  // In the order of time, not across the beam: it does not matter on which side a delay is.
  const parts = [];
  for (const i of [...order].sort((a, b) => late[a] - late[b])) {
    if (parts.length && late[i] - parts.at(-1).first <= apartMm) parts.at(-1).rays.push(i); else parts.push({ first: late[i], rays: [i] });
  }
  if (parts.length < 2) return null;
  const weighed = rays.some(ray => ray.weight > 0), weight = i => (weighed ? Math.max(0, rays[i].weight || 0) : 1);
  const mean = (list, of) => { const all = list.reduce((sum, i) => sum + weight(i), 0); return list.reduce((sum, i) => sum + (all > 0 ? weight(i) / all : 1 / list.length) * of(i), 0); };
  const whole = mean(order, i => rays[i].path - late[i]);
  return parts.map(({ rays: own }) => ({ rays: own, path: whole + mean(own, i => late[i]) }));
}

// Whether the rays are too few for that (null above) and some of them are still later than
// others by more than `apartMm`, counted between neighbours that met different things. With no
// other neighbours to show what the lenses leave out, that is worked out here (`bends`). The
// mean stands for the rays all the same, but not for a model that needs one pulse.
export function arrivalsUntold(rays, { apartMm }) {
  if (!(apartMm > 0)) return false;
  const order = [...rays].sort((a, b) => a.place - b.place), differ = order.slice(1).map((ray, i) => ray.met !== order[i].met);
  if (rays.length >= LEAST_RAYS && differ.filter(one => !one).length >= LEAST_QUIET) return false;
  let late = 0, first = 0, last = 0;
  for (let i = 0; i < differ.length; i++) {
    const delay = differ[i] ? delayBetween(order[i], order[i + 1]) + leftOutBetween(order[i], order[i + 1]) : 0;
    if (Math.abs(delay) > ROUNDING_MM + doubtBetween(order[i], order[i + 1])) late += delay;
    [first, last] = [Math.min(first, late), Math.max(last, late)];
  }
  return last - first > apartMm;
}
