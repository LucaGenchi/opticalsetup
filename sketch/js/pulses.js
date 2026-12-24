// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Pure helpers for pulse timing and canvas-only packet visualization.
// Optical path lengths are expressed in millimetres and time in nanoseconds.

import { pulseDurationAfterDispersion } from './glass.js';
import { fieldMetrics } from './pulse-field.js';

export const C_MM_PER_NS = 299.792458;

const positiveMod = (value, modulus) => ((value % modulus) + modulus) % modulus;

// Instantaneous transmission of one temporal gate. `emissionTimeNs` is the
// source emission time when `gate.opl` is an optical path from the source, or
// the local gate time when `gate.opl` is zero (used by the live CW preview).
export function gateTransmissionAt(gate, emissionTimeNs) {
  if (!Number.isFinite(gate?.opl) || !Number.isFinite(emissionTimeNs)) return 1;
  if (gate.closed) return 0;
  if (gate.ways) return averageOfWays(gate.ways, emissionTimeNs - (gate.phaseNs || 0));
  const frequencyMHz = Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1));
  const periodNs = 1000 / frequencyMHz;
  const duty = Math.min(1, Math.max(0, gate.duty ?? 0.5));
  const arrivalNs = emissionTimeNs + gate.opl / C_MM_PER_NS;
  const phase = positiveMod(arrivalNs - (gate.phaseNs || 0), periodNs) / periodNs;
  let transmission;
  if (gate.shape === 'sawtooth') {
    // A ramp across the period, with `symmetry` giving the fraction of it
    // spent rising -- the symmetry knob a function generator puts on its ramp
    // output. 1 is the rising sawtooth, 0 the falling one, and 0.5 a
    // triangle; everything between is an asymmetric triangle. The mean is
    // (low + high) / 2 whatever the symmetry, so the average transmission
    // does not move as the shape is swept.
    const depth = Math.min(1, Math.max(0, gate.depth ?? 1));
    const high = Number.isFinite(gate.high) ? gate.high : 1;
    const low = Number.isFinite(gate.low) ? gate.low : 1 - depth;
    const rise = Math.min(1, Math.max(0, gate.symmetry ?? 1));
    const wave = rise <= 0 ? 1 - phase
      : rise >= 1 ? phase
        : (phase < rise ? phase / rise : (1 - phase) / (1 - rise));
    transmission = low + (high - low) * wave;
  } else if (gate.shape === 'sine') {
    const depth = Math.min(1, Math.max(0, gate.depth ?? 1));
    // A sine gate swings between two levels the same way a square one does;
    // when both are given explicitly it can also express gain (high > 1),
    // which stimulated Raman needs. The default pair reproduces the original
    // 1 .. 1-depth swing exactly.
    const wave = (1 + Math.cos(2 * Math.PI * phase)) / 2;
    const high = Number.isFinite(gate.high) ? gate.high : 1;
    const low = Number.isFinite(gate.low) ? gate.low : 1 - depth;
    transmission = low + (high - low) * wave;
  } else {
    // A square gate alternates between two transmission levels. A chopper or
    // an RF-gated AOM uses the default full-on/full-off pair, but a
    // polarization modulator read through an analyzer swings between two
    // partial Malus-law levels instead (see the 'polarizer'/'pbs' cases in
    // raytrace.js), so both levels are explicit and optional.
    const high = Number.isFinite(gate.high) ? gate.high : 1;
    const low = Number.isFinite(gate.low) ? gate.low : 0;
    transmission = phase < duty ? high : low;
  }
  return gate.invert ? 1 - transmission : transmission;
}

// A beam whose rays a modulator treats differently hands each pulse on with the
// average of what its rays let through, and light made from it follows that
// average. `averagedPulse` gives the beam as one pulse with one such gate:
// `ways` holds the gates of each part and its weight, counted from the pulse
// zero of the first, and `phaseNs` moves them all, as it does for other gates.
export function averagedPulse(parts) {
  const all = parts.reduce((sum, [weight]) => sum + weight, 0);
  const kept = parts.filter(([weight]) => weight > 1e-12 * all), first = kept[0]?.[1] || parts[0]?.[1];
  if (kept.length < 2 || !kept.some(([, pulse]) => pulse?.gates?.length)) return first;
  const zero = Number.isFinite(first.phaseNs) ? first.phaseNs : 0;
  const ways = kept.map(([weight, pulse]) => {
    const shift = zero - (Number.isFinite(pulse.phaseNs) ? pulse.phaseNs : 0);
    return { weight: weight / all, gates: (pulse.gates || []).map(g => (shift ? { ...g, phaseNs: (g.phaseNs || 0) + shift } : g)) };
  });
  // The name stands for the content, so equal averages compare as equal and
  // share the values worked out for them.
  const text = JSON.stringify(ways, (key, value) => (['ways', 'singles'].includes(key) ? undefined
    : ['opl', 'phaseNs', 'atNs'].includes(key) ? Math.round(value * 1e9) / 1e9 : key === 'weight' ? Number(value.toPrecision(14)) : value));
  let gate = averagedGates.get(text);
  if (!gate) {
    const clocks = clocksOf(ways.flatMap(way => way.gates));
    gate = { opl: 0, phaseNs: 0, duty: 0.5, frequencyMHz: Math.min(1e6, ...clocks.map(([, g]) => g.frequencyMHz || 1)), shape: `average:${textHash(text)}`, ways,
      settings: clocks.map(([name]) => name).join('+'), singles: clocks.map(([, g]) => g) };
    if (averagedGates.size >= 512) averagedGates.clear();
    averagedGates.set(text, gate);
  }
  return { ...first, gates: [{ ...gate }] };
}
// One gate of each setting in a list, by the name of the setting.
const clocksOf = gates => [...new Map(singleGates(gates).map(g => [`${g.frequencyMHz}|${g.duty}|${g.shape || ''}|${Boolean(g.pulsePicking)}`, g]))].sort(([a], [b]) => (a < b ? -1 : 1));
const averagedGates = new Map();   // content -> gate
const wayAverages = new WeakMap();   // ways -> { emission time -> average }
const MAX_KEPT_AVERAGES = 65536;
function averageOfWays(ways, timeNs) {
  let known = wayAverages.get(ways);
  if (!known) wayAverages.set(ways, known = new Map());
  let value = known.get(timeNs);
  if (value === undefined) {
    value = 0;
    for (const { weight, gates } of ways) value += gates.reduce((product, gate) => product * gateTransmissionAt(gate, timeNs), weight);
    if (known.size < MAX_KEPT_AVERAGES) known.set(timeNs, value);
  }
  return value;
}
// Up to 1 ps, 0.3 mm of path, a pulse is ultrashort (0): finer than parts are
// placed. It passes a gate whole or not at all, and a longer one is cut.
const pulseDurationNs = widthFs => (widthFs > 1000 ? Math.min(1000, widthFs * 1e-6) : 0);
// The stretch of time on which a gate acts: `overNs` long, `atNs` after the centre
// of the pulse. A gate acts on the pulse that crosses it. Light made from that
// pulse can be shorter, so a later gate acts on another stretch, a `stage` later.
export function gateWindow(pulse) {
  const overNs = pulseDurationNs(pulse.pulseWidthFs), last = lastGate(pulse.gates || []);
  const stage = last ? (last.stage || 0) + (last.overNs === overNs && !last.atNs ? 0 : 1) : 0;
  return { overNs, ...(stage ? { stage } : {}) };
}
const lastGate = gates => gates.map(gate => (gate.ways ? lastGate(gate.ways.flatMap(way => way.gates)) : gate.closed ? null : gate))
  .reduce((last, gate) => (gate && (gate.stage || 0) >= (last?.stage || 0) ? gate : last), null);
