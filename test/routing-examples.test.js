// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// The four routing examples do what their pages say: each is traced as
// shipped, then with the one control its page tells the reader to change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registry } from '../sketch/js/elements.js';
import '../sketch/js/detector-instruments.js';
import { parseSketch } from '../sketch/js/state.js';
import { traceScene } from '../sketch/js/raytrace.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';

const close = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

// Trace an example, optionally after editing elements by id, and return a
// reader of detector readings by id. Readings are snapshotted because the
// next trace replaces the tracer's detector cache.
async function run(path, edit = () => {}) {
  const text = await readFile(new URL(`../Examples/${path}.json`, import.meta.url), 'utf8');
  const scene = parseSketch(text, registry);
  const byId = id => scene.elements.find(el => el.id === id);
  edit(byId);
  const traced = traceScene(scene.elements, scene.beams);
  for (const drawable of traced.drawables) {
    for (const point of drawable.pts || []) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  }
  const readings = new Map(scene.elements
    .filter(el => registry[el.type].readoutKind && el.type !== 'display')
    .map(el => [el.id, structuredClone(enhancedReading(el, scene.elements))]));
  return id => readings.get(id);
}
const signal = reading => reading ? reading.signal : 0;

const WAVELENGTHS = 'Beam Routing/Wavelength combining and separation — dichroic mirrors';
const SEND_RETURN = 'Beam Routing/Polarization send–return separation — PBS and quarter-wave plate';
const EPI = 'Microscopy Implementations/Epi-fluorescence microscope';
const IQ = 'Interferometers/IQ optical modulator — nested Mach–Zehnder';

test('three colours share one axis and each leaves at its own port', async () => {
  const at = await run(WAVELENGTHS);
  for (const [port, wl] of [['out-488', 488], ['out-561', 561], ['out-640', 640]]) {
    close(at(port).signal, 0.9);
    close(at(port).bandMin, wl);
    close(at(port).bandMax, wl);
  }
  // The pick-off sees all three colours on the shared axis.
  close(at('monitor').signal, 0.3);
  close(at('monitor').bandMin, 488);
  close(at('monitor').bandMax, 640);
});

test('a dichroic edge on the wrong side of a colour sends it to the next port', async () => {
  const at = await run(WAVELENGTHS, byId => { byId('split-488').params.cutoff = 450; });
  assert.equal(at('out-488'), null);
  close(at('out-561').signal, 1.8);
  close(at('out-561').bandMin, 488);
  close(at('out-640').signal, 0.9);
});

test('a combiner edge on the wrong side never puts its laser on the axis', async () => {
  const at = await run(WAVELENGTHS, byId => { byId('combine-488').params.cutoff = 450; });
  assert.equal(at('out-488'), null);
  close(at('monitor').signal, 0.2);
  close(at('out-561').signal, 0.9);
});

test('the quarter-wave double pass sends the whole return to the return port', async () => {
  close((await run(SEND_RETURN))('receive').signal, 1);
  // Fast axis along the polarization: the return retraces to the laser.
  close(signal((await run(SEND_RETURN, byId => { byId('qwp').params.a = 0; }))('receive')), 0);
  // Halfway: elliptical on the way out, half the return at each port.
  close((await run(SEND_RETURN, byId => { byId('qwp').params.a = 22.5; }))('receive').signal, 0.5);
});

test('the half-wave plate sets how much light is sent at all', async () => {
  close((await run(SEND_RETURN, byId => { byId('hwp').params.a = 22.5; }))('receive').signal, 0.5);
  close(signal((await run(SEND_RETURN, byId => { byId('hwp').params.a = 45; }))('receive')), 0);
});

test('only the fluorescence reaches the epi PMT, through the pinhole', async () => {
  const pmt = (await run(EPI))('pmt');
  assert.ok(pmt.signal > 5e-4 && pmt.signal < 0.05, `collected fraction ${pmt.signal}`);
  // The 525/50 filter's own band, to within its sampling: nothing at 488 nm.
  close(pmt.bandMin, 502, 0.5);
  close(pmt.bandMax, 532, 0.5);
});

// The PMT's amplified output in a.u., as its inspector prints it (gain 10^4).
const epiOutput = async edit => signal((await run(EPI, edit))('pmt')) * 1e4;

test('the epi pinhole stops fluorescence from above and below the focus', async () => {
  const at = gap => epiOutput(byId => { Object.assign(byId('pinhole').params, { gap, length: 60 }); });
  close(await at(0.5), 30.1, 0.1);
  close(await at(2), 50.1, 0.1);
  close(await at(25), 180.4, 0.1);
});

test('the epi page: a wide pinhole left in place hides the optical section', async () => {
  const thin = (gap, dy) => epiOutput(byId => {
    byId('pinhole').params.gap = gap;
    byId('stage').params.activeThickness = 0.5;
    byId('stage').y += dy;
  });
  for (const dy of [-0.24, 0, 0.24]) close(await thin(0.5, dy), 32, 0.1);
  for (const dy of [-0.8, -0.3, 0.3, 0.8]) close(await thin(0.5, dy), 0);
  for (const dy of [-0.8, 0.8]) close(await thin(2, dy), 10.7, 0.1);
});

