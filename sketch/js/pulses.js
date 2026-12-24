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
  const text = JSON.stringify(ways, (key, value) => (['ways', 'singles'].includes(key) ? undefined : typeof value === 'number' ? Number(value.toPrecision(9)) : value));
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

// Fraction of one finite-duration pulse that survives all gates encountered so
// far. Ultrashort pulses use the exact centre-time decision. Broader pulses are
// integrated with deterministic midpoint samples so a chopper can clip a pulse
// instead of treating it as an infinitely narrow timestamp.
export const pulseTransmissionAt = (pulse, emissionTimeNs) => pulseTransmission(pulse)(emissionTimeNs);
// The same for many pulses of one train, as a function of when each was emitted.
function pulseTransmission(pulse) {
  const gates = Array.isArray(pulse?.gates) ? pulse.gates.filter(g => Number.isFinite(g?.opl)) : [];
  if (!gates.length) return () => 1;
  const transmissionAt = timeNs => gates.reduce((value, gate) => value * gateTransmissionAt(gate, timeNs), 1);
  const durationNs = pulseDurationNs(pulse);
  const single = singleGates(gates);
  if (durationNs < Math.min(...single.map(gateFeatureNs)) * 0.001) {
    return transmissionAt;
  }
  const shortestPeriodNs = Math.min(...single.map(g => 1000 / Math.min(1e6, Math.max(0.000001, g.frequencyMHz || 1))));
  const samples = Math.min(256, Math.max(32, Math.ceil(durationNs / shortestPeriodNs * 128)));
  return emissionTimeNs => {
    if (gates.every(gate => steadyDuring(gate, emissionTimeNs, durationNs / 2))) return transmissionAt(emissionTimeNs);
    let passed = 0;
    for (let i = 0; i < samples; i++) {
      const offsetNs = ((i + 0.5) / samples - 0.5) * durationNs;
      passed += transmissionAt(emissionTimeNs + offsetNs);
    }
    return passed / samples;
  };
}

const pulseDurationNs = pulse => Math.min(1000, Math.max(1e-6, pulse.pulseWidthFs || 100) * 1e-6);
// The time scale on which a gate changes. A continuously varying gate has no
// narrow feature to resolve, so a quarter period is the scale that matters; a
// square one is only as fine as its shorter phase.
function gateFeatureNs(gate) {
  const periodNs = 1000 / Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1)), duty = Math.min(1, Math.max(0, gate.duty ?? 0.5));
  return gate.shape === 'sine' || gate.shape === 'sawtooth' ? periodNs / 4 : periodNs * Math.max(1e-6, Math.min(duty, 1 - duty));
}
// Whether a gate stays as it is over a pulse: it has no edge or jump within the
// pulse, and a sine or a ramp changes slowly compared with it.
function steadyDuring(gate, emissionTimeNs, halfPulseNs) {
  if (gate.closed) return true;
  if (gate.ways) {
    const shifted = emissionTimeNs - (gate.phaseNs || 0);
    let known = steadyWays.get(gate.ways);
    if (known?.halfPulseNs !== halfPulseNs) steadyWays.set(gate.ways, known = { halfPulseNs, at: new Map() });
    let steady = known.at.get(shifted);
    if (steady === undefined) {
      steady = gate.ways.every(way => way.gates.every(g => steadyDuring(g, shifted, halfPulseNs)));
      if (known.at.size < MAX_KEPT_AVERAGES) known.at.set(shifted, steady);
    }
    return steady;
  }
  const periodNs = 1000 / Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1));
  const varies = gate.shape === 'sine' || gate.shape === 'sawtooth';
  if (varies && 2 * halfPulseNs >= periodNs / 4 * 0.001) return false;
  if (gate.shape === 'sine') return true;
  const openNs = varies ? 0 : Math.min(1, Math.max(0, gate.duty ?? 0.5)) * periodNs;
  const into = positiveMod(emissionTimeNs + gate.opl / C_MM_PER_NS - (gate.phaseNs || 0), periodNs);
  return Math.min(into, Math.abs(into - openNs), periodNs - into) > halfPulseNs;
}
const steadyWays = new WeakMap();   // ways -> { emission time -> steady }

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
  const periodNs = 1000 / Math.min(1e6, Math.max(0.001, pulse.repRateMHz || 80));
  const phaseNs = Number.isFinite(pulse.phaseNs) ? pulse.phaseNs : 0, widthFs = pulse.pulseWidthFs || 100;
  let passed = 0, sure = true;
  for (const { weight, gates: together } of gateTerms(gates, -phaseNs).values()) {
    const found = trainAverage(together, periodNs, widthFs);
    passed += weight * found.passed;
    sure &&= found.sure;
  }
  return { passed, sure: sure || passed > 0 };
}
// A product of gates, some of them averages over rays, written as a sum over the
// rays: name -> { weight, gates }, every gate timed from the train's pulse zero.
function gateTerms(gates, shiftNs) {
  let terms = new Map([['', { weight: 1, gates: [] }]]);
  for (const gate of gates) {
    if (gate.closed) return new Map();
    const factors = gate.ways
      ? gate.ways.flatMap(way => [...gateTerms(way.gates, shiftNs + (gate.phaseNs || 0)).values()].map(term => ({ weight: way.weight * term.weight, gates: term.gates })))
      : [{ weight: 1, gates: [timedGate(gate, shiftNs)] }];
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
function timedGate(gate, shiftNs) {
  const frequencyMHz = Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1)), turnNs = 1000 / frequencyMHz;
  const phaseNs = Math.round(positiveMod((gate.phaseNs || 0) + shiftNs - gate.opl / C_MM_PER_NS, turnNs) * 1e8) / 1e8;
  const timed = { ...gate, opl: 0, frequencyMHz, turnNs, phaseNs, openNs: Math.min(1, Math.max(0, gate.duty ?? 0.5)) * turnNs, square: gate.shape !== 'sine' && gate.shape !== 'sawtooth' };
  timed.name = [frequencyMHz, timed.square ? '' : gate.shape, phaseNs, gate.duty ?? 0.5, gate.depth ?? 1, gate.symmetry ?? 1, gate.high ?? '', gate.low ?? '', gate.invert ? 1 : 0].join(',');
  return timed;
}
// Where in its turn a square gate is at a time, with an edge that rounding puts
// just before or after a pulse taken as falling on it.
function placeInTurn(gate, timeNs) {
  const into = positiveMod(timeNs - gate.phaseNs, gate.turnNs), near = 1e-7 + 1e-15 * timeNs;
  return into > gate.turnNs - near ? 0 : Math.abs(into - gate.openNs) < near ? gate.openNs : into;
}
function levelAt(gate, timeNs) {
  if (!gate.square) return gateTransmissionAt(gate, timeNs);
  const level = placeInTurn(gate, timeNs) < gate.openNs ? (Number.isFinite(gate.high) ? gate.high : 1) : (Number.isFinite(gate.low) ? gate.low : 0);
  return gate.invert ? 1 - level : level;
}