// The stretch that two pulses share, each given with the arrival of its centre:
// for an ultrashort one, the moment at which it comes.
export function sharedWindow(pulses) {
  const spans = pulses.map(([pulse, atNs]) => ({ atNs, overNs: pulseDurationNs(pulse.pulseWidthFs) })), moment = spans.find(({ overNs }) => !overNs);
  if (moment) return { overNs: 0, atNs: moment.atNs };
  const from = Math.max(...spans.map(({ atNs, overNs }) => atNs - overNs / 2)), to = Math.min(...spans.map(({ atNs, overNs }) => atNs + overNs / 2));
  return { overNs: Math.max(0, to - from), atNs: (from + to) / 2 };
}
// The gates of a pulse on light made from it whose own pulse zero is `shiftNs`
// later. With `lab`, those that cut the pulse move by lab.shiftNs and act on the
// stretch given there.
export function movedGates({ gates, pulseWidthFs }, shiftNs, lab = null) {
  const move = ({ stage, ...gate }, extraNs) => {
    const own = extraNs + (Number.isFinite(gate.phaseNs) ? gate.phaseNs : 0), overNs = gate.overNs ?? pulseDurationNs(pulseWidthFs);
    if (lab && gate.ways) return averagedPulse(gate.ways.map(way => [way.weight, { phaseNs: 0, gates: way.gates.flatMap(g => move(g, own)) }])).gates;
    if (!lab || gate.closed || !overNs) return [{ ...gate, ...(!lab && stage ? { stage } : {}), phaseNs: own + shiftNs }];
    return [{ ...gate, phaseNs: own + lab.shiftNs, overNs: lab.overNs, atNs: lab.atNs }];
  };
  return gates.flatMap(gate => move(gate, 0));
}
// The gates in a list, and for an average one gate of each setting behind it:
// what gives the light its pattern in time. One that is always closed gives none.
const singleGates = gates => (gates.some(gate => gate.ways || gate.closed) ? gates.flatMap(gate => (gate.closed ? [] : gate.singles || [gate])) : gates);
// A gate that never opens.
export const CLOSED_GATE = Object.freeze({ opl: 0, closed: true, high: 0, low: 0 });
function textHash(text) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// Fraction of one pulse that survives all gates encountered so far. An ultrashort
// pulse passes whole or not at all, by where its centre is; a longer one is
// averaged over its duration, so a chopper can clip it.
export function pulseTransmissionAt(pulse, emissionTimeNs) {
  if (!Array.isArray(pulse?.gates) || !pulse.gates.length) return 1;
  const widthFs = pulse.pulseWidthFs || 100;
  let known = pulseTerms.get(pulse.gates);
  if (known?.widthFs !== widthFs) {
    const terms = [...gateTerms(pulse.gates.filter(g => Number.isFinite(g?.opl)), 0, widthFs).values()].map(({ weight, gates }) => {
      const groups = gatesInStep(gates);
      return { weight, groups, average: acrossPulses(groups.map(group => gatePart(group, 1))).average };
    });
    pulseTerms.set(pulse.gates, known = { widthFs, terms });
  }
  return known.terms.reduce((sum, { weight, groups, average }) => sum + weight * average(groups.map(({ turnNs, phaseNs }) => positiveMod(emissionTimeNs - phaseNs, turnNs))), 0);
}
const pulseTerms = new WeakMap();   // gates -> { widthFs, terms }
// An ultrashort pulse that falls on an edge counts as just after it.
const afterEdge = (into, turnNs) => positiveMod(into + 1e-7 + 1e-15 * turnNs, turnNs);

// Parts that act on one stretch pass their average over it together. After them, a
// part that acts on another stretch passes its share of the light that is still
// there: over its own stretch or, where nothing is left in that, over theirs. One
// that let an ultrashort pulse through whole counts for all of the light.
const windowOf = ({ stage, durationNs, atNs }) => (durationNs ? `${stage},${durationNs},${atNs}` : '');
const cutsIn = parts => [...new Map(parts.filter(part => part.durationNs).map(part => [windowOf(part), part])).values()].sort((a, b) => a.stage - b.stage || b.durationNs - a.durationNs || a.atNs - b.atNs);
function acrossPulses(parts) {
  const over = (chosen, window) => {
    const { average, looks } = acrossPulse(chosen.map(i => parts[i]), window?.durationNs || 0);
    return { looks, average: into => average(chosen.map(i => (window ? positiveMod(into[i] + window.atNs - parts[i].atNs, parts[i].turnNs) : into[i]))) };
  };
  const windows = cutsIn(parts), those = names => parts.flatMap((part, i) => (names.includes(windowOf(part)) ? [i] : []));
  const whole = over(those(['']), null);
  if (!windows.length) return whole;
  const steps = windows.map((_, n) => {
    const before = those(windows.slice(0, n).map(windowOf)), after = those(windows.slice(0, n + 1).map(windowOf));
    return windows.slice(0, n + 1).reverse().map(window => [over(before, window), over(after, window)]);
  });
  return {
    looks: steps.flat(2).reduce((sum, { looks }) => sum + looks, whole.looks),
    average: into => {
      let share = whole.average(into);
      for (const step of steps) {
        if (!share) return 0;
        let left = 0, passed = 0;
        for (const [before, after] of step) if ((left = before.average(into)) > 1e-12) { passed = after.average(into); break; }
        share *= left > 1e-12 ? passed / left : 0;
      }
      return share;
    },
  };
}
// The average over a pulse of what `parts` pass together, as a function of where
// in the turn of each the centre of the pulse comes. The pulse is split wherever
// one of them jumps, so no opening is stepped over, and between jumps everything
// is smooth. A part that repeats very often within the pulse acts by its mean.
const MAX_REPEATS = 1e5, QUARTER_NODES = [[-0.8611363115940526, 0.17392742256872692], [-0.33998104358485626, 0.32607257743127307], [0.33998104358485626, 0.32607257743127307], [0.8611363115940526, 0.17392742256872692]];
function acrossPulse(parts, durationNs) {
  const half = durationNs / 2;
  const acting = parts.map(part => {
    const repeats = durationNs / part.stepNs;
    return repeats >= 32 && repeats * part.phases > MAX_REPEATS ? { ...part, jumps: [], curved: false, level: () => part.mean } : part;
  });
  const curveNs = Math.min(...acting.filter(part => part.curved).map(part => part.turnNs)), nodes = durationNs < curveNs / 4000 ? [[0, 1]] : QUARTER_NODES;
  if (!durationNs) return { looks: 1, average: into => acting.reduce((share, part, i) => share && share * part.level(part.jumps.length ? afterEdge(into[i], part.turnNs) : into[i]), 1) };
  const average = into => {
    const instant = offsetNs => {
      let share = 1;
      for (let i = 0; share && i < acting.length; i++) share *= acting[i].level(positiveMod(into[i] + offsetNs, acting[i].turnNs));
      return share;
    };
    const cuts = [];
    acting.forEach(({ jumps, stepNs }, i) => {
      for (const jump of jumps) {
        const first = positiveMod(jump - into[i] + half, stepNs), count = Math.ceil((durationNs - first) / stepNs);
        for (let n = 0; n < count; n++) cuts.push(first + n * stepNs - half);
      }
    });
    if (!cuts.length && nodes.length === 1) return instant(0);
    cuts.push(half);
    if (cuts.length > 2) cuts.sort((a, b) => a - b);
    let sum = 0, from = -half;
    for (const to of cuts) {
      if (!(to > from)) continue;
      const stretches = nodes.length === 1 ? 1 : Math.ceil(4 * (to - from) / curveNs), step = (to - from) / stretches;
      for (let n = 0; n < stretches; n++) for (const [at, weight] of nodes) sum += instant(from + (n + (1 + at) / 2) * step) * weight * step;
      from = to;
    }
    return sum / durationNs;
  };
  return { average, looks: 1 + acting.reduce((sum, { jumps, stepNs }) => sum + jumps.length * durationNs / stepNs, 0) + (nodes.length === 1 ? 0 : 4 * Math.ceil(4 * durationNs / curveNs)) };
}