test('the epi page: a beam wider than the pupil loses excitation there', async () => {
  const output = beamWidth => epiOutput(byId => { byId('excitation').params.beamWidth = beamWidth; });
  const shipped = await output(6);
  // Any beam that fits the 8 mm pupil gives the same reading.
  close(await output(8), shipped, 1e-3);
  close(await output(12), 20.4, 0.1);
  close(await output(12) / shipped, 0.68, 0.005);
});

test('the epi page: the NA factor is this drawing\'s throughput', async () => {
  const factor = async nrays => {
    const at = na => epiOutput(byId => {
      Object.assign(byId('pinhole').params, { gap: 25, length: 60 });
      byId('stage').params.channels[0].nrays = nrays;
      byId('objective').params.na = na;
    });
    return await at(0.65) / await at(0.4);
  };
  close(await factor(20), 1.333, 0.01);
  close(await factor(30), 1.222, 0.01);
  close(await factor(48), 1.304, 0.01);
});

test('the epi isolator stops the fluorescence the dichroic sends towards the laser', async () => {
  const beforeIsolator = async edit => {
    const text = await readFile(new URL(`../Examples/${EPI}.json`, import.meta.url), 'utf8');
    const scene = parseSketch(text, registry);
    edit(scene);
    // Rays (not the closed beam outlines) travelling left, seen between the excitation filter and the isolator.
    return traceScene(scene.elements, scene.beams).drawables.some(d => d.type === 'path' && (d.pts || []).some((p, i) =>
      i && p.x < d.pts[i - 1].x - 1 && p.x < 180 && d.pts[i - 1].x > 180 && Math.abs(p.y - 200) < 20));
  };
  assert.equal(await beforeIsolator(() => {}), false);
  assert.equal(await beforeIsolator(scene => {
    scene.elements = scene.elements.filter(el => el.type !== 'isolator');
  }), true);
});

test('the epi PMT goes dark when the filters stop matching the dye', async () => {
  // An emission filter clear of the GFP band passes nothing: no 488 nm leak.
  close(signal((await run(EPI, byId => { byId('emission-filter').params.center = 620; }))('pmt')), 0);
  // A dichroic edge below the laser line transmits the excitation instead
  // of sending it to the sample.
  close(signal((await run(EPI, byId => { byId('dichroic').params.cutoff = 450; }))('pmt')), 0);
  // No sample in the focus, no signal.
  close(signal((await run(EPI, byId => { byId('stage').y += 60; }))('pmt')), 0);
});

// Drive both arms of one child modulator push-pull by a total of `deg`.
const drive = (byId, child, deg) => {
  byId(`${child}-plus`).params.depthDeg = deg / 2;
  byId(`${child}-minus`).params.depthDeg = -deg / 2;
};

test('in quadrature the output power is I² + Q², whatever the signs', async () => {
  const shipped = await run(IQ);
  close(shipped('output').signal, 0.5);
  close(shipped('unused').signal, 0.5);
  close(signal(shipped('i-monitor')), 0);
  close(signal(shipped('q-monitor')), 0);
  for (const qDeg of [120, -120]) {
    const at = await run(IQ, byId => { drive(byId, 'i', 60); drive(byId, 'q', qDeg); });
    // I = sin 30°, Q = ±sin 60°: (I² + Q²)/4 at each port, the rest at the monitors.
    close(at('output').signal, 0.25);
    close(at('unused').signal, 0.25);
    close(at('i-monitor').signal, 0.375);
    close(at('q-monitor').signal, 0.125);
  }
});

test('without the 90° shift I and Q interfere and their signs show', async () => {
  const sum = [];
  for (const qDeg of [120, -120]) {
    const at = await run(IQ, byId => { drive(byId, 'i', 60); drive(byId, 'q', qDeg); byId('quadrature').params.depthDeg = 0; });
    sum.push([at('output').signal, at('unused').signal]);
    close(at('output').signal + at('unused').signal, 0.5);
  }
  // (I ∓ Q)²/8 and (I ± Q)²/8 with I = 1/2, Q = √3/2: the ports swap with the sign.
  close(sum[0][0], (2 - Math.sqrt(3)) / 8);
  close(sum[0][1], (2 + Math.sqrt(3)) / 8);
  close(sum[1][0], sum[0][1]);
  close(sum[1][1], sum[0][0]);
});

test('an undriven I/Q modulator sends everything to its monitors', async () => {
  const at = await run(IQ, byId => { drive(byId, 'i', 0); drive(byId, 'q', 0); });
  close(signal(at('output')), 0);
  close(signal(at('unused')), 0);
  close(at('i-monitor').signal, 0.5);
  close(at('q-monitor').signal, 0.5);
});
