// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  averagedPulse, CLOSED_GATE, gateAverage,
  C_MM_PER_NS, pointAtOpticalPath, pulseEnvelopeAtOpticalPath,
  pulseArrivalsAtPath, pulseGateTransmission, pulseMarkers, pulseTransmissionAt,
} from '../sketch/js/pulses.js';

const track = {
  pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }],
  opls: [0, 100, 200],
  pulse: { repRateMHz: 1000, pulseWidthFs: 100, phaseNs: 0 },
};

test('optical-path interpolation crosses polyline boundaries without invalid coordinates', () => {
  assert.deepEqual(pointAtOpticalPath(track, 50), { x: 50, y: 0, angle: 0 });
  assert.deepEqual(pointAtOpticalPath(track, 150), { x: 100, y: 50, angle: 90 });
  assert.equal(pointAtOpticalPath(track, 250), null);
});

test('physical pulse markers use c times period and wrap deterministically', () => {
  const longTrack = { ...track, pts: [{ x: 0, y: 0 }, { x: 700, y: 0 }], opls: [0, 700] };
  const atZero = pulseMarkers(longTrack, 0, { mode: 'physical' });
  assert.equal(atZero.length, 3);
  assert.ok(Math.abs(atZero[1].opl - C_MM_PER_NS) < 1e-9);
  const shifted = pulseMarkers(longTrack, 0.5, { mode: 'physical' });
  assert.ok(Math.abs(shifted[0].opl - C_MM_PER_NS * 0.5) < 1e-9);
  assert.ok(shifted.every(m => Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.widthMm)));
});

test('local GDD stretches and then recompresses the visible Gaussian envelope', () => {
  const dispersiveTrack = {
    pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 }],
    opls: [0, 100, 200, 300],
    // No dispersion before the first optic; +1000 fs² between the two
    // compensators; zero again after an equal negative correction.
    gddTrace: [
      { opl: 0, gdd: 0, linear: false },
      { opl: 100, gdd: 1000, linear: false },
      { opl: 200, gdd: 0, linear: false },
    ],
    pulse: {
      repRateMHz: 1000, pulseWidthFs: 10, phaseNs: 0,
      pulseShape: 'gauss', transformLimited: true,
    },
  };
  const input = pulseEnvelopeAtOpticalPath(dispersiveTrack, 50);
  const stretched = pulseEnvelopeAtOpticalPath(dispersiveTrack, 150);
  const compressed = pulseEnvelopeAtOpticalPath(dispersiveTrack, 250);
  assert.equal(input.pulseWidthFs, 10);
  assert.ok(stretched.pulseWidthFs > 250);
  assert.ok(stretched.stretchFactor > 25);
  assert.equal(compressed.pulseWidthFs, 10);
  assert.equal(compressed.visualStretch, 1);

  // The drawn packet is a symbol, so its length is a square root of the real
  // stretch and hard-capped: a genuine 4.9x case (100 mm of N-SF11 at 532 nm)
  // used to draw a packet longer than half the rod producing it.
  assert.equal(stretched.visualStretch, 3, 'extreme display length is bounded');
  assert.ok(stretched.visualStretch < Math.sqrt(stretched.stretchFactor) + 1e-9,
    'display growth must stay sublinear in the real stretch');
  const midway = pulseEnvelopeAtOpticalPath({
    ...dispersiveTrack,
    gddTrace: [{ opl: 0, gdd: 0, linear: false }, { opl: 100, gdd: 175, linear: false }],
  }, 150);
  assert.ok(midway.stretchFactor > 4.5 && midway.stretchFactor < 5.5, `factor ${midway.stretchFactor}`);
  assert.ok(midway.visualStretch > 2.1 && midway.visualStretch < 2.4,
    `a ~5x stretch should draw about 2.2x longer, got ${midway.visualStretch}`);
});