// Average passage of light whose pulse timing is not known -- the output of a
// broadband interferometer, whose combined temporal field is not modelled --
// through the gates on its path: each gate's own waveform averaged over one
// period, and the gates multiplied. This is exact for a gate unrelated to the
// pulse train (a chopper), and an approximation for one synchronised to it
// or to another gate; the caller labels the reading accordingly.
export function meanGateTransmission(pulse, samples = 1024) {
  const gates = Array.isArray(pulse?.gates) ? pulse.gates.filter(g => Number.isFinite(g?.opl)) : [];
  let product = 1;
  for (const gate of gates) {
    if (gate.ways) {
      product *= gate.ways.reduce((sum, way) => sum + way.weight * meanGateTransmission(way, samples), 0);
      continue;
    }
    const periodNs = 1000 / Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1));
    let passed = 0;
    for (let i = 0; i < samples; i++) passed += gateTransmissionAt(gate, (i + 0.5) / samples * periodNs);
    product *= passed / samples;
  }
  return product;
}

// Average passage of a discrete pulse train through every temporal gate on its
// path. Following emitted pulses (rather than multiplying gate duties) preserves
// phase relationships: aligned gates pass together and opposed gates extinguish.
export const pulseGateTransmission = pulse => gateAverage(pulse).passed;
// The same with `sure`: whether an average of zero means that the gates never
// open together, and not only that no pulse looked at found them open. Light of
// rays that gates treat differently is the weighted sum of what each ray's gates
// pass, so whatever is made from the same rays adds up, also where a pattern is
// too long to follow to its end.
export function gateAverage(pulse) {
  const gates = Array.isArray(pulse?.gates) ? pulse.gates.filter(g => Number.isFinite(g?.opl)) : [];
  if (!gates.length) return { passed: 1, sure: true };
  const repRateMHz = Math.min(1e6, Math.max(0.001, pulse.repRateMHz || 80));
  const phaseNs = Number.isFinite(pulse.phaseNs) ? pulse.phaseNs : 0, widthFs = pulse.pulseWidthFs || 100;
  let passed = 0, sure = true;
  for (const { weight, gates: together } of gateTerms(gates, -phaseNs, widthFs).values()) {
    const found = trainAverage(together, repRateMHz);
    passed += weight * found.passed;
    sure &&= found.sure;
  }
  return { passed, sure: sure || passed > 0 };
}
// A product of gates, some of them averages over rays, written as a sum over the
// rays: name -> { weight, gates }, every gate timed from the train's pulse zero.
// `widthFs` is for gates that do not say on which stretch they acted.
function gateTerms(gates, shiftNs, widthFs) {
  let terms = new Map([['', { weight: 1, gates: [] }]]);
  for (const gate of gates) {
    if (gate.closed) return new Map();
    const factors = gate.ways
      ? gate.ways.flatMap(way => [...gateTerms(way.gates, shiftNs + (gate.phaseNs || 0), widthFs).values()].map(term => ({ weight: way.weight * term.weight, gates: term.gates })))
      : [{ weight: 1, gates: [timedGate(gate, shiftNs, widthFs)] }];
    const next = new Map();
    for (const term of terms.values()) for (const factor of factors) {
      const together = [...term.gates, ...factor.gates].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const name = together.map(g => g.name).join(';'), known = next.get(name);
      if (known) known.weight += term.weight * factor.weight;
      else next.set(name, { weight: term.weight * factor.weight, gates: together });
    }
    terms = next;
  }
  return terms;
}
// A gate with its opening counted from the train's pulse zero, rounded far below
// a femtosecond so that the same gate always gets the same name.
function timedGate(gate, shiftNs, widthFs) {
  const frequencyMHz = Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1)), turnNs = 1000 / frequencyMHz;
  const atNs = Math.round((gate.atNs || 0) * 1e8) / 1e8, phaseNs = Math.round(positiveMod((gate.phaseNs || 0) + shiftNs - atNs - gate.opl / C_MM_PER_NS, turnNs) * 1e8) / 1e8;
  const timed = { ...gate, opl: 0, durationNs: gate.overNs ?? pulseDurationNs(widthFs), stage: gate.stage || 0, atNs, frequencyMHz, turnNs, phaseNs, openNs: Math.min(1, Math.max(0, gate.duty ?? 0.5)) * turnNs, square: gate.shape !== 'sine' && gate.shape !== 'sawtooth' };
  timed.levels = [Number.isFinite(gate.high) ? gate.high : 1, Number.isFinite(gate.low) ? gate.low : 0].map(level => (gate.invert ? 1 - level : level));
  timed.name = [frequencyMHz, timed.square ? '' : gate.shape, phaseNs, gate.duty ?? 0.5, gate.depth ?? 1, gate.symmetry ?? 1, gate.high ?? '', gate.low ?? '', gate.invert ? 1 : 0, windowOf(timed)].join(',');
  return timed;
}