// What a train passes on average through plain gates, in the cheaper of two ways
// that both count every pulse: from edge to edge, or by places in the pattern
// that the gates have in common.
const trainAverages = new Map();   // gates, period and width -> { passed, sure }
const EDGE_PULSES = 16, MAX_TABLE = 50000, MAX_STEPS = 200000, MAX_PLACES = 1e6, SAMPLED_PAIRS = 131072;
function trainAverage(gates, periodNs, widthFs) {
  const key = `${periodNs}|${widthFs}|${gates.map(g => g.name).join(';')}`;
  let found = trainAverages.get(key);
  if (!found) {
    const durationNs = pulseDurationNs({ pulseWidthFs: widthFs });
    // Pulses much shorter than anything a gate does are taken at their centre.
    const halfNs = durationNs < Math.min(...gates.map(gateFeatureNs)) * 0.001 ? 0 : durationNs / 2;
    const edges = edgePlan(gates, periodNs, halfNs), places = placePlan(gates, periodNs, halfNs);
    // Gates that cut the same pulse do not act on it one by one, so pulses that
    // are integrated go from edge to edge wherever that can be done.
    const byEdges = edges.cost <= (halfNs ? MAX_STEPS : Math.min(places.count, MAX_PLACES));
    found = byEdges ? { passed: followEdges(gates, edges, periodNs, halfNs, widthFs), sure: true } : sumPlaces(places, periodNs);
    if (trainAverages.size >= 20000) trainAverages.clear();
    trainAverages.set(key, found);
  }
  return found;
}