test('schematic markers remain visible and bounded for extreme pulse settings', () => {
  const extreme = { ...track, pulse: { repRateMHz: 0.001, pulseWidthFs: 1e9, phaseNs: -1e6 } };
  const markers = pulseMarkers(extreme, 1e9, { mode: 'schematic' });
  assert.ok(markers.length <= 80);
  assert.ok(markers.every(m => Number.isFinite(m.x) && Number.isFinite(m.y)));
});

test('dense physical trains are sampled across the path instead of only at its far end', () => {
  const dense = {
    pts: [{ x: 0, y: 0 }, { x: 6000, y: 0 }],
    opls: [0, 6000],
    pulse: { repRateMHz: 1e6, pulseWidthFs: 1, phaseNs: 0 },
  };
  const markers = pulseMarkers(dense, 0, { mode: 'physical' });
  assert.ok(markers.length > 60 && markers.length <= 80);
  assert.ok(markers[0].opl < 100);
  assert.ok(markers.at(-1).opl > 5000);
});

test('pulse gating respects aligned and opposed gate phases', () => {
  const first = { opl: 0, frequencyMHz: 1, duty: 0.5, phaseNs: 0 };
  const aligned = { repRateMHz: 80, phaseNs: 0, gates: [first, { ...first }] };
  const opposed = { repRateMHz: 80, phaseNs: 0, gates: [first, { ...first, phaseNs: 500 }] };
  assert.ok(Math.abs(pulseGateTransmission(aligned) - 0.5) < 1e-9);
  assert.equal(pulseGateTransmission(opposed), 0);
});

test('sinusoidal AOM modulation grades pulse intensity instead of imposing a half-cycle blackout', () => {
  const pulse = {
    pulseWidthFs: 100,
    gates: [{ opl: 0, frequencyMHz: 1, phaseNs: 0, shape: 'sine', depth: 1 }],
  };
  assert.ok(Math.abs(pulseTransmissionAt(pulse, 0) - 1) < 1e-12);
  assert.ok(Math.abs(pulseTransmissionAt(pulse, 250) - 0.5) < 1e-12);
  assert.ok(Math.abs(pulseTransmissionAt(pulse, 500)) < 1e-12);
  assert.ok(pulseTransmissionAt(pulse, 375) > 0 && pulseTransmissionAt(pulse, 375) < 0.5);
});

test('gate averaging spans very slow allowed gate cycles', () => {
  const slowGate = {
    repRateMHz: 1e6,
    phaseNs: 0,
    gates: [{ opl: 0, frequencyMHz: 0.000001, duty: 0.5, phaseNs: 0 }],
  };
  assert.ok(Math.abs(pulseGateTransmission(slowGate) - 0.5) < 0.01);
});

test('gate averaging spans the beat period of nearly synchronized clocks', () => {
  const nearSync = {
    repRateMHz: 1,
    phaseNs: 0,
    gates: [{ opl: 0, frequencyMHz: 1.0001, duty: 0.5, phaseNs: 0 }],
  };
  assert.ok(Math.abs(pulseGateTransmission(nearSync) - 0.5) < 0.02);
});

test('finite pulse duration is clipped by a temporal gate', () => {
  const gate = { opl: 0, frequencyMHz: 1, duty: 0.5, phaseNs: 0 };
  const narrow = { repRateMHz: 1, pulseWidthFs: 100, phaseNs: 0, gates: [gate] };
  const broad = { ...narrow, pulseWidthFs: 800e6 };
  assert.equal(pulseGateTransmission(narrow), 1);
  assert.ok(Math.abs(pulseGateTransmission(broad) - 0.5) < 0.03);
});