// What a train passes on average through plain gates, in the cheaper of two ways
// that both count every pulse: from edge to edge, or by places in the pattern
// that the gates have in common.
const trainAverages = new Map();   // gates and rate -> { passed, sure }
// Both ways are weighed, and limited, by how often they look at the gates.
const EDGE_PULSES = 16, MAX_LOOKS = 1e6, MAX_OPENINGS = 64, SAMPLED_PAIRS = 131072;
function trainAverage(gates, repRateMHz) {
  const key = `${repRateMHz}|${gates.map(g => g.name).join(';')}`;
  let found = trainAverages.get(key);
  if (!found) {
    const train = { gates, repRateMHz, periodNs: 1000 / repRateMHz }, groups = gatesInStep(gates);
    const never = groups.some(({ pieces }) => pieces?.every(([from, to, a, b]) => (!a && !b) || to - from < 1e-12));
    const edges = edgePlan(train), places = placePlan(train, groups);
    found = never ? { passed: 0, sure: true } : edges.cost <= Math.min(MAX_LOOKS, places.cost) ? followEdges(train, edges) : sumPlaces(places);
    if (trainAverages.size >= 20000) trainAverages.clear();
    trainAverages.set(key, found);
  }
  return found;
}

// From edge to edge: a square gate that stays as it is over many pulses is
// followed from one edge to the next, and the pulses in between are added up at
// once. The other gates are written out for one turn of their common pattern.
function edgePlan({ gates, repRateMHz, periodNs }) {
  // How far from the middle of its own stretch each gate is asked.
  const windows = cutsIn(gates), reachNs = gate => (gate.durationNs ? Math.max(...windows.map(({ atNs, durationNs }) => Math.abs(atNs - gate.atNs) + durationNs / 2)) : 0);
  const edged = gates.filter(gate => gate.square && gate.turnNs >= EDGE_PULSES * periodNs && gate.turnNs > 8 * reachNs(gate)).map(gate => ({ ...gate, reachNs: reachNs(gate) }));
  const others = gates.filter(gate => !edged.some(({ name }) => name === gate.name)), turn = pulsePattern(others, repRateMHz), cycle = pulsePattern(gates, repRateMHz);
  if (turn === Infinity || cycle === Infinity) return { cost: Infinity };
  const all = trainPart(gatesInStep(gates), repRateMHz), other = trainPart(gatesInStep(others), repRateMHz);
  const steps = edged.reduce((sum, gate) => sum + 2 * cycle * periodNs / gate.turnNs * (1 + 2 * gate.reachNs / periodNs * all.looks), 1);
  return { edged, others, turn, cycle, all, other, cost: steps + (others.length ? turn * other.looks : 0) };
}
function followEdges({ repRateMHz, periodNs }, { edged, others, turn, cycle, all, other }) {
  const sums = new Float64Array(others.length ? turn + 1 : 0);
  if (others.length) for (let k = 0; k < turn; k++) sums[k + 1] = sums[k] + other.average(k);
  const sumOthers = (from, to) => (others.length ? (Math.floor(to / turn) - Math.floor(from / turn)) * sums[turn] + sums[to % turn] - sums[from % turn] : to - from);
  const places = edged.map(gate => placeOfPulse(gate, repRateMHz));
  let passed = 0;
  for (let k = 0; k < cycle;) {
    let level = 1, until = Infinity, closed = 0, onEdge = false;
    for (let i = 0; i < edged.length; i++) {
      const { openNs, turnNs, levels, reachNs: half } = edged[i], place = places[i](k), into = half ? place : afterEdge(place, turnNs), edge = (into < openNs ? openNs : turnNs) - into, here = levels[into < openNs ? 0 : 1];
      if (Math.min(into, Math.abs(into - openNs), edge) < half) onEdge = true;
      const next = k + Math.max(1, Math.ceil((edge - half) / periodNs - 1e-6));
      level *= here;
      until = Math.min(until, next);
      if (!here) closed = Math.max(closed, next);
    }
    if (onEdge) { passed += all.average(k); k++; continue; }
    // While a gate is closed the others do not matter.
    const end = Math.min(cycle, level ? until : closed);
    if (level) passed += level * sumOthers(k, end);
    k = end;
  }
  return { passed: passed / cycle, sure: true };
}
// What groups of gates pass of pulse `k` of a train; with `phases`, on average
// over the pulses at which each group is as far into its turn, or a whole number
// of `phases`-ths of it further.
function trainPart(groups, repRateMHz, phases = groups.map(() => 1)) {
  const places = groups.map(group => placeOfPulse(group, repRateMHz)), { average, looks } = acrossPulses(groups.map((group, i) => gatePart(group, phases[i])));
  return { looks, average: k => average(places.map(place => place(k))) };
}