// From edge to edge: a square gate that stays as it is over many pulses is
// followed from one edge to the next, and the pulses in between are added up at
// once. The other gates are written out for one turn of their common pattern.
function edgePlan(gates, periodNs, halfNs) {
  const edged = gates.filter(gate => gate.square && gate.turnNs >= EDGE_PULSES * periodNs && gate.turnNs > 8 * halfNs);
  const others = gates.filter(gate => !edged.includes(gate)), turn = pulsePattern(others, periodNs), cycle = pulsePattern(gates, periodNs);
  const steps = edged.reduce((sum, gate) => sum + 2 * cycle * periodNs / gate.turnNs * (1 + 2 * halfNs / periodNs), 1);
  return { edged, others, turn, cycle, cost: turn <= MAX_TABLE ? steps + (others.length ? turn : 0) : Infinity };
}
function followEdges(gates, { edged, others, turn, cycle }, periodNs, halfNs, widthFs) {
  const shareOf = list => (halfNs ? pulseTransmission({ pulseWidthFs: widthFs, gates: list }) : timeNs => list.reduce((share, gate) => share * levelAt(gate, timeNs), 1));
  const all = shareOf(gates), other = shareOf(others), sums = new Float64Array(others.length ? turn + 1 : 0);
  if (others.length) for (let k = 0; k < turn; k++) sums[k + 1] = sums[k] + other(k * periodNs);
  const sumOthers = (from, to) => (others.length ? (Math.floor(to / turn) - Math.floor(from / turn)) * sums[turn] + sums[to % turn] - sums[from % turn] : to - from);
  let passed = 0;
  for (let k = 0; k < cycle;) {
    const timeNs = k * periodNs;
    let level = 1, until = Infinity, closed = 0, onEdge = false;
    for (const gate of edged) {
      const into = placeInTurn(gate, timeNs), edge = (into < gate.openNs ? gate.openNs : gate.turnNs) - into, here = levelAt(gate, timeNs);
      if (halfNs && Math.min(into, Math.abs(into - gate.openNs), edge) < halfNs) onEdge = true;
      const next = k + Math.max(1, Math.ceil((edge - halfNs) / periodNs - 1e-6));
      level *= here;
      until = Math.min(until, next);
      if (!here) closed = Math.max(closed, next);
    }
    if (onEdge) { passed += all(timeNs); k++; continue; }
    // While a gate is closed the others do not matter.
    const end = Math.min(cycle, level ? until : closed);
    if (level) passed += level * sumOthers(k, end);
    k = end;
  }
  return passed / cycle;
}