test('a train timed by its emission phase is drawn where a train timed by its path is, in both modes', () => {
  // Two 1 kHz trains meeting on one line: A emitted at 0 after 392 mm of path,
  // B emitted 162 mm / c later after only 230 mm -- they coincide (an OPA's
  // seed and the light it amplified, timed by the pump's phase). Schematic
  // mode used to shrink the phase by its time scale and draw them 22 mm apart.
  const line = (opl0, phaseNs) => ({
    pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], opls: [opl0, opl0 + 1000],
    pulse: { repRateMHz: 0.001, pulseWidthFs: 1000, phaseNs },
  });
  const a = line(392, 0), b = line(230, 162 / C_MM_PER_NS);
  for (const mode of ['schematic', 'physical']) {
    for (const t of [0.6, 123.4, 5e5]) {
      const xa = pulseMarkers(a, t, { mode }).map(m => m.x), xb = pulseMarkers(b, t, { mode }).map(m => m.x);
      assert.equal(xa.length, xb.length, `${mode} ${t}`);
      xa.forEach((x, i) => assert.ok(Math.abs(x - xb[i]) < 1e-6, `${mode} at ${t} ns: ${x} vs ${xb[i]}`));
    }
    // The arrival events a detector preview deposits agree too.
    const arrive = track => pulseArrivalsAtPath(track, 0, 3e6, track.opls[0] + 500, { mode }).map(e => e.timeNs);
    const [ta, tb] = [arrive(a), arrive(b)];
    assert.ok(ta.length > 0 && ta.length === tb.length);
    ta.forEach((t, i) => assert.ok(Math.abs(t - tb[i]) < 1e-6, `${mode}: arrival ${t} vs ${tb[i]}`));
  }
});

test('a gated average counts every pulse of the whole pattern', () => {
  const gate = (frequencyMHz, duty = 0.5, phaseNs = 0.2) => ({ opl: 0, frequencyMHz, duty, phaseNs, shape: 'square' });
  const average = (repRateMHz, ...gates) => pulseGateTransmission({ repRateMHz, pulseWidthFs: 100, phaseNs: 1, gates });
  // Every second pulse, beside a gate that takes 512 pulses.
  assert.equal(average(192, gate(96)), 0.5);
  assert.equal(average(192, gate(96), { ...gate(0.375), shape: 'sine', depth: 0 }), 0.5);
  assert.equal(average(192, gate(96), gate(0.375)), 0.25);
  // Three pulses do not divide the 4096 samples.
  assert.ok(Math.abs(average(80, gate(80 / 3, 0.3)) - 1 / 3) < 1e-12);
  // Longer than is counted pulse by pulse: a 100 Hz chopper on 80 MHz.
  assert.ok(Math.abs(average(80, gate(40), gate(1e-4, 0.65)) - 0.325) < 1e-9);
  // Runs of pulses at irregular places fall in step with neither a slow nor a
  // fast gate: every 120 000 pulses here, and 1 920 000 with a 100 Hz chopper.
  for (const phaseNs of [0, 100, 200]) assert.ok(Math.abs(average(120, gate(2.503, 0.5, phaseNs)) - 0.5) < 1e-9, `phase ${phaseNs} ns`);
  assert.equal(average(192, gate(96)), 0.5);
  assert.ok(Math.abs(average(192, gate(96), gate(1e-4)) - 0.25) < 1e-9);
});