// By places: a gate comes back to the same pulse after `turn` pulses. Among the
// pulses that lie at one place in the pattern of `count` pulses, which holds
// every factor that two of these turns share, each gate runs through its own
// phases whatever the others do. At one instant within the pulses, their averages
// there simply multiply.
function placePlan({ gates, repRateMHz }, groups) {
  const turns = groups.map(group => turnsPerPulse(group, repRateMHz)[1]);
  let count = 1n;
  turns.forEach((a, i) => turns.slice(0, i).forEach(b => { count = leastCommonMultiple(count, greatestCommonDivisor(a, b)); }));
  // Where that is too long, the gates are looked at together, pulse by pulse.
  // So are gates that act on different stretches: what one passes depends on the others.
  const known = count <= MAX_PATTERN && cutsIn(groups).length < 2;
  if (!known) count = gates.reduce((all, gate) => leastCommonMultiple(all, rateRatio(gate.frequencyMHz, repRateMHz)[1]), 1n);
  const cycles = turns.map(turn => (known ? greatestCommonDivisor(turn, count) : count)), phases = turns.map((turn, i) => (known ? Number(turn / cycles[i]) : 1));
  const { average, looks } = trainPart(groups, repRateMHz, phases);
  // An ultrashort pulse passes each group by itself, which repeats after a cycle.
  const alone = known && groups.every(group => !group.durationNs) ? groups.map((group, i) => () => cycleOfGroup(group, repRateMHz, phases[i], Number(cycles[i]))) : null;
  return { count, cycles: cycles.map(Number), average, alone, cost: Number(count) * looks };
}
// What a group passes of each ultrashort pulse of its cycle, one after the other.
function cycleOfGroup(group, repRateMHz, phases, length) {
  const [turns, whole] = turnsPerPulse(group, repRateMHz), { level, jumps } = gatePart(group, phases), { turnNs } = group;
  const pulses = Number(whole), ahead = Number(turns % whole), first = jumps.length ? afterEdge(-group.phaseNs, turnNs) : positiveMod(-group.phaseNs, turnNs), shares = new Float64Array(length);
  for (let k = 0, place = 0; k < length; k++) {
    const into = first + place / pulses * turnNs;
    shares[k] = level(into >= turnNs ? into - turnNs : into);
    place += ahead;
    if (place >= pulses) place -= pulses;
  }
  return shares;
}
function sumPlaces({ count: whole, cycles, average, alone, cost }) {
  const count = Number(whole);
  let sum = 0;
  if (cost <= MAX_LOOKS && alone) {
    const shares = new Float64Array(count).fill(1);
    alone.forEach((cycleOf, i) => {
      const cycle = cycleOf();
      for (let from = 0; from < count; from += cycles[i]) for (let k = 0; k < cycles[i]; k++) shares[from + k] *= cycle[k];
    });
    for (const share of shares) sum += share;
    return { passed: sum / count, sure: true };
  }
  if (cost <= MAX_LOOKS) {
    for (let k = 0; k < count; k++) sum += average(k);
    return { passed: sum / count, sure: true };
  }
  // Too many for that: pairs of consecutive places, a pair at an irregular place
  // in each of many equal stretches. Evenly spaced samples can fall in step with a
  // gate and see it always open or always closed.
  const pairs = Math.ceil(SAMPLED_PAIRS * Math.max(1 / 256, Math.min(1, 8 * count / cost)));
  const longest = BigInt(whole.toString(2).length + 32);
  for (let i = 0; i < pairs; i++) {
    // Beyond what a number holds exactly, a place takes as many irregular bits as
    // the pattern is long, so that it has no divisor in common with it.
    if (whole <= MAX_PATTERN) {
      const k = Math.floor((i + scattered(i)) * count / pairs);
      sum += average(k) + average(k + 1);
    } else {
      let bits = 0n, size = 0n;
      for (let n = 1; size < longest; n++, size += 32n) bits = bits << 32n | BigInt(scattered(i + n * pairs) * 2 ** 32);
      const k = ((BigInt(i) << size) + bits) * whole / BigInt(pairs) >> size;
      sum += average(k) + average(k + 1n);
    }
  }
  return { passed: sum / (2 * pairs), sure: sum > 0 };
}
// Square gates whose frequencies are small multiples of a common one keep step,
// so they are taken as one gate that turns at that frequency.
function gatesInStep(gates) {
  const groups = [];
  for (const gate of gates) {
    // `each` holds how many turns every gate of a group makes in one of the group.
    const joins = known => {
      if (!known.gates[0].square || windowOf(known) !== windowOf(gate)) return null;
      const [a, b] = rateRatio(gate.frequencyMHz, known.frequencyMHz), common = greatestCommonDivisor(a * known.turns, b), times = b / common;
      const each = [...known.each.map(turns => turns * times), a * known.turns / common];
      return each.reduce((sum, turns) => sum + turns, 0n) <= MAX_OPENINGS ? each : null;
    };
    let each = null;
    const group = gate.square && groups.find(known => (each = joins(known)));
    if (!group) groups.push({ gates: [gate], each: [1n], turns: 1n, durationNs: gate.durationNs, stage: gate.stage, atNs: gate.atNs, turnNs: gate.turnNs, phaseNs: gate.phaseNs, frequencyMHz: gate.frequencyMHz });
    else {
      group.gates.push(gate);
      Object.assign(group, { each, turns: each[0], turnNs: group.gates[0].turnNs * Number(each[0]) });
    }
  }
  for (const group of groups) if (group.gates[0].shape !== 'sine') group.pieces = (group.gates[0].square ? squarePieces(group) : rampPieces(group.gates[0])).filter(([from, to]) => to > from);
  return groups;
}
// What a group of gates passes on average at `phases` places evenly spaced over
// its turn: `level` as a function of a time at one of them, when that jumps, and
// its mean over the turn.
function gatePart({ gates, turnNs, durationNs, stage, atNs, pieces }, phases) {
  const [gate] = gates, part = { turnNs, durationNs, stage, atNs, phases, stepNs: turnNs / phases, jumps: [], curved: !gate.square };
  if (gate.shape === 'sine') {
    const at = share => gateTransmissionAt(gate, gate.phaseNs + share * turnNs), mean = (at(0) + at(0.5)) / 2;
    return { ...part, mean, curved: phases === 1, level: phases > 1 ? () => mean : into => at(into / turnNs) };
  }
  if (pieces.length > 1 || !gate.square) part.jumps = pieces.map(([from]) => from * turnNs);
  const mean = pieces.reduce((sum, [from, to, a, b]) => sum + (to - from) * (a + b) / 2, 0), level = pieceMean(pieces, phases);
  return { ...part, mean, level: into => level(into / turnNs) };
}
// Straight pieces of a turn that starts where the first gate opens:
// [from, to, value at from, value at to].
function rampPieces(gate) {
  const rise = Math.min(1, Math.max(0, gate.symmetry ?? 1)), high = Number.isFinite(gate.high) ? gate.high : 1;
  const low = Number.isFinite(gate.low) ? gate.low : 1 - Math.min(1, Math.max(0, gate.depth ?? 1)), [bottom, top] = gate.invert ? [1 - low, 1 - high] : [low, high];
  return [[0, rise, bottom, top], [rise, 1, top, bottom]];
}
function squarePieces({ gates, turnNs, each }) {
  const [{ phaseNs }] = gates, edges = [0, 1];
  for (const [i, gate] of gates.entries()) for (let n = 0; n < each[i]; n++) for (const ns of [0, gate.openNs]) edges.push(positiveMod((gate.phaseNs + n * gate.turnNs + ns - phaseNs) / turnNs, 1));
  edges.sort((a, b) => a - b);
  return edges.slice(1).map((to, i) => {
    const middle = phaseNs + (edges[i] + to) / 2 * turnNs, value = gates.reduce((product, gate) => product * gateTransmissionAt(gate, middle), 1);
    return [edges[i], to, value, value];
  });
}
function pieceMean(used, phases) {
  return place => {
    const first = place * phases - Math.floor(place * phases);   // the lowest place, in steps between places
    let sum = 0;
    for (const [from, to, a, b] of used) {
      const i = Math.max(0, Math.ceil(from * phases - first)), end = to === 1 ? phases : Math.min(phases, Math.ceil(to * phases - first));
      if (end <= i) continue;
      // Rounding can put a place just outside a very short piece.
      const along = ((first + (i + end - 1) / 2) / phases - from) / (to - from);
      sum += (end - i) * (a + (b - a) * Math.min(1, Math.max(0, along)));
    }
    return sum / phases;
  };
}
// A fixed number between 0 and 1 for each integer, without a pattern.
function scattered(i) {
  let x = Math.imul(i + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
}
const greatestCommonDivisor = (a, b) => (b ? greatestCommonDivisor(b, a % b) : a);
const leastCommonMultiple = (a, b) => a / greatestCommonDivisor(a, b) * b;

// The number of pulses after which every gate's pattern on a train of period
// `periodNs` repeats. A gate whose rate is p/q of the train's (in lowest terms)
// comes back to the same pulse after q pulses -- a 1 kHz picking gate on an
// 80 MHz train after 80 000, a 3 kHz chopper after 80 000 too, though its own
// period is 80 000/3 pulses -- and all of them after the least common multiple
// of their q. Infinity where that takes longer than MAX_PATTERN.
const MAX_PATTERN = 1e12;
function pulsePattern(gates, repRateMHz) {
  let cycle = 1n;
  for (const { frequencyMHz } of gates) {
    cycle = leastCommonMultiple(cycle, rateRatio(frequencyMHz, repRateMHz)[1]);
    if (cycle > MAX_PATTERN) return Infinity;
  }
  return Number(cycle);
}

// How many turns [p, q] a gate makes in how many pulses, in lowest terms, so that
// it comes back to the same pulse after q. Rates are set in decimal numbers, so
// their ratio is taken from whole millihertz, exactly: periods rounded one by one
// would lose what two gates have in common. A rate worked out from another, as a
// third of it, is the simple fraction that it is to the last digit. Any other two
// are taken as the decimal numbers that they are.
const milliHertz = frequencyMHz => {
  const units = Math.round(frequencyMHz * 1e9);
  return units > 0 && Math.abs(frequencyMHz * 1e9 - units) <= Math.min(0.01, 1e-15 * units) ? units : null;
};
const rateRatios = new Map();   // two rates -> [turns, pulses]
function rateRatio(frequencyMHz, repRateMHz) {
  const key = `${frequencyMHz}/${repRateMHz}`;
  let ratio = rateRatios.get(key);
  if (!ratio) {
    const [turns, pulses] = wholeRates(frequencyMHz, repRateMHz), common = greatestCommonDivisor(turns, pulses);
    if (rateRatios.size >= 4096) rateRatios.clear();
    rateRatios.set(key, ratio = [turns / common, pulses / common]);
  }
  return ratio;
}
// The same for a group of gates in step, which makes a whole number of turns,
// `turns`, of its first gate in one of its own.
function turnsPerPulse({ frequencyMHz, turns = 1n }, repRateMHz) {
  const [a, b] = rateRatio(frequencyMHz, repRateMHz), common = greatestCommonDivisor(a, turns);
  return [a / common, b * (turns / common)];
}
function wholeRates(frequencyMHz, repRateMHz) {
  for (let part = 1; part <= 64; part++) {
    const units = milliHertz(frequencyMHz * part), train = milliHertz(repRateMHz * part);
    if (units && train) return [BigInt(units), BigInt(train)];
  }
  const repeats = lockedDenominator(frequencyMHz / repRateMHz, 1e6);
  if (repeats) return [BigInt(Math.round(frequencyMHz / repRateMHz * repeats)), BigInt(repeats)];
  const [a, b] = [frequencyMHz, repRateMHz].map(rate => {
    // Set in other units, it can have gained a digit too many.
    const rounded = Number(rate.toPrecision(15)), [digits, power = 0] = String(Math.abs(rate - rounded) <= 4.5e-16 * rate ? rounded : rate).split('e'), [whole, part = ''] = digits.split('.');
    return { digits: BigInt(whole + part), power: Number(power) - part.length };
  }), least = Math.min(a.power, b.power);
  return [a, b].map(({ digits, power }) => digits * 10n ** BigInt(power - least));
}
// How far into the turn of a gate pulse `k` of a train comes, in ns. A late pulse
// is found by whole numbers, because its time has too few digits left for that.
function placeOfPulse(gate, repRateMHz) {
  const { turnNs, phaseNs } = gate, [turns, pulses] = turnsPerPulse(gate, repRateMHz), ahead = turns % pulses, all = Number(pulses);
  const step = ahead <= Number.MAX_SAFE_INTEGER ? Number(ahead) : Infinity;
  const share = k => (Number(k) * step <= Number.MAX_SAFE_INTEGER ? Number(k) * step % all : Number(BigInt(k) * ahead % pulses)) / all;
  return k => positiveMod(share(k) * turnNs - phaseNs, turnNs);
}
// The denominator q of the fraction p/q that a positive ratio is, to rounding,
// with q at most maxDenominator; null when there is none.
function lockedDenominator(ratio, maxDenominator) {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return null;
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let rest = ratio;
  for (let step = 0; step < 64; step++) {
    const whole = Math.floor(rest);
    [h0, h1] = [h1, whole * h1 + h0];
    [k0, k1] = [k1, whole * k1 + k0];
    if (k1 > maxDenominator) return null;
    if (h1 > 0 && Math.abs(ratio * k1 - h1) <= 1e-15 * h1) return k1;
    const fraction = rest - whole;
    if (!(fraction > 0)) return null;
    rest = 1 / fraction;
  }
  return null;
}

// Time-domain trace a photodetector would show on an oscilloscope: where each
// pulse of the train lands in time, how much of it survived every temporal
// gate on its path (chopper, gated AOM, or a polarization modulator read
// through an analyzer), and the continuous gate envelope behind them.
//
// The window defaults to two periods of whichever is slower — the pulse train
// or the slowest modulation — so an alternating pattern (e.g. a 20 MHz train
// switched at 10 MHz) always shows at least one full repeat of its structure.
// `delayNs` shifts what is DRAWN without touching what is evaluated: gates are
// defined against emission time and carry their own optical path, so a pulse
// that arrives late must still be gated by where it was when it passed the
// chopper. Only its position on the screen moves.
export function scopeTrace(pulse, { samples = 200, spanNs: forcedSpanNs, startNs = 0, delayNs = 0 } = {}) {
  if (pulse?.interferenceUnknown) return null;
  const repRateMHz = Number.isFinite(pulse?.repRateMHz) && pulse.repRateMHz > 0
    ? Math.min(1e6, Math.max(0.001, pulse.repRateMHz)) : null;
  if (!repRateMHz) return null;
  const pulsePeriodNs = 1000 / repRateMHz;
  // What the detector sums. Each branch is one distinctly gated share of the
  // arriving light, weighted on the scale where a whole source beam is 1, so
  // an element that only passes half the light draws a trace that only
  // reaches half height -- and a beam whose gates never fully close (an AOM's
  // zeroth order below perfect efficiency) sits on the floor its residual
  // leaves rather than dropping to zero.
  //
  // Falling back to one unit-weight branch keeps every reading built before
  // branches existed, and every caller that hands in a bare pulse, working.
  const branches = (Array.isArray(pulse?.branches) && pulse.branches.length
    ? pulse.branches
    : [{ weight: 1, gates: (Array.isArray(pulse?.trains) ? pulse.trains : [pulse])
      .flatMap(train => (Array.isArray(train?.gates) ? train.gates : [])) }])
    .map(b => ({
      weight: Number.isFinite(b.weight) ? Math.max(0, b.weight) : 1,
      gates: (Array.isArray(b.gates) ? b.gates : []).filter(g => Number.isFinite(g?.opl)),
    }))
    .filter(b => b.weight > 0);
  const gates = branches.flatMap(b => b.gates);
  const gatePeriodsNs = gates.map(g => 1000 / Math.min(1e6, Math.max(0.000001, g.frequencyMHz || 1)));
  const slowestGateNs = gatePeriodsNs.length ? Math.max(...gatePeriodsNs) : 0;
  const spanNs = Number.isFinite(forcedSpanNs) && forcedSpanNs > 0
    ? forcedSpanNs
    : 2 * Math.max(pulsePeriodNs, slowestGateNs);
  const phaseNs = Number.isFinite(pulse.phaseNs) ? pulse.phaseNs : 0;
  // Level of the summed beam at one emission time, gates and weights applied.
  const levelAt = emittedNs => branches.reduce((sum, b) => sum
    + b.weight * (b.gates.length ? pulseTransmissionAt({ ...pulse, gates: b.gates }, emittedNs) : 1), 0);

  // Pulse arrivals inside the window, each scaled by what survived the gates.
  // Very dense trains are bounded so one window can't emit thousands of spikes.
  const maxPulses = 240;
  const from = Number.isFinite(startNs) ? startNs : 0;
  const to = from + spanNs;
  const lag = Number.isFinite(delayNs) ? delayNs : 0;
  const first = Math.ceil((from - lag - phaseNs) / pulsePeriodNs);
  const pulses = [];
  for (let k = first; pulses.length < maxPulses; k++) {
    const emittedNs = phaseNs + k * pulsePeriodNs;
    const tNs = emittedNs + lag;
    if (tNs > to + 1e-9) break;
    if (tNs < from - 1e-9) continue;
    pulses.push({ tNs, amplitude: levelAt(emittedNs) });
  }

  const count = Math.max(2, Math.min(600, Math.round(samples)));
  const envelope = [];
  for (let i = 0; i < count; i++) {
    const tNs = from + spanNs * i / (count - 1);
    envelope.push({
      tNs,
      value: branches.reduce((sum, b) => sum
        + b.weight * b.gates.reduce((acc, gate) => acc * gateTransmissionAt(gate, tNs - lag), 1), 0),
    });
  }

  return {
    spanNs,
    startNs: from,
    delayNs: lag,
    repRateMHz,
    modulationMHz: slowestGateNs > 0 ? 1000 / slowestGateNs : null,
    truncated: pulses.length >= maxPulses,
    pulses,
    envelope,
  };
}

function finiteTrack(track) {
  return track && Array.isArray(track.pts) && Array.isArray(track.opls)
    && track.pts.length >= 2 && track.pts.length === track.opls.length
    && track.pts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    && track.opls.every(Number.isFinite);
}

// Interpolate a world-space point and retain the segment coordinate for any
// local quantities (currently GDD) that evolve along the same traced segment.
function trackSampleAtOpticalPath(track, target) {
  if (!finiteTrack(track) || !Number.isFinite(target)) return null;
  const opls = track.opls;
  if (target < opls[0] - 1e-9 || target > opls.at(-1) + 1e-9) return null;
  for (let i = 0; i < opls.length - 1; i++) {
    const a = opls[i], b = opls[i + 1];
    if (target > b + 1e-9) continue;
    const span = b - a;
    const t = span > 1e-12 ? Math.min(1, Math.max(0, (target - a) / span)) : 0;
    const p = track.pts[i], q = track.pts[i + 1];
    const dx = q.x - p.x, dy = q.y - p.y;
    return {
      x: p.x + dx * t,
      y: p.y + dy * t,
      angle: Math.atan2(dy, dx) * 180 / Math.PI,
      segmentIndex: i,
      segmentT: t,
    };
  }
  return null;
}

// Interpolate a world-space point at an absolute optical path length.
export function pointAtOpticalPath(track, target) {
  const sample = trackSampleAtOpticalPath(track, target);
  return sample ? { x: sample.x, y: sample.y, angle: sample.angle } : null;
}

export function traceValueAt(events, target, key) {
  let value = 0, previous = null;
  for (const event of (Array.isArray(events) ? events : [])) {
    if (!Number.isFinite(event?.opl) || !Number.isFinite(event?.[key])) continue;
    if (target < event.opl - 1e-9) {
      if (previous && event.linear === true && event.opl > previous.opl) {
        const t = Math.min(1, Math.max(0, (target - previous.opl) / (event.opl - previous.opl)));
        value = previous[key] + (event[key] - previous[key]) * t;
      } else if (previous) value = previous[key];
      break;
    }
    previous = event;
    value = event[key];
  }
  return value;
}

// A filtered pulse is timed by a numerical transform, and inside glass the
// GDD changes every frame; the packet takes it to a step whose quadratic phase
// at the edge of the filtered band stays under 0.05 rad -- δ·Δω²/16 -- so the
// answers can be reused without the step mattering. The bound is on the
// phase, not on the GDD's own digits: a path that nearly cancels a large
// source chirp keeps its small residual.
function packetGdd(pulse, gddFs2) {
  const pieces = pulse?.spectrumReshaped ? pulse.filteredPieces : null;
  if (!gddFs2 || !Array.isArray(pieces) || !pieces.length) return gddFs2;
  const lo = Math.min(...pieces.map(p => p.lo)), hi = Math.max(...pieces.map(p => p.hi));
  const bandwidth = 2 * Math.PI * 299.792458 * (1 / lo - 1 / hi);
  if (!(bandwidth > 0)) return gddFs2;
  const step = 0.8 / (bandwidth * bandwidth);
  return Math.round(gddFs2 / step) * step;
}

// The local temporal envelope represented at one position on a traced path.
// The same source metadata and accumulated dispersion feed detector readouts,
// probes, scopes and these travelling packets, so their durations cannot drift.
function pulseEnvelopeAtSample(track, sample, target) {
  if (!sample || !track.pulse) return null;
  const inputPulseWidthFs = Math.min(1e9, Math.max(1, track.pulse.pulseWidthFs || 100));
  const gddFs2 = traceValueAt(track.gddTrace, target, 'gdd');
  const groupDelayDifferenceFs = traceValueAt(
    track.groupDelayDifferenceTrace, target, 'value',
  );
  // A sampled field answers for itself; one that failed leaves the glyph at
  // its configured length rather than handing the pulse to the analytic
  // model, which declines sampled pulses anyway.
  const sampled = track.pulse.field ? fieldMetrics(track.pulse.field, gddFs2)?.fwhmFs : null;
  const derived = track.pulse.field
    ? { durationFs: Number.isFinite(sampled) ? sampled : null, model: 'Sampled envelope · argon capillary' }
    : pulseDurationAfterDispersion(track.pulse, packetGdd(track.pulse, gddFs2), groupDelayDifferenceFs);
  const pulseWidthFs = Number.isFinite(derived?.durationFs)
    ? derived.durationFs : inputPulseWidthFs;
  const stretchFactor = pulseWidthFs / inputPulseWidthFs;
  return {
    gddFs2,
    groupDelayDifferenceFs,
    dispersionModel: derived?.model ?? null,
    inputPulseWidthFs,
    pulseWidthFs,
    stretchFactor,
    // The schematic packet is a symbol, not a scale drawing: 12 mm already
    // stands in for 150 fs, which is physically 0.045 mm. Scaling that symbol
    // in direct proportion made a real case (100 mm of N-SF11 at 532 nm,
    // a true 4.9x stretch) draw a 59 mm packet — more than half the length of
    // the rod producing it — and the old 8x ceiling allowed a packet as long
    // as the whole component. A square-root mapping keeps the ordering and
    // stays clearly visible while the extremes stop swamping the bench.
    // The real duration and factor remain un-clamped on the marker for
    // readback and detector reporting.
    visualStretch: Math.min(3, Math.max(track.pulse.field ? 0.12 : 0.4, Math.sqrt(stretchFactor))),
  };
}

export function pulseEnvelopeAtOpticalPath(track, target) {
  return pulseEnvelopeAtSample(track, trackSampleAtOpticalPath(track, target), target);
}

// Packet centres visible on one traced path at the requested simulation time.
// In physical mode, spacing and packet length use cT and c*tau. Schematic mode
// intentionally uses a fixed workbench-scale spacing while detector timing
// remains physical; the UI labels that distinction explicitly.
// How far apart packets are drawn along the path, in millimetres of optical
// path. The schematic spacing is an integer sub-multiple of the true one
// rather than a flat ~140 mm: packets stay visible on a bench-sized sketch,
// but a path difference of one whole repetition period still lands packets
// back on top of each other. That keeps the animation honest about
// synchronization — two beams that genuinely coincide in time always *look*
// coincident where they meet, which is how a delay line actually gets
// aligned. (Alignment is necessary rather than sufficient: every
// sub-multiple looks aligned too, and only the inspector's picosecond
// readout tells those apart.)
function packetSpacing(periodNs, physical, schematicSpacingMm) {
  const trueSpacing = C_MM_PER_NS * periodNs;
  if (physical) return trueSpacing;
  const divisions = Math.max(1, Math.round(trueSpacing / Math.max(20, schematicSpacingMm)));
  return trueSpacing / divisions;
}

export function pulseMarkers(track, timeNs, {
  mode = 'schematic',
  schematicSpacingMm = 140,
  schematicWidthMm = 12,
  maxMarkers = 80,
} = {}) {
  if (!finiteTrack(track) || !track.pulse || !Number.isFinite(timeNs)) return [];
  const repRateMHz = Math.min(1e6, Math.max(0.001, track.pulse.repRateMHz || 80));
  const periodNs = 1000 / repRateMHz;
  const physical = mode === 'physical';
  const spacing = packetSpacing(periodNs, physical, schematicSpacingMm);
  const speed = physical ? C_MM_PER_NS : spacing / periodNs;
  const phaseNs = Number.isFinite(track.pulse.phaseNs) ? track.pulse.phaseNs : 0;
  // A train emitted later (its pulse phase) is drawn as if it had that much
  // more path, c times the delay, in either mode: in schematic mode too, a
  // beam timed onto another by its emission phase and one timed by its path
  // then look coincident where they meet (an OPA's seed, set by path, and the
  // amplified light, timed by the pump's phase, were drawn 22 mm apart).
  const leadMm = phaseNs * C_MM_PER_NS;
  const phase = positiveMod(timeNs * speed - leadMm, spacing);
  const lo = track.opls[0], hi = track.opls.at(-1);
  const k0 = Math.ceil((lo - phase) / spacing);
  const k1 = Math.floor((hi - phase) / spacing);
  const count = Math.max(0, k1 - k0 + 1);
  // Extremely dense physical trains are sampled across the whole path. Keeping
  // only the last packets makes the visible workbench look empty near the source.
  const stride = count > maxMarkers ? Math.ceil(count / maxMarkers) : 1;
  const markers = [];
  for (let k = k0; k <= k1 && markers.length < maxMarkers; k += stride) {
    const opl = phase + k * spacing;
    // When this packet left the source, on the source's own clock.
    const emissionTimeNs = timeNs - (opl + leadMm) / speed + phaseNs;
    const activeGates = (track.pulse.gates || []).filter(gate => opl >= gate.opl);
    const transmission = pulseTransmissionAt({ ...track.pulse, gates: activeGates }, emissionTimeNs);
    if (transmission <= 0) continue;
    const point = trackSampleAtOpticalPath(track, opl);
    const envelope = pulseEnvelopeAtSample(track, point, opl);
    if (point && envelope) {
      const physicalWidthMm = C_MM_PER_NS * envelope.pulseWidthFs * 1e-6;
      const widthMm = physical
        ? physicalWidthMm
        : Math.max(2, schematicWidthMm * envelope.visualStretch);
      markers.push({
        x: point.x, y: point.y, angle: point.angle,
        opl, widthMm, physicalWidthMm, transmission,
        ...envelope,
      });
    }
  }
  return markers;
}

// Arrival events at one optical-path position between two display-clock times.
// This uses the same physical/schematic packet speed as `pulseMarkers`, so a
// deposited preview marker coincides with the animated packet reaching a
// surface. Dense trains are bounded rather than trying to represent every
// physical pulse in a single animation frame.
export function pulseArrivalsAtPath(track, fromTimeNs, toTimeNs, targetOpl, {
  mode = 'schematic',
  schematicSpacingMm = 140,
  maxEvents = 96,
} = {}) {
  if (!finiteTrack(track) || !track.pulse || !Number.isFinite(fromTimeNs)
      || !Number.isFinite(toTimeNs) || !Number.isFinite(targetOpl)
      || toTimeNs <= fromTimeNs || targetOpl < track.opls[0] - 1e-9
      || targetOpl > track.opls.at(-1) + 1e-9) return [];
  const repRateMHz = Math.min(1e6, Math.max(0.001, track.pulse.repRateMHz || 80));
  const periodNs = 1000 / repRateMHz;
  const physical = mode === 'physical';
  const spacing = packetSpacing(periodNs, physical, schematicSpacingMm);
  const speed = physical ? C_MM_PER_NS : spacing / periodNs;
  const phaseNs = Number.isFinite(track.pulse.phaseNs) ? track.pulse.phaseNs : 0;
  // As pulseMarkers draws them: the emission phase counts as c times its
  // delay of extra path.
  const leadMm = phaseNs * C_MM_PER_NS;
  const firstArrival = (targetOpl + leadMm) / speed;
  const firstIndex = Math.floor((fromTimeNs - firstArrival) / periodNs) + 1;
  const lastIndex = Math.floor((toTimeNs - firstArrival + 1e-9) / periodNs);
  if (lastIndex < firstIndex) return [];
  const total = lastIndex - firstIndex + 1;
  const stride = total > maxEvents ? Math.ceil(total / maxEvents) : 1;
  const activeGates = (track.pulse.gates || []).filter(gate => targetOpl + 1e-9 >= gate.opl);
  const arrivals = [];
  for (let i = firstIndex; i <= lastIndex && arrivals.length < maxEvents; i += stride) {
    const timeNs = firstArrival + i * periodNs;
    const emissionTimeNs = timeNs - (targetOpl + leadMm) / speed + phaseNs;
    const transmission = pulseTransmissionAt({ ...track.pulse, gates: activeGates }, emissionTimeNs);
    if (transmission > 1e-9) arrivals.push({ timeNs, transmission });
  }
  return arrivals;
}
