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

// Paths are sums of many numbers: less than this is none.
const ROUNDING_MM = 1e-7;
// So many gaps without a step it takes to know what the beam does there.
const FEWEST_QUIET = 3;

// The steps between neighbouring rays, 0 where there is none. `slopes[i]` is the delay from
// ray i to the next one per place across the beam, `middles[i]` the place between the two
// (rays that are missing leave wide gaps), `differ[i]` whether they met different things,
// and `least[i]` what can be told at all. How long the pulse is plays no part here: short
// delays add up. Null with too few of the other gaps to compare with.
function stepsIn(slopes, middles, least, differ) {
  const quiet = slopes.map((_, i) => i).filter(i => !differ[i]);
  if (quiet.length < FEWEST_QUIET) return null;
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

// Enough rays to tell a step from how the beam changes without one.
const FEWEST_RAYS = 5;
const tellable = rays => rays.every(ray => Number.isInteger(ray.place) && Number.isFinite(ray.path));

// Whether a beam may be in parts that `splitArrivals` cannot tell, as a few rays behind a
// narrow slit: true where those that met different things are later or earlier than their
// neighbours by more than the pulse is long, in all. How the beam changes across such a
// step is not known, so this is no split, only a reason not to take the light for one pulse.
export function mayArriveApart(rays, { apartMm }) {
  if (rays.length < 2 || !(apartMm > 0) || !tellable(rays)) return false;
  const inOrder = [...rays].sort((a, b) => a.place - b.place);
  const differ = inOrder.slice(1).map((ray, i) => ray.met !== inOrder[i].met);
  if (rays.length >= FEWEST_RAYS && differ.filter(d => !d).length >= FEWEST_QUIET && new Set(rays.map(ray => ray.place)).size === rays.length) return false;
  let late = 0, first = 0, last = 0;
  differ.forEach((apart, i) => {
    if (!apart) return;
    const delay = delayBetween(inOrder[i], inOrder[i + 1]), doubt = ROUNDING_MM + doubtBetween(inOrder[i], inOrder[i + 1]);
    late += Math.sign(delay) * Math.max(0, Math.abs(delay) - doubt);
    first = Math.min(first, late);
    last = Math.max(last, late);
  });
  return last - first > apartMm;
}

// `rays`: { place, path, weight } of each, `place` its number across the beam, and where
// it crosses the element (`at`), its direction (`d`) and the index there, and what it met
// on its way (`met`). What comes within `apartMm` of the first light of an arrival belongs
// to it, and what is later to the next. A whole period of the pulse train counts too: a
// modulator further on tells one pulse from the next.
//
// Null for one arrival, and wherever the rays do not tell. Otherwise the arrivals in
// their order, { path, rays }: which rays, and when they arrive as part of the whole beam,
// the mean over all of it plus the part's own delay. That is for a fiber and a probe. A
// crystal or a specimen times a part by its own rays, as it knows where two beams meet.
export function splitArrivals(rays, { apartMm }) {
  if (rays.length < FEWEST_RAYS || !(apartMm > 0) || !tellable(rays)) return null;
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