test('two gates a few hertz apart are averaged over the whole beat between them', () => {
  // 1000 and 1001 Hz at 2 MHz come back together after two million pulses.
  const gate = (frequencyMHz, phaseNs = 0) => ({ opl: 0, frequencyMHz, duty: 0.4, phaseNs, shape: 'square' });
  const pulse = (...gates) => ({ repRateMHz: 2, pulseWidthFs: 200, phaseNs: 0, gates });
  for (const phaseNs of [0, 250000, 500000]) {
    const beating = pulse(gate(0.001), gate(0.001001, phaseNs));
    assert.ok(Math.abs(pulseGateTransmission(beating) - 0.16) < 1e-9, `${phaseNs} ns: ${pulseGateTransmission(beating)}`);
  }
  // 1000 and 1000.1 Hz at 200 MHz: two billion pulses.
  const wide = (frequencyMHz, phaseNs = 0) => ({ ...gate(frequencyMHz, phaseNs), duty: 0.2 });
  for (const phaseNs of [250000, 750000]) {
    const passed = pulseGateTransmission({ ...pulse(wide(0.001), wide(0.0010001, phaseNs)), repRateMHz: 200 });
    assert.ok(Math.abs(passed - 0.04) < 1e-9, `${phaseNs} ns: ${passed}`);
  }
  // Of one frequency they can miss each other altogether, and that is counted.
  const opposed = pulse(gate(0.001), gate(0.001, 500000));
  assert.deepEqual(gateAverage(opposed), { passed: 0, sure: true });
  // Open together for one pulse in two million, which no sample meets.
  const rare = frequencyMHz => ({ ...gate(frequencyMHz, 100000), duty: 0.0002 });
  assert.deepEqual(gateAverage(pulse(rare(0.001), rare(0.001001))), { passed: 5e-7, sure: true });
  // One gate opens when the other closes, beside a third that takes for ever to come round.
  const opposed3 = { ...pulse({ ...gate(20.00001), duty: 0.5 }, { ...gate(20.00001, 500 / 20.00001), duty: 0.5 }, gate(1.0001e-6)), repRateMHz: 80 };
  assert.deepEqual(gateAverage(opposed3), { passed: 0, sure: true });
  // Two frequencies set to a few hertz share too long a pattern to count.
  const rarer = (frequencyMHz, phaseNs) => ({ ...gate(frequencyMHz, phaseNs), duty: 0.0001 });
  assert.deepEqual(gateAverage({ ...pulse(rarer(5.00001, 0.01), rarer(5.00003, 90)), repRateMHz: 80 }), { passed: 0, sure: false });
});

test('a single pulse that passes in a long pattern is found', () => {
  // Two 1 kHz gates at 200 MHz that are open together for 5 ns of each millisecond.
  const gate = phaseNs => ({ opl: 0, frequencyMHz: 0.001, duty: 0.5, phaseNs, shape: 'square' });
  for (const shift of [0, 15, 400000]) {
    const passed = pulseGateTransmission({ repRateMHz: 200, pulseWidthFs: 200, phaseNs: 0, gates: [gate(shift), gate(500005 + shift)] });
    assert.ok(passed > 0, `${shift} ns`);
  }
});

test('a gate that never opens adds no pattern of its own', () => {
  const pulse = { repRateMHz: 3, pulseWidthFs: 200, phaseNs: 0, gates: [{ opl: 0, frequencyMHz: 0.0015, duty: 0.5, phaseNs: 0, shape: 'square' }] };
  const closed = { ...pulse, gates: [...pulse.gates, CLOSED_GATE] };
  assert.equal(pulseGateTransmission(closed), 0);
  assert.equal(pulseGateTransmission(averagedPulse([[1, pulse], [1, closed]])), pulseGateTransmission(pulse) / 2);
});

test('the average over rays is the sum of what each ray passes, for any pattern', () => {
  const gate = (frequencyMHz, phaseNs, more = {}) => ({ opl: 0, frequencyMHz, duty: 0.4, phaseNs, shape: 'square', ...more });
  const pulse = (...gates) => ({ repRateMHz: 80, pulseWidthFs: 200, phaseNs: 0, gates });
  // Short, long and never repeating patterns, one that varies smoothly, an inverted and a partly open one.
  const later = [gate(0.0010001, 3000), gate(1.234, 5), gate(0.777, 0, { shape: 'sine', depth: 1 }), gate(0.001, 7, { invert: true }), gate(0.0030001, 7, { low: 0.2 })];
  const [a, b, c] = [pulse(gate(0.001, 0)), pulse(gate(0.001, 12.5)), pulse(gate(0.001, 0), gate(40, 1))];
  for (const last of [[], ...later.map(g => [g]), later.slice(0, 3)]) {
    const beam = averagedPulse([[0.5, a], [0.3, b], [0.2, c]]), after = one => pulseGateTransmission({ ...one, gates: [...one.gates, ...last] });
    const want = 0.5 * after(a) + 0.3 * after(b) + 0.2 * after(c);
    assert.ok(Math.abs(after(beam) - want) < 1e-15, `${after(beam)}, ${want}`);
  }
});