// By places: a gate comes back to the same pulse after `turn` pulses. Among the
// pulses that lie at one place in the pattern of `count` pulses, which holds
// every factor that two of these turns share, each gate runs through its own
// phases whatever the others do. Their averages there simply multiply. Square
// gates of one frequency keep step, so they are taken as one gate.
function placePlan(gates, periodNs, halfNs) {
  const alike = new Map();
  for (const gate of gates) {
    const name = gate.square ? gate.turnNs : gate.name;
    alike.set(name, [...(alike.get(name) || []), gate]);
  }
  const groups = [...alike.values()], turns = groups.map(([gate]) => lockedDenominator(periodNs / gate.turnNs, MAX_PATTERN));
  let count = 1;
  turns.forEach((a, i) => turns.slice(0, i).forEach(b => {
    const common = a && b ? greatestCommonDivisor(a, b) : Infinity;
    count = common < Infinity && count < Infinity ? count / greatestCommonDivisor(count, common) * common : Infinity;
  }));
  count = Math.min(count, pulsePattern(gates, periodNs));
  return { count, places: groups.map((group, i) => atPlace(group, turns[i] ? turns[i] / greatestCommonDivisor(turns[i], count) : 1, periodNs, halfNs)) };
}
function sumPlaces({ count, places }, periodNs) {
  const share = k => places.reduce((product, mean) => product && product * mean(k), 1);
  let sum = 0;
  if (count <= MAX_PLACES) {
    for (let k = 0; k < count; k++) sum += share(k);
    return { passed: sum / count, sure: true };
  }
  // Too many places for that: pairs of consecutive ones, a pair at an irregular
  // place in each of many equal stretches. Evenly spaced samples can fall in step
  // with a gate and see it always open or always closed.
  for (let i = 0; i < SAMPLED_PAIRS; i++) {
    const k = Math.floor((i + scattered(i)) * count / SAMPLED_PAIRS);
    sum += share(k) + share(k + 1);
  }
  return { passed: sum / (2 * SAMPLED_PAIRS), sure: sum > 0 };
}
// What a gate, or square gates of one frequency, pass on average at `phases`
// places evenly spaced over their turn, as a function of a pulse at one of them.
function atPlace(gates, phases, periodNs, halfNs) {
  const [gate] = gates, { turnNs } = gate, half = halfNs / turnNs;
  const mean = gate.shape === 'sine' ? sineMean(gate, phases, half) : pieceMean(gate.square ? squarePieces(gates, half) : rampPieces(gate), phases, 1e-7 / turnNs * phases + 1e-9);
  return k => mean(positiveMod(k * periodNs - gate.phaseNs, turnNs) / turnNs);
}
function sineMean(gate, phases, half) {
  const at = turn => levelAt(gate, gate.phaseNs + turn * gate.turnNs), middle = (at(0) + at(0.5)) / 2, swing = (at(0) - at(0.5)) / 2;
  if (phases > 1) return () => middle;
  const kept = half ? Math.sin(2 * Math.PI * half) / (2 * Math.PI * half) : 1;
  return place => middle + kept * swing * Math.cos(2 * Math.PI * place);
}
// Straight pieces of a turn that starts where the first gate opens:
// [from, to, value at from, value at to].
function rampPieces(gate) {
  const rise = Math.min(1, Math.max(0, gate.symmetry ?? 1)), high = Number.isFinite(gate.high) ? gate.high : 1;
  const low = Number.isFinite(gate.low) ? gate.low : 1 - Math.min(1, Math.max(0, gate.depth ?? 1)), [bottom, top] = gate.invert ? [1 - low, 1 - high] : [low, high];
  return [[0, rise, bottom, top], [rise, 1, top, bottom]];
}
function squarePieces(gates, half) {
  const [{ turnNs, phaseNs }] = gates, inTurn = x => positiveMod(x, 1), rising = (a, b) => a - b;
  const edges = [...new Set([0, 1, ...gates.flatMap(gate => [0, gate.openNs].map(ns => inTurn((gate.phaseNs + ns - phaseNs) / turnNs)))])].sort(rising);
  const flat = edges.slice(1).map((to, i) => {
    const middle = phaseNs + (edges[i] + to) / 2 * turnNs, value = gates.reduce((product, gate) => product * levelAt(gate, middle), 1);
    return [edges[i], to, value, value];
  });
  if (!half) return flat;
  // A pulse that is not short sees each edge as a slope as long as itself.
  const whole = flat.reduce((sum, [from, to, value]) => sum + (to - from) * value, 0);
  const until = x => flat.reduce((sum, [from, to, value]) => sum + Math.max(0, Math.min(to, x - Math.floor(x)) - from) * value, Math.floor(x) * whole);
  const bends = [...new Set([0, 1, ...edges.flatMap(edge => [inTurn(edge - half), inTurn(edge + half)])])].sort(rising), seen = x => (until(x + half) - until(x - half)) / (2 * half);
  const passed = x => (seen(x) < 1e-9 ? 0 : seen(x));   // closed is closed, whatever rounding leaves
  return bends.slice(1).map((to, i) => [bends[i], to, passed(bends[i]), passed(to)]);
}
function pieceMean(pieces, phases, near) {
  const used = pieces.filter(([from, to]) => to > from);
  return place => {
    const first = place * phases - Math.floor(place * phases + near);   // the lowest place, in steps between places
    let sum = 0;
    for (const [from, to, a, b] of used) {
      const i = Math.max(0, Math.ceil(from * phases - first - near)), end = to === 1 ? phases : Math.min(phases, Math.ceil(to * phases - first - near));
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

// The number of pulses after which every gate's pattern on a train of period
// `periodNs` repeats. A gate whose rate is p/q of the train's (in lowest terms)
// comes back to the same pulse after q pulses -- a 1 kHz picking gate on an
// 80 MHz train after 80 000, a 3 kHz chopper after 80 000 too, though its own
// period is 80 000/3 pulses -- and all of them after the least common multiple
// of their q. The ratio is read as the fraction a continued expansion finds.
// Where that takes longer than MAX_PATTERN, or never happens, so many pulses
// stand for the pattern, or as many as 64 turns of the slowest gate take. It
// does not limit the work, which followTrain does.
const MAX_PATTERN = 1e12;
function pulsePattern(gates, periodNs) {
  let cycle = 1, longest = MAX_PATTERN;
  for (const gate of gates) {
    const pulsesPerTurn = 1000 / Math.min(1e6, Math.max(0.000001, gate.frequencyMHz || 1)) / periodNs;
    longest = Math.max(longest, Math.ceil(64 * pulsesPerTurn));
    const repeats = lockedDenominator(1 / pulsesPerTurn, MAX_PATTERN);
    cycle = repeats ? cycle / greatestCommonDivisor(cycle, repeats) * repeats : Infinity;
    if (cycle > MAX_PATTERN) cycle = Infinity;
  }
  return Math.min(cycle, longest);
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
    if (h1 > 0 && Math.abs(ratio * k1 - h1) <= 1e-12 + 1e-15 * h1) return k1;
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