test('gates followed from edge to edge pass what a count of every pulse gives', () => {
  const gate = (frequencyMHz, phaseNs, more = {}) => ({ opl: 0, frequencyMHz, duty: 0.4, phaseNs, shape: 'square', ...more });
  for (const [repRateMHz, pulses, pulseWidthFs, ...gates] of [
    [80, 80000, 200, gate(0.001, 100)], [80, 80000, 200, gate(0.001, 100, { invert: true }), gate(40, 0, { duty: 0.5 })],
    [80, 240000, 200, gate(0.001, 100, { low: 0.25 }), gate(2.503, 3), gate(80 / 3, 0.3)],
    [120, 120000, 200, gate(2.503, 0), gate(0.01, 77, { shape: 'sine', depth: 0.6 })],
    // Too many edges to follow: a 5 % chopper with either order of a square AOM, and gates of nearly one frequency.
    [80, 2000000, 200, gate(6.4e-4, 725000, { duty: 0.05 }), gate(4.997, 0)], [80, 2000000, 200, gate(6.4e-4, 725000, { duty: 0.05 }), gate(4.997, 0, { invert: true })],
    [250, 250000, 100, gate(15.823, 0.2, { duty: 0.5 }), gate(15.823, 32, { duty: 0.5 }), gate(0.001, 0, { duty: 0.3 })],
    [80, 800000, 200, gate(4.9971, 1, { low: 0.1 }), gate(5.0033, 3, { invert: true })],
    // Equal sines and ramps count twice, not once.
    ...['sine', 'sawtooth'].map(shape => [80, 4, 200, gate(20, 0, { shape, depth: 1 }), gate(20, 0, { shape, depth: 1 })]),
    // A ramp that jumps within the pulse, beside a gate that does nothing and beside a square one.
    [80, 80000, 1e5, gate(80, 0.2, { shape: 'sawtooth', depth: 1 }), gate(5.003, 0, { shape: 'sine', depth: 0 })],
    [80, 80000, 1e5, gate(80, 0.2, { shape: 'sawtooth', depth: 1 }), gate(5.003, 0)],
    // Pulses of 3 ns that the edges cut.
    [10, 10000, 3e6, gate(0.1, 51), gate(0.25, 101, { invert: true })],
  ]) {
    const pulse = { repRateMHz, pulseWidthFs, phaseNs: 2, gates };
    let passed = 0;
    for (let k = 0; k < pulses; k++) passed += pulseTransmissionAt(pulse, 2 + k * 1000 / repRateMHz);
    assert.ok(Math.abs(pulseGateTransmission(pulse) - passed / pulses) < 1e-9, `${JSON.stringify(gates)}: ${pulseGateTransmission(pulse)}, ${passed / pulses}`);
  }
  // Both gates open during a long pulse, but never at the same instant.
  for (const pulseWidthFs of [200, 1e5, 1e6]) {
    const apart = { repRateMHz: 80, pulseWidthFs, phaseNs: 0, gates: [gate(250.001, 0.2, { opl: 60, duty: 0.2 }), gate(500.002, -0.6, { opl: 123, duty: 0.5 })] };
    assert.deepEqual(gateAverage(apart), { passed: 0, sure: true }, `${pulseWidthFs} fs`);
    // Rates 1 : 2 to the last digit, in a pattern of 40 million pulses.
    const locked = { ...apart, gates: [{ ...apart.gates[0], frequencyMHz: 250.000002 }, { ...apart.gates[1], frequencyMHz: 500.000004 }] };
    assert.deepEqual(gateAverage(locked), { passed: 0, sure: true }, `${pulseWidthFs} fs, locked`);
  }
  // Two gates open together for 50 ps within a 3 ns pulse, and a ramp that jumps within one of 100 ps.
  const brief = { repRateMHz: 80, pulseWidthFs: 3e6, phaseNs: 0, gates: [gate(80, 0.2, { opl: 67.5, duty: 0.5 }), gate(80, -6, { opl: 67.5, duty: 0.5 })] };
  assert.ok(Math.abs(gateAverage(brief).passed - 0.05 / 3) < 1e-9 && Math.abs(pulseTransmissionAt(brief, 0) - 0.05 / 3) < 1e-9);
  const ramp = gate(80, 0.2, { opl: 60, shape: 'sawtooth', depth: 1 }), jump = { repRateMHz: 80, pulseWidthFs: 1e5, phaseNs: 0 };
  const alone = gateAverage({ ...jump, gates: [ramp] }).passed;
  assert.ok(Math.abs(alone - 0.4986265) < 1e-6);   // 49.86 ps near its top, 50.14 ps near its bottom
  assert.ok(Math.abs(gateAverage({ ...jump, gates: [ramp, gate(5.003, 0, { opl: 140, shape: 'sine', depth: 0 })] }).passed - alone) < 1e-9);
  // A laser at a third of 72.5 MHz behind a 10 Hz chopper and a gate of its own rate.
  const third = { repRateMHz: 72.5 / 3, pulseWidthFs: 200, phaseNs: 0, gates: [gate(1e-5, 100, { duty: 0.3 }), gate(72.5 / 3, 20, { duty: 0.05 })] };
  assert.deepEqual([gateAverage(third).passed, gateAverage({ ...third, phaseNs: 20 }).passed].map(value => +value.toFixed(6)), [0, 0.3]);
  // A slow ramp on a fast train passes its mean.
  assert.ok(Math.abs(gateAverage({ repRateMHz: 1000, pulseWidthFs: 200, phaseNs: 0, gates: [gate(0.0015, 133333, { shape: 'sawtooth', symmetry: 0.5, depth: 0.2 })] }).passed - 0.9) < 1e-9);
  // Two billion pulses: 5 % of 5 %, whatever the offset.
  for (const phaseNs of [0, 15625]) {
    const passed = pulseGateTransmission({ repRateMHz: 200, pulseWidthFs: 200, phaseNs: 0, gates: [gate(0.016, 0, { duty: 0.05 }), gate(0.0160013, phaseNs, { duty: 0.05 })] });
    assert.ok(Math.abs(passed - 0.0025) < 1e-9, `${phaseNs} ns: ${passed}`);
  }
});

test('a pulse on the edge of a gate is clipped in a fast train too', () => {
  // 1 ns pulses at 100 MHz: one of the two gate edges falls on every second pulse.
  const pulse = { repRateMHz: 100, pulseWidthFs: 1e6, phaseNs: 0, gates: [{ opl: 0, frequencyMHz: 50, duty: 0.5, phaseNs: 0, shape: 'square' }] };
  assert.ok(Math.abs(pulseTransmissionAt(pulse, 0) - 0.5) < 0.02);
  assert.equal(pulseTransmissionAt(pulse, 5), 1);
  assert.equal(pulseTransmissionAt(pulse, 15), 0);
});

test('a pulse as long as many turns of a gate passes its share of them', () => {
  const gate = (frequencyMHz, phaseNs, more = {}) => ({ opl: 0, frequencyMHz, duty: 0.5, phaseNs, shape: 'square', ...more });
  for (const lengthNs of [512, 513, 1000]) {
    const long = { repRateMHz: 1, pulseWidthFs: lengthNs * 1e6, phaseNs: 0, gates: [gate(1000, 0.2, { opl: 60, duty: 0.2 })] };
    assert.ok(Math.abs(gateAverage(long).passed - 0.2) < 1e-9, `${lengthNs} ns`);
    const sine = { ...long, gates: [gate(1000, 0.2, { shape: 'sine', depth: 1 }), gate(1000, 0.2, { shape: 'sine', depth: 1 })] };
    assert.ok(Math.abs(gateAverage(sine).passed - 3 / 8) < 1e-6, `${lengthNs} ns, two sines`);
  }
});

test('a pattern that never ends is averaged in a moment', () => {
  const gate = (frequencyMHz, more = {}) => ({ opl: 0, frequencyMHz, duty: 0.5, phaseNs: 0, shape: 'square', ...more });
  // Pulse 180 billion comes so late that a nanosecond no longer changes its time.
  const { passed } = gateAverage({ repRateMHz: 0.01, pulseWidthFs: 1e8, phaseNs: 0, gates: [gate(0.00100000001), gate(1000)] });
  assert.ok(Math.abs(passed - 0.25) < 0.01, `${passed}`);
});

test('a gate that lets everything through changes nothing', () => {
  const chop = { opl: 59, frequencyMHz: 1, duty: 0.5, phaseNs: 0.2, shape: 'square' }, idle = { opl: 140, frequencyMHz: 5.003, duty: 0.5, phaseNs: 0, shape: 'sine', depth: 0 };
  for (const [pulseWidthFs, share] of [[200, 0], [1e5, (59 / C_MM_PER_NS - 0.2 + 0.05) / 0.1]]) {
    const pulse = { repRateMHz: 1, pulseWidthFs, phaseNs: 0, gates: [chop] };
    for (const gates of [[chop], [chop, idle]]) assert.ok(Math.abs(gateAverage({ ...pulse, gates }).passed - share) < 1e-6, `${pulseWidthFs} fs, ${gates.length}`);
  }
});

test('the whole pattern of two gates counts, however long it is', () => {
  const chop = (hertz, phaseNs) => ({ opl: 60, frequencyMHz: hertz / 1e6, duty: 0.25, phaseNs, shape: 'square' });
  // They repeat after ten million million pulses, and meet in a quarter of a quarter.
  for (const phaseNs of [0, 500000]) for (const [a, b, off] of [[1000, 1000.001, 1e-9], [1000.001, 1000.003, 0.003]]) {
    const found = gateAverage({ repRateMHz: 10000, pulseWidthFs: 200, phaseNs: 0, gates: [chop(a, 0), chop(b, phaseNs)] });
    assert.ok(Math.abs(found.passed - 1 / 16) < off, `${a} and ${b} Hz, offset ${phaseNs}: ${found.passed}`);
  }
});

test('a frequency with many digits keeps its place at late pulses', () => {
  for (const frequencyMHz of [500.00000000001, 160.000000000001, 0.00012345678901]) for (const phaseNs of [0, 0.5]) {
    const { passed } = gateAverage({ repRateMHz: 0.01, pulseWidthFs: 200, phaseNs: 0, gates: [{ opl: 60, frequencyMHz, duty: 0.5, phaseNs, shape: 'square' }] });
    assert.ok(Math.abs(passed - 0.5) < 1e-6, `${frequencyMHz} MHz, offset ${phaseNs}: ${passed}`);
  }
  // A rate that is worked out from another, as a third of it, is that fraction.
  const third = { repRateMHz: 80, pulseWidthFs: 200, phaseNs: 0, gates: [{ opl: 0, frequencyMHz: 80 / 3, duty: 0.5, phaseNs: 0, shape: 'square' }] };
  assert.ok(Math.abs(gateAverage(third).passed - 2 / 3) < 1e-12);
});

test('gates in a simple ratio keep step whatever unit their frequencies were set in', () => {
  // Never open together: one opens in the first 20 % of a turn, the other after 22 %.
  for (const hertz of [1000, 1000.00003, 999.99999, 1234.56789]) {
    const turnNs = 1e9 / hertz, chop = (times, duty, phaseNs) => ({ opl: 0, frequencyMHz: Number((hertz * times).toPrecision(15)) / 1e6, duty, phaseNs, shape: 'square' });
    const pulse = { repRateMHz: 80, pulseWidthFs: 200, phaseNs: 0, gates: [chop(1, 0.2, 0), chop(2, 0.5, 0.22 * turnNs)] };
    assert.deepEqual(gateAverage(pulse), { passed: 0, sure: true }, `${hertz} Hz`);
  }
});
