// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The pump an OPO converts, traced: one pulse is one pump, whether it arrives
// whole or as the wavelength samples dispersive glass made of it
// (docs/physics/opo-pump.md). The crystal's OPO mode and the OPO element.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createElement, registry, newSampleChannel, mixStateText } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, probeBeamsAt, opoReading, mixReading, displacerReading, supercontinuumReading, specimenIncidentBeams, mixingLeftOutFromLastTrace, MIXING_LEFT_OUT_NOTE } from '../sketch/js/raytrace.js';
import { parseSketch } from '../sketch/js/state.js';
import { pulseGateTransmission, pulseTransmissionAt } from '../sketch/js/pulses.js';

await import('../sketch/js/detector-instruments.js');
await import('../sketch/js/etalon.js');

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  return el;
};
const close = (a, b, tol, label = '') => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const laser = (params = {}) => place('pulsedlaser', -52, { beamMode: 'line', wavelength: 800, pulseWidthFs: 50, ...params });
const rod = (x, length = 5, material = 'nbk7') => place('glassrod', x, { rodlen: length, dia: 20, material });
const compressor = (x, gddFs2) => place('pulsecompressor', x, { gddFs2 });
const bandpass = (x, center, band) => place('filter', x, { ftype: 'bandpass', center, band });
// Both packagings, with the same conversion settings, at x = 200.
const PACKAGES = {
  crystal: params => place('crystal', 200, { convert: 'opo', pumpWl: 800, signalWl: 1200, opoDepletion: 0.5, transmitPump: false, aperture: 20, ...params }),
  element: ({ pumpWl, pumpAcceptanceNm, ...params }) => place('opo', 200, { signalWl: 1200, opoDepletion: 0.5, ...params }),
};
// The element's idler leaves by a port of its own, beside the detector: of a
// converted half, the signal is two thirds (1200 nm of 800 nm).
const CONVERTED = { crystal: 1 / 2, element: 1 / 3 };
const everyPackage = run => { for (const [name, make] of Object.entries(PACKAGES)) run(name, make); };
// A set duration with a linewidth the pump leaves alone.
const timed = { linewidthMode: 'signal', signalLinewidthCm: 300, outputPhase: 'positiveChirp', durationFactor: 1 };

// What the panel, a probe and a detector say of the signal, and what a
// detector in the OPO's place says of the pump.
function signalOf(optics, opo) {
  const elements = optics;
  const pumpDetector = place('detector', 145, { aperture: 40 });
  traceScene([...elements, pumpDetector]);
  const pump = detectorReading(pumpDetector.id);
  const detector = place('detector', 420, { aperture: 12 });
  traceScene([...elements, opo, detector]);
  const reading = detectorReading(detector.id), state = opoReading(opo.id);
  const train = reading?.pulse?.trains.find(t => Math.abs(t.centerWavelengthNm - 1200) < 40);
  const beams = probeBeamsAt(360, 0, 5);
  return {
    pump, pumpFs: pump?.pulse?.stretchedPulseWidthFs, state, reading, train, probe: probeAt(360, 0), beams,
    panelFs: state?.pulses?.signal?.outputDurationFs, detectorFs: train?.stretchedPulseWidthFs, probeFs: probeAt(360, 0)?.pulse?.durationFs ?? null,
    signal: reading?.signal,
  };
}
const agree = (made, expected, tol, label) => {
  close(made.panelFs, expected, tol, `${label}, panel`);
  close(made.detectorFs, expected, tol, `${label}, detector`);
  close(made.probeFs, expected, tol, `${label}, probe`);
};
const noDuration = (made, label) => {
  assert.equal(made.panelFs, null, `${label}, panel`);
  assert.equal(made.detectorFs, null, `${label}, detector`);
  assert.equal(made.probeFs, null, `${label}, probe`);
};

test('a pulse behind glass converts as the pulse does without it', () => {
  everyPackage((name, make) => {
    const alone = signalOf([laser()], make({}));
    close(alone.state.waves.signal.bw, 42.34, 0.01, `${name} without glass`);
    for (const glass of [rod(60), rod(60, 50, 'nsf11')]) {
      const behind = signalOf([laser(), glass], make({}));
      const label = `${name} behind ${glass.params.rodlen} mm ${glass.params.material}`;
      close(behind.state.pumpNm, 800, 1e-9, `${label}: pump`);
      close(behind.state.waves.signal.bw, alone.state.waves.signal.bw, 1e-9, `${label}: signal width`);
      close(behind.state.waves.idler.bw, alone.state.waves.idler.bw, 1e-9, `${label}: idler width`);
      close(behind.state.waves.idler.wl, 2400, 1e-6, `${label}: idler`);
      close(behind.probe.bw, alone.probe.bw, 1e-9, `${label}: width at the probe`);
      close(behind.signal / behind.pump.signal, alone.signal / alone.pump.signal, 1e-9, `${label}: converted share of the pump`);
      agree(behind, alone.panelFs, 1e-6, `${label}: transform-limited duration`);
    }
  });
});

test('the acceptance is judged on the pulse, not on its wavelength samples', () => {
  const make = pumpWl => PACKAGES.crystal({ pumpWl, pumpAcceptanceNm: 1 });
  assert.equal(signalOf([laser(), rod(60)], make(801)).state?.state, 'converting', 'inside');
  // The wing sample at 788 nm lies in this window; the pulse does not.
  const outside = make(788);
  const { state, reading } = signalOf([laser(), rod(60)], outside);
  assert.equal(state, null);
  assert.ok(reading.signal > 0.9, 'the whole pump passes');
  close(reading.wavelength, 800, 0.5, 'as the pump');
});

test('a set duration is a multiple of the one the pump has at the crystal, for panel, probe and detector', () => {
  everyPackage((name, make) => {
    for (const outputPhase of ['positiveChirp', 'unknown']) {
      for (const optics of [[rod(60, 50, 'nsf11')], [rod(60, 5)], [compressor(60, 2500)], [compressor(30, -6000), rod(90, 50, 'nsf11')]]) {
        const made = signalOf([laser(), ...optics], make({ ...timed, outputPhase, durationFactor: 1.5 }));
        const label = `${name}, ${outputPhase}, ${optics.map(o => o.type).join(' + ')}`;
        // No shorter than the 300 cm⁻¹ line's own limit, 49 fs.
        agree(made, Math.max(1.5 * made.pumpFs, 49.0337), 1e-3, label);
      }
    }
    const made = signalOf([laser(), rod(60, 50, 'nsf11')], make(timed));
    close(made.panelFs, 522.256, 1e-3, `${name}: 50 fs after 50 mm of N-SF11`);
  });
});

test('a wide beam shares one duration across its rays, and has none where they disagree', () => {
  everyPackage((name, make) => {
    const wide = laser({ beamMode: 'beam', beamWidth: 4 });
    const flat = signalOf([wide, rod(60, 50, 'nsf11')], make({ ...timed, outputPhase: 'unknown', aperture: 20 }));
    agree(flat, flat.pumpFs, 1e-6, `${name}: through a flat-faced rod`);
    // Half the beam through 50 mm of flint, half past it: no one duration.
    const half = place('glassrod', 60, { rodlen: 50, dia: 20, material: 'nsf11' }, 10.01);
    for (const outputPhase of ['positiveChirp', 'unknown']) noDuration(signalOf([wide, half], make({ ...timed, outputPhase, aperture: 20 })), `${name}: half the beam through glass, ${outputPhase}`);
  });
});

test('no duration is set from a pump that has none, and the transform limit stays independent of it', () => {
  // An etalon's comb is not timed.
  const comb = place('etalon', 60, {});
  everyPackage((name, make) => {
    for (const outputPhase of ['positiveChirp', 'unknown']) noDuration(signalOf([laser(), comb], make({ ...timed, pumpAcceptanceNm: 50, outputPhase })), `${name}, ${outputPhase}`);
    const limits = [[], [comb], [rod(60, 50, 'nsf11')], [compressor(60, 8000)]].map(optics => signalOf([laser(), ...optics], make({ ...timed, pumpAcceptanceNm: 50, outputPhase: 'transformLimited' })));
    for (const made of limits) agree(made, limits[0].panelFs, 1e-6, `${name}: transform-limited`);
  });
});

test('a band a filter cut is one pump of the width that is left, before or behind glass', () => {
  everyPackage((name, make) => {
    const cuts = [[bandpass(30, 806, 8)], [bandpass(30, 806, 8), rod(90)], [rod(30), bandpass(90, 806, 8)]]
      .map(optics => signalOf([laser(), ...optics], make({ pumpWl: 805, pumpAcceptanceNm: 2 })));
    for (const [i, made] of cuts.entries()) {
      close(made.state.pumpNm, cuts[0].state.pumpNm, 0.05, `${name} ${i}: centre`);
      close(made.state.waves.signal.bw, cuts[0].state.waves.signal.bw, 0.02 * cuts[0].state.waves.signal.bw, `${name} ${i}: signal width`);
      close(made.signal / made.pump.signal, cuts[0].signal / cuts[0].pump.signal, 1e-3, `${name} ${i}: converted share`);
      agree(made, made.panelFs, 1e-6, `${name} ${i}`);
    }
    const times = [[bandpass(30, 806, 8), rod(90)], [rod(30), bandpass(90, 806, 8)]].map(optics => signalOf([laser(), ...optics], make({ ...timed, pumpWl: 805, pumpAcceptanceNm: 2 })));
    for (const made of times) agree(made, made.pumpFs, 0.01 * made.pumpFs, `${name}: duration of the filtered pump`);
  });
});

test('an output starts its dispersion at the crystal', () => {
  // Its phase is not the pump's: an output of unknown phase is timed right
  // after the OPO, wherever the pump's chirp came from.
  everyPackage((name, make) => {
    const made = signalOf([laser(), compressor(60, 2500)], make({ ...timed, outputPhase: 'unknown' }));
    agree(made, made.pumpFs, 1e-6, name);
    assert.ok(made.pumpFs > 100, 'the pump arrives stretched');
  });
});

test('the panel names the pump that belongs to the waves it shows', () => {
  const opo = PACKAGES.element({});
  const { state } = signalOf([laser(), rod(60)], opo);
  close(1 / state.waves.signal.wl + 1 / state.waves.idler.wl, 1 / state.pumpNm, 1e-12, 'photon energy');
  const text = registry.opo.params.find(p => p.key === 'opoState').readout(opo.params, opo);
  assert.match(text, /Pump 800 nm → signal 1200 nm · idler 2400 nm/);
});

test('a notch leaves one pump with a hole in it; bands further apart than they are wide are two', () => {
  const notch = (x, center, band) => place('filter', x, { ftype: 'notch', center, band });
  everyPackage((name, make) => {
    const alone = signalOf([laser()], make({}));
    // Before glass, behind it and without it, and as the notch closes.
    for (const [optics, tol] of [[[notch(30, 800, 4)], 2], [[notch(30, 800, 4), rod(90)], 2], [[rod(30), notch(90, 800, 4)], 2], [[notch(30, 800, 0.5)], 0.1]]) {
      const label = `${name}, ${optics.map(o => o.params.ftype || o.type).join(' + ')} ${optics.find(o => o.type === 'filter').params.band} nm`;
      const made = signalOf([laser(), ...optics], make({}));
      close(made.state.pumpNm, 800, 0.01, `${label}: pump`);
      close(made.state.waves.signal.bw, alone.state.waves.signal.bw, tol, `${label}: signal width`);
      close(made.signal / made.pump.signal, CONVERTED[name], 1e-6, `${label}: converted share`);
      assert.equal(made.reading.pulse.trains.length, name === 'crystal' ? 2 : 1, `${label}: one train per output`);
      assert.equal(made.beams.filter(b => Math.abs(b.wl - 1200) < 1).length, 1, `${label}: one signal beam at the probe`);
      const timedToo = signalOf([laser(), ...optics], make({ ...timed, outputPhase: 'unknown' }));
      agree(timedToo, timedToo.pumpFs, 1e-6, `${label}: duration`);
    }
  });
  // A 28 nm hole between two wings of 10 nm each: the crystal accepts one.
  const { state, reading, pump } = signalOf([laser(), notch(30, 800, 28)], PACKAGES.crystal({ pumpWl: 783, pumpAcceptanceNm: 2 }));
  close(state.pumpNm, 783, 1, 'the wing in the window');
  assert.ok(reading.signal > 0.7 * pump.signal && reading.signal < 0.8 * pump.signal, 'a quarter of the pump converts: half of one wing');
});

test('colours a grating has spread apart still make one output, which has no duration to be set from', () => {
  const grating = () => place('grating', 30, { lines: 600, transmissive: true, orders: '1' });
  const angle = Math.asin(800e-6 * 600), at = (el, distance) => {
    el.x = 30 + distance * Math.cos(angle); el.y = distance * Math.sin(angle); el.rot = angle * 180 / Math.PI;
    return el;
  };
  everyPackage((name, make) => {
    for (const outputPhase of ['transformLimited', 'positiveChirp', 'unknown']) {
      const opo = at(make({ ...timed, outputPhase, aperture: 20 }), 60), detector = at(place('detector', 0, { aperture: 40 }), 260);
      traceScene([laser(), grating(), opo, detector]);
      const reading = detectorReading(detector.id), state = opoReading(opo.id);
      const train = reading.pulse.trains.find(t => Math.abs(t.centerWavelengthNm - 1200) < 5);
      close(reading.signal, 0.5, 1e-6, `${name}, ${outputPhase}: all of it converts`);
      close(state.pumpNm, 800, 1e-9, `${name}, ${outputPhase}`);
      const expected = outputPhase === 'transformLimited' ? 49.0339 : null;
      if (expected) { close(state.pulses.signal.outputDurationFs, expected, 1e-3, name); close(train.stretchedPulseWidthFs, expected, 1e-3, name); }
      else { assert.equal(state.pulses.signal.outputDurationFs, null, name); assert.equal(train.stretchedPulseWidthFs, null, name); }
    }
  });
  // One ray of the fan caught: the pump is that slice, 12 nm of it.
  const slit = at(PACKAGES.crystal({ aperture: 1.5 }), 300);
  traceScene([laser(), grating(), slit]);
  close(opoReading(slit.id).waves.signal.bw, 26.98, 0.05, 'a caught slice is as wide as the slice');
});

test('a second OPO is pumped by the whole signal of the first, through glass', () => {
  const first = PACKAGES.crystal({}), second = place('crystal', 320, { convert: 'opo', pumpWl: 1200, pumpAcceptanceNm: 5, signalWl: 2000, opoDepletion: 0.5, transmitPump: false, aperture: 20 });
  const run = between => {
    const detector = place('detector', 420, { aperture: 20 });
    traceScene([laser(), rod(60), first, ...between, second, detector]);
    return { state: opoReading(second.id), signal: detectorReading(detector.id).signal };
  };
  const direct = run([]), behind = run([rod(260, 20, 'nsf11')]);
  close(behind.state.pumpNm, 1200, 0.5);
  close(behind.state.waves.signal.bw, direct.state.waves.signal.bw, 0.5, 'signal width');
  assert.ok(behind.signal < direct.signal && behind.signal > 0.8 * direct.signal, 'less only by the reflections of the glass');
});

test('a metalens passes a pulse on as one pump', () => {
  everyPackage((name, make) => {
    const made = signalOf([laser(), place('metalens', 100, { f: 300, designWavelength: 800, bandMin: 700, bandMax: 900 })], make({}));
    close(made.state.waves.signal.bw, 42.34, 0.01, name);
    close(made.signal / made.pump.signal, CONVERTED[name], 1e-9, `${name}: converted share`);
  });
});

// Everything a wide detector collects behind the OPO, and the pump one in its
// place collects.
function converted(optics, opo, beams = []) {
  const pumpDetector = place('detector', 195, { aperture: 60 });
  traceScene([...optics, pumpDetector], beams);
  const pump = detectorReading(pumpDetector.id);
  const detector = place('detector', 420, { aperture: 200 });
  traceScene([...optics, opo, detector], beams);
  return { pump, out: detectorReading(detector.id), state: opoReading(opo.id), probe: probeAt(360, 0) };
}
const notch = (x, center, band) => place('filter', x, { ftype: 'notch', center, band });

test('an output has the power of the pump its gates let through, whatever they do to each colour', () => {
  // Flint spreads the colours in time; the edge of the AOM's gate then falls
  // between them, or shuts some out.
  const aom = x => place('aom', x, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 0.5, eff: 1, deflect: 0 });
  everyPackage((name, make) => {
    for (const [x, open] of [[111.65, 0.20816], [111.68, 0.71344], [120, 0.9216]]) {
      const made = converted([laser(), rod(60, 50, 'nsf11'), aom(x)], make({ opoDepletion: 0.95, pumpAcceptanceNm: 50, outputIdler: true }));
      close(made.pump.signal, open, 1e-5, `${name}, AOM at ${x}: pump`);
      close(made.out.signal, 0.95 * open, 1e-5, `${name}, AOM at ${x}: outputs`);
    }
  });
  // Half of a wide beam (and its middle ray) carries 806 nm through an open gate, the other half
  // 794 nm into a shut one: the pump is the lit half, at its own centre.
  const half = (y, center, phaseNs) => [place('filter', 60, { ftype: 'bandpass', center, band: 4, length: y > 0 ? 10.2 : 9.8 }, y),
    place('aom', 100, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs, eff: 1, deflect: 0, aperture: y > 0 ? 10.2 : 9.8 }, y)];
  const { state, pump, out } = converted([laser({ beamMode: 'beam', beamWidth: 8 }), ...half(5, 806, 0), ...half(-5, 794, 6.25)],
    PACKAGES.crystal({ pumpWl: 806, pumpAcceptanceNm: 1 }));
  const other = converted([laser({ beamMode: 'beam', beamWidth: 8 }), ...half(5, 806, 6.25), ...half(-5, 794, 0)], PACKAGES.crystal({ pumpWl: 794, pumpAcceptanceNm: 1 }));
  for (const [label, got, center] of [['806 nm lit', { state, pump, out }, 806], ['794 nm lit', other, 794]]) {
    close(got.state?.pumpNm, center, 0.5, label);
    close(got.out.signal, 0.5 * got.pump.signal, 1e-6, `${label}: half of the lit pump`);
  }
});

test('a pump that returns is a pump of its own, also when its first pass did not convert', () => {
  const opo = PACKAGES.crystal({ pumpAcceptanceNm: 1, pumpWl: 805 }), mirror = place('mirror', 300);
  traceScene([laser(), opo, bandpass(250, 806, 8), mirror]);
  const state = opoReading(opo.id);
  assert.equal(state?.state, 'converting');
  close(state.pumpNm, 805.506, 1e-3, 'the filtered return, not the 800 nm that passed first');
});

test('a hole in the spectrum stays a hole through a metalens and a fiber', () => {
  const metalens = () => place('metalens', 100, { f: 300, designWavelength: 800, bandMin: 700, bandMax: 900 });
  const fiber = { id: 'relay', kind: 'fiber', pts: [{ x: 120, y: 0 }, { x: 160, y: 0 }], propagate: true, inputNA: 0.3, lossDbPerM: 0,
    out0: { mode: 'diverge', na: 0.005 }, out1: { mode: 'diverge', na: 0.005 } };
  const cut = [laser(), notch(30, 800, 28)];
  for (const [label, optics, beams] of [['metalens', [...cut, metalens()], []], ['fiber', [...cut, rod(80)], [fiber]]]) {
    // Two wings and nothing between them.
    const between = converted(optics, PACKAGES.crystal({ pumpAcceptanceNm: 5 }), beams);
    assert.equal(between.state, null, `${label}: nothing at 800 nm`);
    close(between.out.signal, between.pump.signal, 1e-9, `${label}: all of it passes`);
    const wing = converted(optics, PACKAGES.crystal({ pumpWl: 783, pumpAcceptanceNm: 5 }), beams);
    const direct = converted(label === 'fiber' ? optics : cut, PACKAGES.crystal({ pumpWl: 783, pumpAcceptanceNm: 5 }));
    close(wing.state.pumpNm, direct.state.pumpNm, 1e-6, `${label}: the wing`);
    close(wing.state.waves.signal.bw, direct.state.waves.signal.bw, 1e-6, `${label}: its width`);
  }
  // 4 nm out of one sample, before the fiber: 9 nm at 1200 nm.
  const narrow = converted([laser(), rod(30), bandpass(90, 800, 4)], PACKAGES.crystal({ pumpAcceptanceNm: 5 }), [fiber]);
  close(narrow.state.waves.signal.bw, 9, 0.05, 'a filtered slice keeps its width through a fiber');
});

test('light a specimen or a mixing crystal generates pumps an OPO as one pulse', () => {
  const sample = place('sample', 30, { specimenType: 'nonlinear', transmitExc: false, channels: [newSampleChannel('shg')] });
  const doubler = () => [place('crystal', 30, { convert: 'shg' }), bandpass(60, 532, 100)];
  const at532 = params => PACKAGES.crystal({ pumpWl: 532, signalWl: 800, pumpAcceptanceNm: 1, ...params });
  for (const [label, source] of [['specimen', [sample]], ['crystal', doubler()]]) {
    const optics = [laser({ wavelength: 1064 }), ...source, rod(90, 20)];
    const made = converted(optics, at532({}));
    close(made.out.signal / made.pump.signal, 0.5, 1e-9, `${label}: converted share`);
    close(made.state.waves.signal.bw, 26.62, 0.01, `${label}: signal width`);
    const set = converted(optics, at532(timed));
    close(set.state.pulses.signal.outputDurationFs, 131.337, 1e-3, `${label}: the pump's duration behind the glass`);
    close(set.probe.pulse.durationFs, 131.337, 1e-3, `${label}: at the probe`);
    assert.ok(!set.state.pumpUnsettled, label);
  }
  // The sum frequency of two pulses, from the same crystal.
  const mixed = converted([laser(), laser({ wavelength: 1064 }), place('crystal', 30, { convert: 'shg' }), bandpass(70, 456, 40), rod(100, 20)],
    PACKAGES.crystal({ pumpWl: 456.65, signalWl: 800, pumpAcceptanceNm: 1 }));
  close(mixed.out.signal / mixed.pump.signal, 0.5, 1e-9, 'sum frequency: converted share');
  assert.ok(mixed.state.waves.signal.bw > 20, 'sum frequency: signal width');
});

test('whether bands are one pump depends on their neighbours, not on the order they are met in', () => {
  // 700-800, 820-830 and 890-900 nm of a flat continuum, and the mirror image
  // about 800 nm: the narrow band joins the wide one, the far one does not.
  const count = holes => {
    const source = place('sclaser', -52, { beamMode: 'line', scMin: 700, scMax: 900 });
    const opo = PACKAGES.element({ outputPhase: 'transformLimited', outputIdler: false });
    const detector = place('detector', 420, { aperture: 12 });
    traceScene([source, ...holes.map(([lo, hi], i) => notch(20 + 40 * i, (lo + hi) / 2, hi - lo)), opo, detector]);
    return { trains: detectorReading(detector.id).pulse?.trains.length, pump: opoReading(opo.id).pumpNm };
  };
  const up = count([[800, 820], [830, 890]]), down = count([[780, 800], [710, 770]]);
  assert.ok(up.pump > 750 && up.pump < 770, `the wide band and its neighbour, ${up.pump}`);
  close(up.pump + down.pump, 1600, 0.01, 'mirrored');
  assert.equal(up.trains, down.trains);
});

test('the acceptance edge belongs to the window', () => {
  // A symmetric notch leaves a centre of 800 nm summed from pieces.
  for (const pumpWl of [799, 801]) assert.equal(signalOf([laser(), notch(30, 800, 4)], PACKAGES.crystal({ pumpWl, pumpAcceptanceNm: 1 })).state?.state, 'converting', `${pumpWl} ± 1 nm`);
  assert.equal(signalOf([laser(), notch(30, 800, 4)], PACKAGES.crystal({ pumpWl: 798.99, pumpAcceptanceNm: 1 })).state, null, 'just outside');
});

test('a long chain of OPOs is planned to its end, and says so where it is not', () => {
  const stages = 8, optics = [laser({ pulseWidthFs: 300 })], opos = [];
  for (let i = 0; i < stages; i++) {
    opos.push(place('opo', 80 + 150 * i, { signalWl: 900 + 100 * i, opoDepletion: 0.5, outputIdler: false }));
    optics.push(rod(150 * i), opos[i]);
  }
  traceScene(optics);
  const last = opoReading(opos[stages - 1].id), text = () => registry.opo.params.find(p => p.key === 'opoState').readout(opos[stages - 1].params, opos[stages - 1]);
  close(last.pumpNm, 1500, 1e-6, 'the eighth pump');
  close(last.waves.signal.widthCm, 49.03, 0.01, 'its width');
  assert.doesNotMatch(text(), /still changing/);
  traceScene(optics, [], { opoPlanningPasses: 3 });
  assert.match(text(), /still changing when planning stopped/);
});

test('an output of zero linewidth takes the duration the pump has at the crystal', () => {
  everyPackage((name, make) => {
    const line = { linewidthMode: 'both', signalLinewidthCm: 0, idlerLinewidthCm: 0, outputPhase: 'transformLimited', pumpAcceptanceNm: 50 };
    agree(signalOf([laser(), rod(60, 50, 'nsf11')], make(line)), 522.256, 1e-3, name);
    noDuration(signalOf([laser(), place('etalon', 60, {})], make(line)), `${name}, after an etalon`);
  });
});

test('an output is timed on its own pulse after an argon capillary', () => {
  // The capillary computes the pump's field, which the output does not carry.
  const capillary = { id: 'gas', kind: 'fiber', pts: [{ x: 20, y: 0 }, { x: 140, y: 0 }], propagate: true, inputNA: 0.22, fiberModel: 'argon', lengthM: 1,
    coreDiameterUm: 250, gasPressureBar: 1, kerrEnabled: false, lossDbPerM: 0.1, out0: { mode: 'diverge', na: 0.005 }, out1: { mode: 'diverge', na: 0.005 } };
  everyPackage((name, make) => {
    for (const mode of [{ outputPhase: 'transformLimited' }, timed]) {
      const opo = make({ ...mode, pumpAcceptanceNm: 5 }), detector = place('detector', 420, { aperture: 40 });
      traceScene([laser({ avgPowerW: 0.001 }), opo, detector], [capillary]);
      const panel = opoReading(opo.id).pulses.signal.outputDurationFs;
      const train = detectorReading(detector.id).pulse.trains.find(t => Math.abs(t.centerWavelengthNm - 1200) < 5);
      assert.ok(panel > 45 && panel < 60, `${name}: ${panel}`);
      close(train.stretchedPulseWidthFs, panel, 1e-6, `${name}, ${mode.outputPhase}`);
      close(probeAt(360, 0).pulse.durationFs, panel, 1e-6, `${name}, ${mode.outputPhase}, probe`);
    }
  });
});

test('gates in front of an OPO pass the same share whatever duration its outputs have', () => {
  // 1 cm⁻¹ outputs last 15 ps, long enough for a gate to clip them; the pump
  // it let through did not. At 111.5 mm the gate shuts the whole pump out.
  const aom = (x, params = {}) => place('aom', x, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 0.5, eff: 1, deflect: 0, ...params });
  const narrow = { linewidthMode: 'both', signalLinewidthCm: 1, idlerLinewidthCm: 1, opoDepletion: 0.95, pumpAcceptanceNm: 50, outputIdler: true };
  everyPackage((name, make) => {
    for (const [x, open] of [[111.5, 0], [111.65, 0.20816], [111.68, 0.71344], [120, 0.9216]]) {
      const { pump, out, state } = converted([laser(), rod(60, 50, 'nsf11'), aom(x)], make(narrow));
      close(pump?.signal ?? 0, open, 1e-5, `${name}, AOM at ${x}: pump`);
      close(out?.signal ?? 0, 0.95 * open, 1e-5, `${name}, AOM at ${x}: outputs`);
      if (!open) assert.equal(state, null, `${name}: a pump that is shut out converts nothing`);
      else close(state.pulses.signal.outputDurationFs, 14710, 5, `${name}: a long output`);
    }
    // A gate behind the OPO does clip the long output.
    const behind = place('aom', 300, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, eff: 1, deflect: 0 });
    const shares = [0, 3, 6, 9].map(phaseNs => { behind.params.phaseNs = phaseNs; return converted([laser(), behind], make({ ...narrow, outputIdler: false })).out?.signal ?? 0; });
    assert.ok(Math.max(...shares) > 0.3 && Math.min(...shares) < 1e-9, `${name}: gates behind it act as before, ${shares}`);
  });
});

test('a filter edge exactly on a sample leaves the side of its slice that passes', () => {
  const metalens = place('metalens', 60, { f: 500, designWavelength: 800, bandMin: 500, bandMax: 1100 });
  const fiber = { id: 'relay', kind: 'fiber', pts: [{ x: 90, y: 0 }, { x: 110, y: 0 }], propagate: true, inputNA: 0.3, lossDbPerM: 0,
    out0: { mode: 'diverge', na: 0.005 }, out1: { mode: 'diverge', na: 0.005 } };
  const edge = (ftype, cutoff) => place('filter', 140, { ftype, cutoff });
  for (const [label, optics, beams] of [['metalens', [metalens], []], ['fiber', [rod(60)], [fiber]]]) {
    for (const [ftype, inside, center] of [['longpass', 799.999, 805], ['shortpass', 800.001, 795]]) {
      const run = cutoff => converted([laser(), ...optics, edge(ftype, cutoff)], PACKAGES.crystal({ pumpWl: center, pumpAcceptanceNm: 1 }), beams);
      const near = run(inside), exact = run(800);
      close(exact.pump.signal, near.pump.signal, 1e-9, `${label}, ${ftype}: the same light passes`);
      close(exact.out.signal, 0.5 * exact.pump.signal, 1e-9, `${label}, ${ftype}: and converts`);
      close(exact.state.pumpNm, near.state.pumpNm, 0.01, `${label}, ${ftype}: pump`);
      close(exact.state.waves.signal.bw, near.state.waves.signal.bw, 0.01, `${label}, ${ftype}: width`);
      assert.equal(exact.out.pulse.trains.length, near.out.pulse.trains.length, `${label}, ${ftype}: trains`);
    }
  }
});

test('a crystal mixing light that was generated for it takes from both beams what it gives', () => {
  const sample = () => place('sample', 30, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] });
  const cw = place('cwlaser', 250, { wavelength: 1030, beamMode: 'line' }, 150, -45);
  const mixer = () => place('crystal', 400, { convert: 'shg', efficiency: 0.2, mixEfficiency: 0.4, transmitPump: true, aperture: 20 });
  const total = elements => { const detector = place('detector', 600, { aperture: 900 }); traceScene([...elements, detector]); return detectorReading(detector.id); };
  const opo = () => place('opo', 200, { signalWl: 800, opoDepletion: 0.5, outputIdler: false, signalBeamMm: 0 });
  const sumLine = 1 / (1 / 800 + 1 / 1030);
  for (const [label, optics, line] of [['an OPO pumped by a specimen', [laser({ wavelength: 1064 }), sample(), rod(90, 20), opo()], sumLine], ['a specimen', [laser({ wavelength: 1064 }), sample()], 1 / (1 / 532 + 1 / 1030)]]) {
    const before = total([...optics, cw]), after = total([...optics, cw, mixer()]);
    close(after.signal, before.signal, 1e-9, `${label}: total power`);
    const detector = place('detector', 600, { aperture: 900 }), only = place('filter', 500, { ftype: 'bandpass', center: line, band: 6, length: 300 });
    traceScene([...optics, cw, mixer(), only, detector]);
    assert.ok(detectorReading(detector.id)?.signal > 0.05, `${label}: the sum frequency is there`);
  }
});

test('two OPOs in a row keep the gates of each generation apart, also when pulses last equally long', () => {
  const aom = (x, phaseNs) => place('aom', x, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs, eff: 1, deflect: 0 });
  const chain = (durationFactor, outputs = 5) => {
    const common = { transmitPump: false, pumpAcceptanceNm: 50, linewidthMode: 'both', signalLinewidthCm: outputs, idlerLinewidthCm: outputs, outputPhase: 'unknown', aperture: 20, convert: 'opo' };
    const upstream = [laser({ pulseWidthFs: 100000 }), aom(90, 0.3), place('crystal', 200, { ...common, pumpWl: 800, signalWl: 1600, opoDepletion: 0.5, durationFactor }), aom(300, 1)];
    const signal = (elements, x) => { const detector = place('detector', x, { aperture: 60 }); traceScene([...elements, detector]); return detectorReading(detector.id)?.signal; };
    return [signal(upstream, 390), signal([...upstream, place('crystal', 400, { ...common, pumpWl: 1600, signalWl: 3200, opoDepletion: 0.95 })], 600)];
  };
  for (const factor of [1, 1.05]) {
    const [pump, out] = chain(factor);
    close(pump, 0.125, 1e-6, `×${factor}: pump of the second`);
    close(out, 0.95 * pump, 1e-6, `×${factor}: output of the second`);
  }
});

const cwLine = (wavelength, x, y = 0, rot = 0, mm = 0) => place('cwlaser', x, { wavelength, ...(mm ? { beamMode: 'beam', beamWidth: mm } : { beamMode: 'line' }) }, y, rot);
const mixer = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0.2, mixEfficiency: 0.4, transmitPump: true, aperture: 20, ...params });
const totalAt = (elements, x, aperture, y = 0) => { const detector = place('detector', x, { aperture }, y); traceScene([...elements, detector]); return detectorReading(detector.id)?.signal ?? 0; };

test('light a mixing crystal made does not mix there again when a mirror returns it', () => {
  const bench = [cwLine(800, 0), cwLine(1030, 250, 150, -45), mixer(400)];
  const arm = elements => totalAt(elements, 520, 80, -120);
  const alone = arm(bench);
  close(alone, 0.68, 1e-9, 'the 1030 nm arm on its own');
  const back = nm => [place('filter', 460, { ftype: 'bandpass', center: nm, band: 10, length: 20 }), place('mirror', 500, { length: 20 })];
  for (const [label, nm] of [['sum frequency', 450.27], ['second harmonic', 400]]) {
    close(arm([...bench, ...back(nm)]), alone, 1e-9, `${label} returned`);
    // Another crystal, off to the side, makes the scene plan generated light too.
    close(arm([...bench, ...back(nm), place('crystal', 400, { convert: 'shg', aperture: 5 }, 900)]), alone, 1e-9, `${label} returned, with another crystal on the bench`);
  }
});

test('mixing keeps the total power whatever widths the two beams are drawn with', () => {
  const doubler = (x, y, rot) => place('sample', x, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, y, rot);
  for (const a of [0, 4]) for (const b of [0, 4]) {
    const plain = [cwLine(800, 0, 0, 0, a), cwLine(1030, 250, 150, -45, b)];
    close(totalAt([...plain, mixer(400)], 600, 900), 2, 1e-9, `beams of ${a} and ${b} mm`);
    // Clipped by a small crystal, the rest passes beside it.
    close(totalAt([...plain, mixer(400, { aperture: 3 })], 600, 900), 2, 1e-9, `beams of ${a} and ${b} mm, small crystal`);
    const generated = [cwLine(1064, 0, 0, 0, a), doubler(100, 0, 90), cwLine(1400, 250, 150, -45, b), doubler(320, 80, 45)];
    close(totalAt(generated, 600, 900), 1, 1e-9, `generated from ${a} and ${b} mm`);
    close(totalAt([...generated, mixer(400)], 600, 900), 1, 1e-9, `generated from ${a} and ${b} mm, mixed`);
  }
  // Two mixing crystals in a row: the second mixes what the first made.
  const pair = [cwLine(800, 0), cwLine(1030, 250, 150, -45)];
  close(totalAt([...pair, mixer(400), mixer(430, { aperture: 80 })], 600, 900), 2, 1e-9, 'two crystals');
});

test('behind a beam displacer the pump is one pulse, timed as a detector there times it', () => {
  const displacer = place('beamdisplacer', 70, { material: 'calcite', lengthMm: 20 });
  everyPackage((name, make) => {
    const alone = {};
    for (const pol of [0, 90, 45]) {
      const { pump, out, state } = converted([laser({ pulseWidthFs: 100, pol }), rod(25, 20, 'nsf11'), displacer], make({ outputPhase: 'unknown', pumpAcceptanceNm: 50, outputIdler: true }));
      close(out.signal, 0.5 * pump.signal, 1e-6, `${name}, ${pol}°: power`);
      close(state.pumpNm, 800, 0.1, `${name}, ${pol}°: pump`);
      const there = pump.pulse.trains[0].stretchedPulseWidthFs ?? null, panel = state.pulses.signal.outputDurationFs ?? null;
      // At 45° both beams arrive, 6 ps apart: a detector has no one duration
      // for them, and they are two pumps, each stretched as it is on its own.
      if (pol !== 45) { close(panel, there, 1e-6 * there, `${name}, ${pol}°: duration`); alone[pol] = panel; continue; }
      assert.equal(there, null, `${name}: two beams`);
      assert.ok(Object.values(alone).some(fs => Math.abs(fs - panel) < 1e-6 * fs), `${name}: ${panel} is that of one beam`);
      const made = [...new Set(out.pulse.trains.map(train => train.stretchedPulseWidthFs.toFixed(3)))].sort();
      assert.deepEqual(made, Object.values(alone).map(fs => fs.toFixed(3)).sort(), `${name}: each beam's`);
    }
  });
});

test('a beam mixed with a gated pulse gives only what the pulses let through take', () => {
  const steady = cwLine(1030, 250, 150, -45);
  const doubled = place('sample', 30, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] });
  const gate = params => place('aom', 120, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 1, eff: 1, deflect: 0, ...params });
  for (const [label, params, open] of [['closed', {}, 0], ['every second pulse', { modFreqMHz: 40 }, 0.5], ['open', { phaseNs: 8 }, 1]]) {
    for (const [source, optics, power] of [['specimen', [laser({ wavelength: 1064 }), doubled], 0.5], ['laser', [laser()], 1]]) {
      const bench = [...optics, gate(params), steady];
      close(totalAt(bench, 600, 900), 1 + open * power, 1e-9, `${source}, gate ${label}: before`);
      close(totalAt([...bench, mixer(400)], 600, 900), 1 + open * power, 1e-9, `${source}, gate ${label}: after`);
    }
  }
});

test('two pulse trains one crystal makes at once are two pumps, whatever order their lasers come in', () => {
  // Same branch, wavelengths and arrival; the pulse shape alone tells them apart.
  const lasers = [[-150, 45, 'gauss'], [150, -45, 'sech2']].map(([y, rot, pulseShape]) => place('pulsedlaser', 250, { wavelength: 1030, pulseWidthFs: 50, beamMode: 'line', pulseShape }, y, rot));
  const optics = [cwLine(800, 0), mixer(400), place('metalens', 500, { designWavelength: 450, f: 300 }), bandpass(550, 450, 6)];
  everyPackage((name, make) => {
    for (const opoDepletion of [0.5, 0.95]) {
      for (const [order, sources] of [['first alone', [lasers[0]]], ['second alone', [lasers[1]]], ['in order', lasers], ['reversed', [...lasers].reverse()]]) {
        const opo = make({ pumpWl: 450, pumpAcceptanceNm: 10, signalWl: 700, opoDepletion, outputIdler: true });
        opo.x = 650;
        const bench = [...optics, ...sources];
        const pump = totalAt(bench, 650, 40), out = totalAt([...bench, opo], 800, 200);
        assert.ok(pump > 0.1, `${name}: light arrives`);
        close(out, opoDepletion * pump, 1e-9, `${name}, ${opoDepletion}, ${order}`);
      }
    }
  });
});

test('light made from two beams is told apart by both of them', () => {
  const pulsed = (wavelength, x, y = 0, rot = 0, params = {}) => place('pulsedlaser', x, { wavelength, pulseWidthFs: 50, repRateMHz: 80, beamMode: 'line', pulseShape: 'gauss', ...params }, y, rot);
  // All three arrive together, so each mixed pulse is timed by the 800 nm one,
  // which both have in common.
  const driver = pulsed(800, 400 - 150 * Math.SQRT2);
  const pair = (below, above) => [pulsed(below, 250, -150, 45), pulsed(above, 250, 150, -45)];
  const relay = { id: 'relay', kind: 'fiber', pts: [{ x: 560, y: 0 }, { x: 585, y: 0 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const read = (elements, x, aperture, beams) => {
    const end = place('detector', x, { aperture });
    traceScene([...elements, end], beams);
    return detectorReading(end.id)?.signal || 0;
  };
  // One arm is gated: only every fourth pulse of it is there to be mixed.
  const gate = place('aom', 325, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.25, phaseNs: 0, eff: 1, deflect: 0 }, -75, 45);
  const lasers = pair(1030, 1030);
  // Or one laser on both arms, mirror images of each other, and a steady driver.
  const split = [pulsed(1030, -50, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), place('mirror', 250, {}, 150, 90), place('mirror', 250, {}, -150, 90), cwLine(800, 250), gate, mixer(400), place('metalens', 500, { designWavelength: 450, f: 300 }), bandpass(540, 450, 28)];
  everyPackage((name, make) => {
    const opo = make({ pumpWl: 450, pumpAcceptanceNm: 20, signalWl: 700, opoDepletion: 0.5, outputIdler: true });
    opo.x = 650;
    close(read(split, 650, 60), 0.42, 1e-6, `${name}, one laser: pump`);
    close(read([...split, opo], 800, 200), 0.21, 1e-6, `${name}, one laser: converted`);
    close(read(split, 650, 60, [relay]), 0.42, 1e-6, `${name}, one laser, fiber: pump`);
    close(read([...split, opo], 800, 200, [relay]), 0.21, 1e-6, `${name}, one laser, fiber: converted`);
    for (const [route, glass, beams] of [['metalens', place('metalens', 500, { designWavelength: 450, f: 300 }), []], ['glass', rod(500, 20), []], ['fiber', rod(500, 20), [relay]]]) {
      const optics = [driver, gate, mixer(400), glass, bandpass(540, 450, 28)];
      for (const opoDepletion of [0.5, 0.95]) {
        for (const [order, sources] of [['in order', lasers], ['reversed', [...lasers].reverse()]]) {
          const opo = make({ pumpWl: 450, pumpAcceptanceNm: 20, signalWl: 700, opoDepletion, outputIdler: true });
          opo.x = 650;
          const pump = read([...sources, ...optics], 650, 60, beams);
          assert.ok(pump > 0.4, `${name}, ${route}: light arrives`);
          close(read([...sources, ...optics, opo], 800, 200, beams), opoDepletion * pump, 1e-9, `${name}, ${route}, ${opoDepletion}, ${order}`);
        }
      }
    }
  });
  // Two lines, 448.35 and 452.17 nm, with the acceptance between them: neither
  // is a pump, alone or beside the other. A wider acceptance takes both.
  const converts = (sources, pumpWl, pumpAcceptanceNm, before) => {
    const opo = PACKAGES.crystal({ pumpWl, pumpAcceptanceNm, signalWl: 1.5 * pumpWl, opoDepletion: 0.5, outputIdler: true });
    opo.x = 650;
    traceScene([...sources, ...before, opo]);
    return opoReading(opo.id)?.state === 'converting';
  };
  const [low, high] = pair(1020, 1040);
  for (const before of [[driver, mixer(400)], [driver, mixer(400), rod(500, 20)]]) {
    for (const [label, sources] of [['1020', [low]], ['1040', [high]], ['both', [low, high]], ['reversed', [high, low]]]) {
      assert.equal(converts(sources, 450, 1, before), false, `${label}: refused`);
      assert.equal(converts(sources, 450, 5, before), true, `${label}: accepted`);
    }
  }
  // The same with two seeds that one OPA pump amplifies at once, in one stage
  // and in two.
  const watts = avgPowerW => ({ avgPowerW, pulseWidthFs: 200 });
  const amplifier = [pulsed(515, 0, -18, 0, watts(1)), place('bs', 150, { ratio: 0.5 }, 18, 90),
    ...[300, 480].map(x => place('opa', x, { signalWl: 780, gainBandwidthNm: 60, smallSignalGainDb: 30, maxDepletion: 0.3, outputIdler: false }))];
  const seeds = [pulsed(770, 0, 18, 0, watts(1e-4)), pulsed(790, 150, -132, 90, watts(1e-4))];
  for (const [label, sources] of [['770', [seeds[0]]], ['790', [seeds[1]]], ['both', seeds], ['reversed', [...seeds].reverse()]]) {
    for (const stages of [1, 2]) {
      for (const [pumpAcceptanceNm, state] of [[2, undefined], [40, 'converting']]) {
        const opo = PACKAGES.crystal({ pumpWl: 780, pumpAcceptanceNm, signalWl: 1200, aperture: 12 });
        Object.assign(opo, { x: 650, y: 18 });
        traceScene([...sources, ...amplifier.slice(0, 2 + stages), opo]);
        assert.equal(opoReading(opo.id)?.state, state, `seed ${label}, ${stages} stages, acceptance ${pumpAcceptanceNm} nm`);
      }
    }
  }
  // Two sum frequencies of one specimen or crystal, from a 50 fs and a 400 fs
  // partner: an output set by the pump's duration has one for each of them, on
  // the detector and on a probe, whatever order the lasers come in.
  const specimen = place('sample', 400, { specimenType: 'nonlinear', transmitExc: false, aperture: 60, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90);
  const partners = [pulsed(1030, 250, -150, 45), pulsed(1030, 250, 150, -45, { pulseWidthFs: 400 })];
  for (const [source, maker] of [['specimen', specimen], ['crystal', mixer(400)]]) {
    for (const beams of [[], [relay]]) {
      for (const [label, sources, expected] of [['50 fs', [partners[0]], [35.36]], ['400 fs', [partners[1]], [49.61]], ['both', partners, [35.36, 49.61]], ['reversed', [...partners].reverse(), [35.36, 49.61]]]) {
        const opo = PACKAGES.crystal({ pumpWl: 450.27, pumpAcceptanceNm: 5, signalWl: 700, ...timed, signalLinewidthCm: 600, outputIdler: false });
        opo.x = 650;
        const end = place('detector', 800, { aperture: 100 });
        traceScene([...sources, driver, maker, bandpass(540, 450, 40), opo, bandpass(720, 700, 200), end], beams);
        const what = `${source}, ${label}${beams.length ? ', fiber' : ''}`;
        const sorted = list => list.sort((a, b) => a - b);
        const trains = sorted(detectorReading(end.id).pulse.trains.map(t => t.stretchedPulseWidthFs));
        const probed = probeBeamsAt(780, 0, 20), powers = probed.map(beam => beam.power);
        const read = sorted(probed.map(beam => beam.pulse.durationFs));
        for (const [reader, list] of [['detector', trains], ['probe', read]]) {
          assert.equal(list.length, expected.length, `${what}: ${reader}`);
          list.forEach((fs, k) => close(fs, expected[k], 0.01, `${what}: ${reader}`));
        }
        close(Math.max(...powers), Math.min(...powers), 1e-9, `${what}: each with its own power`);
        assert.ok(expected.some(fs => Math.abs(opoReading(opo.id).pulses.signal.outputDurationFs - fs) < 0.01), `${what}: panel`);
      }
    }
  }
});

test('a fiber relaunches each colour and each pump as it came', () => {
  const pulsed = (wavelength, x, y = 0, rot = 0, params = {}) => place('pulsedlaser', x, { wavelength, pulseWidthFs: 50, repRateMHz: 80, beamMode: 'line', pulseShape: 'gauss', ...params }, y, rot);
  const relay = params => ({ id: 'relay', kind: 'fiber', pts: [{ x: 560, y: 0 }, { x: 585, y: 0 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 }, ...params });
  // Sum frequencies at 450.846 and 451.226 nm: the window of 450 ± 1 nm takes
  // the first alone.
  const lasers = [pulsed(1033, 250, -150, 45), pulsed(1035, 250, 150, -45)], driver = pulsed(800, 400 - 150 * Math.SQRT2);
  const specimen = place('sample', 400, { specimenType: 'nonlinear', transmitExc: false, aperture: 60, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90);
  const converted = (sources, optics, beams) => {
    const opo = PACKAGES.crystal({ pumpWl: 450, pumpAcceptanceNm: 1, signalWl: 700, opoDepletion: 0.5, outputIdler: true });
    opo.x = 650;
    const end = place('detector', 800, { aperture: 200 });
    traceScene([...sources, driver, ...optics, bandpass(540, 450, 40), opo, place('filter', 720, { ftype: 'longpass', cutoff: 600, length: 60 }), end], beams);
    return detectorReading(end.id)?.signal || 0;
  };
  for (const [name, optics, share] of [['specimen', [specimen], 0.25], ['metalens', [mixer(400), place('metalens', 500, { designWavelength: 450, f: 300 })], 0.224], ['glass', [mixer(400), rod(500, 20)], 0.294912]]) {
    for (const [order, sources] of [['in order', lasers], ['reversed', [...lasers].reverse()]]) {
      close(converted(sources, optics, []), share, 1e-6, `${name}, ${order}, no fiber`);
      close(converted(sources, optics, [relay()]), share, 1e-6, `${name}, ${order}, fiber`);
    }
    const gas = [relay({ fiberModel: 'argon', lengthM: 1 })];
    close(converted(lasers, optics, gas), converted([...lasers].reverse(), optics, gas), 1e-9, `${name}, capillary, either order`);
  }
  // A narrow pulse behind glass: its samples are less than a nanometre apart.
  for (const pulseWidthFs of [50, 1000, 3000]) {
    for (const beams of [[], [relay()]]) {
      const opo = PACKAGES.crystal({ pumpWl: 800, pumpAcceptanceNm: 0.3 }), end = place('detector', 650, { aperture: 60 });
      opo.x = 650;
      const bench = [pulsed(800, 0, 0, 0, { pulseWidthFs }), rod(300, 20, 'nsf11')];
      traceScene([...bench, end], beams);
      const { spectrum } = detectorReading(end.id);
      const power = spectrum.reduce((sum, line) => sum + line.power, 0);
      close(spectrum.reduce((sum, line) => sum + line.power * line.wavelength, 0) / power, 800, 0.01, `${pulseWidthFs} fs${beams.length ? ', fiber' : ''}: centre`);
      traceScene([...bench, opo], beams);
      assert.equal(opoReading(opo.id).state, 'converting');
    }
  }
});

test('a pulse keeps its route through a fiber: each arm has a plan, and a return its own arrival', () => {
  const c = Math.SQRT1_2, fiber = (id, pts, width = 10) => ({ id, kind: 'fiber', pts: pts.map(([x, y]) => ({ x, y })), propagate: true, inputNA: 0.4, lossDbPerM: 0, width, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const read = (elements, x, aperture, beams) => {
    const end = place('detector', x, { aperture });
    traceScene([...elements, end], beams);
    return detectorReading(end.id)?.signal ?? 0;
  };
  // One laser on two arms, one of them gated, each arm through its own fiber:
  // into the OPO behind glass, or into a crystal that mixes both with 800 nm.
  const arms = (wavelength, x) => [place('pulsedlaser', x - 300, { wavelength, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), place('bs', x - 150, { ratio: 0.5 }, 0, 45), ...[150, -150].map(y => place('mirror', x, {}, y, 90))];
  const gate = (x, side) => place('aom', x, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.25, phaseNs: 0, eff: 1, deflect: 0 }, 75 * side, -45 * side);
  const fibers = (x, y) => [-1, 1].map(side => fiber(side < 0 ? 'below' : 'above', [[x - 140, 40 * side], [x - 120, 20 * side], [x - 40, y * side], [x, y * side]]));
  const glass = [-1, 1].map(side => place('glassrod', 300, { rodlen: 20, dia: 20, material: 'nsf11' }, 100 * side, -45 * side));
  const benches = [
    ['behind glass', side => [...arms(800, 250), ...glass, gate(325, side)], fibers(500, 1), 0.576, { pumpWl: 800, pumpAcceptanceNm: 60, signalWl: 1200 }],
    ['mixed', side => [...arms(1030, 50), gate(125, side), cwLine(800, 250), mixer(400, { aperture: 70 }), rod(480, 20), place('filter', 540, { ftype: 'bandpass', center: 450, band: 28, length: 60 })], fibers(300, 15), null, { pumpWl: 450, pumpAcceptanceNm: 20, signalWl: 700 }],
  ];
  everyPackage((name, make) => {
    for (const [label, optics, both, expected, params] of benches) {
      for (const side of [-1, 1]) {
        for (const beams of [both, [...both].reverse()]) {
          const opo = make({ ...params, opoDepletion: 0.5, aperture: 60, outputIdler: true });
          opo.x = 620;
          const pump = read(optics(side), 620, 60, beams), out = read([...optics(side), opo], 900, 400, beams);
          if (expected) close(pump, expected, 1e-6, `${name}, ${label}: pump`);
          assert.ok(pump > 0.4, `${name}, ${label}: light arrives`);
          close(out, pump / 2, 1e-9, `${name}, ${label}, gate ${side}, first fiber ${beams[0].id}`);
        }
      }
    }
  });
  // A pulse that a fiber brings back to its crystal 1.4 ns later meets nothing
  // there, and changes nothing about the pulses that met.
  const at = (d, off) => [400 + (d + off) * c, (off - d) * c];
  const pulsed = (wavelength, x, y, rot) => place('pulsedlaser', x, { wavelength, pulseWidthFs: 200, beamMode: 'line' }, y, rot);
  for (const beams of [[], [fiber('return', [at(120, 0), at(170, 0), at(170, 15), at(120, 15)], 8)]]) {
    const crystal = mixer(400, { aperture: 60 });
    close(read([pulsed(800, 0, 0, 0), pulsed(1030, 400 - 400 * c, 400 * c, -45), crystal], 650, 30, beams), 1.32, 1e-9, `${beams.length} fiber: 800 nm arm`);
    assert.equal(mixReading(crystal.id).state, 'mixing');
    assert.equal(specimenIncidentBeams(crystal.id).filter(beam => beam.wl === 1030).length, 1 + beams.length);
  }
});

test('a pair that a closed gate stops takes no share from the other pairs', () => {
  const doubled = place('sample', 30, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] });
  const steady = [cwLine(800, 250, 150, -45), cwLine(1030, 250, -150, 45)];
  const arm = extra => {
    const crystal = mixer(400, { mixEfficiency: 0.6 }), end = place('detector', 500, { aperture: 30 }, -100, -45);
    traceScene([...extra, ...steady, crystal, end]);
    return detectorReading(end.id).signal;
  };
  const gate = phaseNs => place('aom', 120, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs, eff: 1, deflect: 0 });
  // The 800 nm arm: its harmonic, what is left of it, and the 450 nm line, 0.48
  // from each beam.
  const alone = arm([]);
  close(alone, 0.2 + 0.32 + 0.96, 1e-9, 'no third beam');
  close(arm([laser({ wavelength: 1064 }), doubled, gate(1)]), alone, 1e-9, 'third beam stopped by a closed gate');
  // Open, it takes its share.
  // The panel speaks of the pair that mixes, and names a stopped one when it is
  // the only one.
  const read = (...extra) => { const crystal = mixer(400); traceScene([laser({ wavelength: 1064 }), doubled, gate(1), ...extra, crystal]); return mixReading(crystal.id); };
  const both = read(...steady), one = read(steady[0]);
  assert.equal(both.state, 'mixing');
  close(both.wl, 450.27, 0.01, 'pair on the panel');
  assert.equal(both.alsoPairs, undefined);
  assert.equal(one.state, 'blocked');
  assert.match(mixStateText(one), /Blocked: gates never let light of both beams through together, so 800 \+ 532/);
  const none = mixer(400, { mixEfficiency: 0 });
  traceScene([...steady, none]);
  assert.notEqual(mixReading(none.id).state, 'blocked', 'a zero mixing share is no gate');
  assert.ok(Math.abs(arm([laser({ wavelength: 1064 }), doubled, gate(8)]) - alone) > 0.05, 'third beam let through');
});

test('a residual returned to its mixing crystal brings the power it has left', () => {
  const c = Math.SQRT1_2;
  const bench = [cwLine(800, 0), cwLine(1030, 250, 150, -45), mixer(400),
    place('filter', 400 + 60 * c, { ftype: 'bandpass', center: 1030, band: 20, length: 20 }, -60 * c, -45), place('mirror', 400 + 100 * c, { length: 20 }, -100 * c, -45)];
  // 0.80 of the light is left after doubling and gives 0.32 of itself, so
  // 0.48 returns.
  const idle = place('crystal', 400, { convert: 'shg', aperture: 5 }, 900);
  close(totalAt(bench, 600, 60), 1.4736, 1e-9, '800 nm arm');
  close(totalAt([...bench, idle], 600, 60), 1.4736, 1e-9, 'an idle crystal changes nothing');
  // The same through a fiber, which sends the 1030 nm beam back beside itself.
  const loop = { id: 'loop', kind: 'fiber', pts: [[500, 0], [550, 0], [550, 15], [500, 15]].map(([x, y]) => ({ x, y })), propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 5, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const lasers = [cwLine(800, -52, -15), cwLine(1030, -52, 0)];
  for (const sources of [lasers, [...lasers].reverse()]) {
    for (const extra of [[], [idle]]) {
      const right = place('detector', 700, { aperture: 60 }), left = place('detector', 200, { aperture: 25 }, 15, 180);
      traceScene([...sources, mixer(400, { aperture: 60 }), ...extra, right, left], [loop]);
      close(detectorReading(right.id).signal, 1.4736, 1e-9, `fiber, right, ${extra.length} idle`);
      close(detectorReading(left.id).signal, 0.5264, 1e-9, `fiber, left, ${extra.length} idle`);
    }
  }
});

test('a fiber keeps the light of two crystals apart, so that one can mix the other\'s', () => {
  // One laser on two arms of equal length, each doubled in its own crystal. A
  // fiber takes both arms and brings their 532 nm light to the first crystal,
  // which mixes the second one's with its 1064 nm but not what it made itself.
  const arm = y => Object.assign(mixer(325), { y, rot: y < 0 ? 45 : -45 });
  const own = arm(-75), other = arm(75);
  const split = [cwLine(1064, -50, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), place('mirror', 250, {}, 150, 90), place('mirror', 250, {}, -150, 90)];
  const fiber = { id: 'both', kind: 'fiber', pts: [[400, 0], [460, 0], [460, -260], [325, -260], [325, -200]].map(([x, y]) => ({ x, y })), propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const green = place('filter', 325, { ftype: 'bandpass', center: 532, band: 20, length: 30 }, -150, 90);
  for (const [label, crystals, mixes] of [['both crystals', [own, other], true], ['reversed', [other, own], true], ['its own light alone', [own], false]]) {
    traceScene([...split, ...crystals, green], [fiber]);
    assert.equal(mixReading(own.id)?.state === 'mixing', mixes, label);
  }
});

test('light mixed from an OPO signal does not pump the OPO it came from', () => {
  const opo = place('crystal', 200, { convert: 'opo', pumpWl: 532, pumpAcceptanceNm: 25, signalWl: 1064, opoDepletion: 0.5, transmitPump: false, aperture: 20 });
  const notch = place('filter', 300, { ftype: 'notch', center: 500, band: 6 });
  const against = cwLine(1000, 700, 0, 180);
  // The 1000 nm beam emits the sum frequency, back towards the OPO.
  traceScene([laser({ wavelength: 532 }), opo, notch, mixer(400, { transmitPump: false }), against]);
  close(opoReading(opo.id).pumpNm, 532, 0.5, 'crystal');
  // The same with the sum frequency and the anti-Stokes line of a specimen.
  const specimen = kind => place('sample', 400, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel(kind), eff: 0.5 }] });
  traceScene([laser({ wavelength: 532 }), opo, notch, specimen('shg'), against]);
  close(opoReading(opo.id).pumpNm, 532, 0.5, 'specimen, sum frequency');
  // With the 5839 nm idler the anti-Stokes line is 546.8 nm, which this wide
  // acceptance would take.
  const wide = place('crystal', 200, { ...opo.params, pumpWl: 720, pumpAcceptanceNm: 190 });
  traceScene([laser({ wavelength: 900 }), wide, specimen('cars'), against]);
  close(opoReading(wide.id).pumpNm, 900, 0.5, 'specimen, anti-Stokes');
});

test('mixing with no stable answer is left out, and the panel and the detectors say so', () => {
  const c = Math.SQRT1_2, at = (x, y, rot) => place('detector', x, { aperture: 30 }, y, rot);
  const bench = (crystals, sources, ends) => {
    traceScene([...sources, ...crystals, ...ends]);
    const readings = ends.map(end => detectorReading(end.id));
    return { states: crystals.map(x => mixReading(x.id)), readings, total: readings.reduce((sum, r) => sum + (r?.signal ?? 0), 0) };
  };
  const saysSo = r => (r?.approximations || []).includes(MIXING_LEFT_OUT_NOTE);
  // One pass through one crystal settles, and says nothing.
  const once = bench([mixer(400)], [cwLine(800, 0), cwLine(1030, 250, 150, -45)], [at(600, 0, 0)]);
  assert.equal(once.states[0].state, 'mixing');
  assert.ok(!once.readings.some(saysSo));
  // Two crystals lit from opposite sides, no mirror: the first one's 450 nm line
  // takes, in the second, the light it is made of. Unlit crystals change nothing.
  for (const idle of [0, 1, 2, 3, 4]) {
    const unlit = Array.from({ length: idle }, (_, k) => place('crystal', 100 + 100 * k, { convert: 'shg', aperture: 5 }, 900));
    const facing = bench([mixer(200, { aperture: 60 }), mixer(400, { aperture: 60 })], [cwLine(800, 0, 20), cwLine(1030, 652, -20, 180), ...unlit], [at(560, 20, 0), at(60, -20, 180)]);
    close(facing.total, 2, 1e-9, `${idle} unlit`);
    for (const state of facing.states) {
      assert.equal(state.state, 'unsettled');
      assert.match(mixStateText(state), /Only the second harmonics: no stable answer was found here, so mixing is left out/);
    }
    assert.ok(facing.readings.every(saysSo));
  }
  // A detector that looks for the missing line sees nothing: its card says why.
  const dark = bench([mixer(200, { aperture: 60 }), mixer(400, { aperture: 60 })], [cwLine(800, 0, 20), cwLine(1030, 652, -20, 180), place('filter', 480, { ftype: 'bandpass', center: 450.27, band: 6, length: 30 }, 20)], [at(560, 20, 0)]);
  assert.equal(dark.readings[0], null);
  assert.equal(mixingLeftOutFromLastTrace(), true);
  bench([mixer(400)], [cwLine(800, 0)], []);
  assert.equal(mixingLeftOutFromLastTrace(), false);
  // Both beams returned to one crystal that mixes all of them.
  const back = [place('mirror', 560, { length: 20 }), place('mirror', 400 + 160 * c, { length: 20 }, -160 * c, -45)];
  const wide = [place('detector', 900, { aperture: 1800 }), place('detector', -500, { aperture: 1800 }, 0, 180)];
  const both = bench([mixer(400, { mixEfficiency: 1 })], [cwLine(800, 0), cwLine(1030, 250, 150, -45), ...back], wide);
  assert.equal(both.states[0].state, 'unsettled');
  assert.ok(both.total <= 2 + 1e-9, `no power made: ${both.total}`);
  // The same light folded back through two or three crystals by two mirrors.
  const fold = [place('mirror', 400, { length: 40 }, 0, 45), place('mirror', 400, { length: 40 }, -15, -45)];
  for (const [wavelengths, count] of [[[800, 1030], 1], [[1064], 2], [[800, 1030], 2], [[1064], 3]]) {
    const crystals = Array.from({ length: count }, (_, k) => mixer(60 + 60 * k, { efficiency: k ? 0.2 : 0.5, aperture: 60 }));
    const folded = bench(crystals, [...wavelengths.map(wl => cwLine(wl, -52)), ...fold], [place('detector', 0, { aperture: 14 }, -15, 180)]);
    close(folded.total, wavelengths.length, 1e-9, `${wavelengths} nm through ${count}`);
  }
});

test('one colour made from two pairs is two beams where one of them returns to its maker', () => {
  // The third crystal makes 1064 nm by difference frequency from two pairs: 532 nm
  // with the laser's 1064 nm, and with 1064 nm that the second crystal made. Only
  // the second is the second crystal's own light when the mirror returns both.
  const wide = (x, efficiency, mixEfficiency, mixDfg) => mixer(x, { aperture: 60, efficiency, mixEfficiency, mixDfg });
  const mirror = place('mirror', 780, { length: 40 }, 0, 2);
  for (const wavelength of [1064, 1550]) {
    const crystals = [wide(400, 0.2, 0.6, false), wide(510, 0, 0.3, true), wide(620, 0, 0.6, true)];
    const end = place('detector', -1500, { aperture: 6000 }, 0, 180);
    traceScene([cwLine(wavelength, -52, -5), ...crystals, mirror, end]);
    close(detectorReading(end.id).signal, 1, 1e-9, `${wavelength} nm, mirror`);
    assert.equal(mixingLeftOutFromLastTrace(), false, `${wavelength} nm: the bench settles`);
    assert.equal(mixReading(crystals[1].id).state, 'mixing');
  }
  // Telling histories apart gives some benches an answer and takes it from
  // others. Which ones settle is pinned here; power is conserved in all.
  for (const [mixEfficiency, leftOut] of [[0.2, false], [0.4, true], [0.6, true]]) {
    for (const efficiency of [0.2, 0.5, 0.8]) {
      const crystals = [wide(400, efficiency, mixEfficiency, false), wide(510, 0, mixEfficiency, true), wide(620, 0, mixEfficiency, true)];
      for (const order of [crystals, [...crystals].reverse()]) {
        const end = place('detector', -1500, { aperture: 6000 }, 0, 180), label = `doubling ${efficiency}, mixing ${mixEfficiency}`;
        traceScene([cwLine(1064, -52, -5), ...order, mirror, end]);
        close(detectorReading(end.id).signal, 1, 1e-9, label);
        assert.equal(mixingLeftOutFromLastTrace(), leftOut, `${label}: left out`);
      }
    }
  }
  // Two lasers facing each other. Of the 177.33 nm light that reaches the first
  // crystal from the right, that crystal made only a part: the rest mixes there,
  // so less of it comes out than the 0.21 that setting all of it aside leaves.
  const lasers = [cwLine(1064, -52, -20), cwLine(532, 950, 20, 180)];
  for (const mixDfg of [true, false]) {
    for (const sources of [lasers, [...lasers].reverse()]) {
      const crystals = [wide(400, 0.5, 0.6, false), wide(500, 0.5, 0.6, false), wide(600, 0.2, 0.6, mixDfg)];
      const right = place('detector', 800, { aperture: 30 }, -20), left = place('detector', 200, { aperture: 30 }, 20, 180);
      const uv = place('detector', 200, { aperture: 30 }, 20, 180);
      const bench = [...sources, ...crystals];
      traceScene([...bench, right, left]);
      close(detectorReading(right.id).signal + detectorReading(left.id).signal, 2, 1e-9, `facing lasers, difference frequency ${mixDfg}`);
      traceScene([...bench, place('filter', 300, { ftype: 'bandpass', center: 177.33, band: 2, length: 30 }, 20), uv]);
      close(detectorReading(uv.id).signal, 0.128, 1e-6, `177.33 nm, difference frequency ${mixDfg}`);
      // A fiber on its way to the first crystal keeps the two parts apart.
      const relay = { id: 'relay', kind: 'fiber', pts: [{ x: 475, y: 20 }, { x: 425, y: 20 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
      traceScene([...bench, place('filter', 300, { ftype: 'bandpass', center: 177.33, band: 2, length: 30 }, 20), uv], [relay]);
      close(detectorReading(uv.id).signal, 0.128, 1e-6, `177.33 nm through a fiber, difference frequency ${mixDfg}`);
    }
  }
});

// The same light with no fiber, through an ordinary one, and through a gas-filled
// capillary that computes no single envelope for it.
const relayAt = (x, extra = {}) => ({ id: 'relay', kind: 'fiber', pts: [{ x, y: 0 }, { x: x + 25, y: 0 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 20,
  out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 }, ...extra });
const pulsed = (wavelength, x, y = 0, rot = 0, params = {}) => place('pulsedlaser', x, { wavelength, pulseWidthFs: 50, repRateMHz: 80, beamMode: 'line', pulseShape: 'gauss', ...params }, y, rot);
const ROUTES = [['no fiber', []], ['fiber', [relayAt(560)]], ['capillary', [relayAt(560, { fiberModel: 'argon', lengthM: 1, lossModel: 'manual', kerrEnabled: false })]]];
const signalAt = (elements, x, beams, aperture = 200) => {
  const end = place('detector', x, { aperture });
  traceScene([...elements, end], beams);
  return detectorReading(end.id)?.signal || 0;
};

test('a capillary that forms no single envelope keeps every part of the light', () => {
  // One laser on two arms, one of them gated, each mixed with a steady 900 nm.
  for (const y of [-75, 75]) {
    const gate = place('aom', 325, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.25, phaseNs: 0, eff: 1, deflect: 0 }, y, y < 0 ? 45 : -45);
    const split = [pulsed(1200, -50, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), place('mirror', 250, {}, 150, 90), place('mirror', 250, {}, -150, 90), cwLine(900, 250), gate, mixer(400), bandpass(540, 514, 28)];
    for (const [route, beams] of ROUTES) {
      everyPackage((name, make) => {
        const opo = make({ pumpWl: 514, pumpAcceptanceNm: 20, signalWl: 800, opoDepletion: 0.5, outputIdler: true });
        opo.x = 650;
        close(signalAt([...split, opo], 800, beams), 0.3, 1e-6, `${name}, gate at ${y}, ${route}`);
      });
    }
  }
  // Two arms alike but for the gate, straight into it: 20 % of what each carries.
  const alike = [pulsed(800, -60, -100, 0, { pulseWidthFs: 200 }), place('bs', 60, { ratio: 0.5 }, -100, 90), place('mirror', 260, {}, -100, -45), place('mirror', 60, {}, 0, 135), place('bs', 260, { ratio: 0.5 }, 0, 90),
    place('aom', 160, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0 }, -100)];
  for (const [route, beams] of ROUTES) {
    close(signalAt([...alike, mixer(620, { aperture: 40 }), place('filter', 720, { ftype: 'shortpass', cutoff: 600, length: 60 })], 800, beams), 0.075, 1e-6, `one arm gated, ${route}`);
  }
  // Both wings of a notched pulse, and nothing between them.
  const cut = [laser(), notch(100, 800, 28), rod(200)];
  for (const [centre, share] of [[783, 0.0178533], [817, 0.0178533], [800, 0]]) {
    for (const [route, beams] of ROUTES) {
      const opo = PACKAGES.crystal({ pumpWl: centre, pumpAcceptanceNm: 5 });
      opo.x = 650;
      close(signalAt([...cut, opo, place('filter', 720, { ftype: 'longpass', cutoff: 1000, length: 60 })], 800, beams), share, 1e-6, `${centre} nm, ${route}`);
    }
  }
});

test('one pulse does not mix with itself behind a fiber, and neither does its harmonic', () => {
  const doubler = x => mixer(x, { efficiency: 0.2, mixEfficiency: 0.4, aperture: 40 });
  for (const pulseWidthFs of [50, 1000]) {
    for (const [cut, optics] of [['whole', []], ['longpass', [rod(150), place('filter', 220, { ftype: 'longpass', cutoff: 799 })]]]) {
      const bench = [laser({ pulseWidthFs }), ...optics, rod(300, 20, 'nsf11')];
      const pump = signalAt(bench, 520, []);
      for (const [route, beams] of ROUTES) {
        const label = `${pulseWidthFs} fs, ${cut}, ${route}`, first = doubler(620);
        const green = signalAt([...bench, first, place('filter', 720, { ftype: 'shortpass', cutoff: 600, length: 60 })], 800, beams);
        close(green, 0.2 * pump, 1e-6, `${label}: harmonic`);
        assert.equal(mixReading(first.id).state, 'oneBeam', label);
        // The harmonic's own samples in the next crystal, and as one pump.
        const only = place('filter', 640, { ftype: 'shortpass', cutoff: 600, length: 60 }), second = doubler(680);
        signalAt([...bench, first, only, second], 800, beams);
        assert.equal(mixReading(second.id).state, 'oneBeam', `${label}: harmonic in a second crystal`);
        const widths = [[], beams].map(way => {
          const opo = PACKAGES.crystal({ pumpWl: 400, pumpAcceptanceNm: 10, signalWl: 600 });
          opo.x = 700;
          traceScene([...bench, first, only, opo], way);
          return opoReading(opo.id).waves.signal.bw;
        });
        assert.ok(widths[0] > 0.3, `${label}: ${widths[0]} nm`);
        close(widths[1], widths[0], 1e-3, `${label}: width made from the harmonic`);
      }
    }
  }
});

test('a wide beam behind a gate is one beam to a mixing crystal', () => {
  const gate = place('aom', 160, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0 });
  const crystal = mixer(620, { aperture: 40 });
  traceScene([pulsed(800, -60, -100, 0, { beamMode: 'beam', beamWidth: 4 }), place('bs', 60, { ratio: 0.5 }, -100, 90), place('mirror', 60, {}, 0, 135), gate, place('filter', 210, { ftype: 'bandpass', center: 805, band: 20, length: 30 }), crystal]);
  assert.equal(specimenIncidentBeams(crystal.id).length, 1);
  assert.equal(mixReading(crystal.id).state, 'oneBeam');
});

test('two arms stay two beams behind a fiber, and light made from them one', () => {
  const crystals = [mixer(620, { efficiency: 0.2, mixEfficiency: 0.4, aperture: 40 }), mixer(660, { efficiency: 0.2, mixEfficiency: 0.4, aperture: 40 })];
  const arms = [pulsed(800, -60, -100, 0, { pulseWidthFs: 200 }), place('bs', 60, { ratio: 0.5 }, -100, 90), place('mirror', 260, {}, -100, -45), place('mirror', 60, {}, 0, 135), place('bs', 260, { ratio: 0.5 }, 0, 90),
    place('filter', 210, { ftype: 'bandpass', center: 805, band: 6, length: 30 }, -100), place('filter', 210, { ftype: 'bandpass', center: 800, band: 6, length: 30 })];
  const reach = beams => {
    signalAt([...arms, ...crystals], 900, beams);
    return specimenIncidentBeams(crystals[1].id).map(beam => [beam.wl, beam.power]).sort((a, b) => a[0] - b[0]);
  };
  const direct = reach([]), relayed = reach([relayAt(560, { out0: { mode: 'diverge', na: 0.001 }, out1: { mode: 'diverge', na: 0.001 } })]);
  // One arm filtered, both through the same glass: the first crystal mixes them.
  const glass = [pulsed(800, -60, -100), ...arms.slice(1, 5), place('filter', 210, { ftype: 'bandpass', center: 800, band: 20, length: 30 }, -100), rod(320, 20, 'nsf11'), mixer(620, { aperture: 40 }), place('filter', 720, { ftype: 'shortpass', cutoff: 600, length: 60 })];
  close(signalAt(glass, 800, []), 0.321645, 1e-6, 'one arm filtered, no fiber');
  close(signalAt(glass, 800, [relayAt(560)]), 0.321645, 1e-6, 'one arm filtered, fiber');
  assert.equal(direct.length, 5, 'two pumps, their harmonics and their sum');
  assert.equal(relayed.length, direct.length);
  relayed.forEach(([wl, power], i) => { close(wl, direct[i][0], 1e-9, 'colour'); close(power, direct[i][1], 1e-9, `${wl} nm`); });
});

test('the wavelength samples a beam displacer passes on are one beam to a mixing crystal', () => {
  const displacer = x => place('beamdisplacer', x, { material: 'calcite', lengthMm: 20 });
  everyPackage((name, make) => {
    for (const [order, optics] of [['before', [rod(25, 20, 'nsf11'), displacer(70)]], ['after', [displacer(40), rod(100, 20, 'nsf11')]]]) {
      const crystal = mixer(500), arm = place('detector', 600, { aperture: 30 }, -100, -45);
      traceScene([laser({ pulseWidthFs: 100, pol: 90 }), ...optics, make({ pumpAcceptanceNm: 60 }), bandpass(260, 1200, 200), cwLine(1500, 350, 150, -45), crystal, arm]);
      close(detectorReading(arm.id).signal, 0.68, 1e-9, `${name}, glass ${order} the displacer: 1500 nm arm`);
      assert.equal(mixReading(crystal.id).alsoPairs, undefined, `${name}, glass ${order}: one pair`);
    }
  });
});

test('a filtered pulse behind a beam displacer does not mix with itself, and its two beams stay two', () => {
  const crystal = mixer(400, { aperture: 60 }), displacer = place('beamdisplacer', 70, { material: 'calcite', lengthMm: 20 });
  traceScene([laser({ pulseWidthFs: 100, pol: 90 }), bandpass(20, 800, 8), displacer, crystal]);
  assert.equal(mixReading(crystal.id).state, 'oneBeam');
  // An OPO takes ordinary and extraordinary light for two arrivals.
  everyPackage((name, make) => {
    const opo = make({ outputPhase: 'unknown', pumpAcceptanceNm: 60, aperture: 60 }), after = mixer(500, { aperture: 60 });
    traceScene([laser({ pulseWidthFs: 100, pol: 45 }), displacer, rod(120, 20, 'nsf11'), opo, bandpass(260, 1200, 200), cwLine(1500, 350, 150, -45), after]);
    const signals = specimenIncidentBeams(after.id).filter(beam => Math.abs(beam.wl - 1200) < 50);
    assert.equal(signals.length, 2, `${name}: ${signals.map(beam => beam.branch)}`);
  });
});

test('panels list no light that only the planning trace saw', () => {
  const pumped = [laser({ pulseWidthFs: 100 }), rod(40, 20, 'nsf11'), PACKAGES.crystal({ pumpAcceptanceNm: 1 })];
  const cut = place('filter', 300, { ftype: 'shortpass', cutoff: 1000 });
  const displacer = place('beamdisplacer', 400, { material: 'calcite', lengthMm: 20 });
  traceScene([...pumped, cut, displacer]);
  assert.equal(probeAt(360, 0), null, 'no light there');
  assert.deepEqual(displacerReading(displacer.id), []);
  const continuum = place('crystal', 400, { convert: 'sc' });
  traceScene([...pumped, cut, continuum]);
  assert.equal(supercontinuumReading(continuum.id), null);
  // Light that does reach them is listed.
  traceScene([...pumped, displacer]);
  assert.ok(displacerReading(displacer.id).length > 0);
});

test('the average of a gated train is the average over its pulses, also when their pattern repeats', () => {
  const gate = (frequencyMHz, phaseNs, shape = 'square') => ({ opl: 100, frequencyMHz, duty: 0.3, phaseNs, shape });
  for (const [rate, gates] of [[80, [gate(20, 3)]], [80, [gate(40, 1), gate(7, 5, 'sine')]], [0.2, [gate(66.0079, 1)]]]) {
    const pulse = { repRateMHz: rate, pulseWidthFs: 100000, phaseNs: 2, gates };
    // The last pattern nearly repeats after a few pulses, but drifts.
    const direct = Array.from({ length: 4096 }, (_, k) => pulseTransmissionAt(pulse, 2 + k * 1000 / rate)).reduce((a, b) => a + b, 0) / 4096;
    close(pulseGateTransmission(pulse), direct, 1e-9, `${rate} MHz`);
  }
});

test('a mixed pulse is one pulse to the next crystal, also when it was made behind glass', () => {
  // 900 nm pulses and a steady 1200 nm beam make 514.3 nm in the first crystal.
  const second = mixer(500, { efficiency: 0.3 }), after = place('detector', 480, { aperture: 10 });
  for (const [glass, optics] of [['no glass', []], ['glass', [rod(150, 20)]]]) {
    const made = [pulsed(900, 0), ...optics, cwLine(1200, 250, -150, 45), mixer(400, { efficiency: 0, aperture: 60 }), bandpass(440, 514, 40)];
    traceScene([...made, after]);
    const arriving = detectorReading(after.id).signal;
    const harmonic = signalAt([...made, second, place('filter', 640, { ftype: 'shortpass', cutoff: 300 })], 800, []);
    assert.equal(mixReading(second.id).state, 'oneBeam', glass);
    close(harmonic, 0.3 * arriving, 1e-9, `${glass}: harmonic`);
    // The sum and the difference of one pair are two colours, and do mix.
    const both = [...made.slice(0, -2), mixer(400, { efficiency: 0, aperture: 60, mixDfg: true })];
    traceScene([...both, bandpass(440, 514, 40), second]);
    assert.equal(mixReading(second.id).state, 'oneBeam', `${glass}, sum alone`);
    traceScene([...both, place('filter', 440, { ftype: 'notch', center: 1050, band: 500 }), second]);
    assert.equal(mixReading(second.id).state, 'mixing', `${glass}, sum and difference`);
  }
  // Without glass, a notch leaves two bands of it, which mix as a laser's do.
  for (const source of [[pulsed(515, 0)], [pulsed(900, 0), cwLine(1200, 250, -150, 45), mixer(400, { efficiency: 0, aperture: 60 }), bandpass(430, 514, 40)]]) {
    traceScene([...source, place('filter', 440, { ftype: 'notch', center: 514.3, band: 3 }), second]);
    assert.equal(mixReading(second.id).state, 'mixing', `notch, ${source.length} elements`);
  }
  // A pulsed partner gives each sample's line a width, and a specimen's
  // anti-Stokes lines are made by the samples of its pump: one pulse still.
  // (Both paths to the first crystal are equally long, the glass counted.)
  const metalens = place('metalens', 150, { designWavelength: 900, f: 300 }), long = { pulseWidthFs: 1000 };
  const cars = place('sample', 400, { specimenType: 'nonlinear', transmitExc: true, aperture: 60, channels: [{ ...newSampleChannel('cars'), eff: 0.5 }] }, 0, 90);
  const c = Math.SQRT1_2, partner = way => pulsed(1200, 400 - way * c, -way * c, 45, long);
  for (const [label, optics, way] of [['no glass', [], 400], ['metalens', [metalens], 400], ['glass', [rod(150, 20)], 410.35]]) {
    for (const [name, maker, cut] of [['sum', mixer(400, { efficiency: 0, aperture: 60 }), bandpass(440, 514, 40)], ['anti-Stokes', cars, bandpass(440, 720, 100)]]) {
      const made = [pulsed(900, 0), ...optics, partner(way), maker, cut];
      traceScene([...made, after]);
      const arriving = detectorReading(after.id)?.signal;
      assert.ok(arriving > 0.1, `${name}, ${label}: the pulses meet, ${arriving}`);
      traceScene([...made, second]);
      assert.equal(specimenIncidentBeams(second.id).length, optics.length ? 5 : 1, `${name}, ${label}`);
      // Mixing in the second crystal has nothing to mix: its efficiency changes
      // nothing. (So it was at 51ca05c2, before this file: behind the metalens,
      // 0.342 of 1.140 W with mixing at 40 % and at 0.)
      const doubled = crystal => signalAt([...made, crystal, place('filter', 640, { ftype: 'shortpass', cutoff: 400 })], 800, []);
      close(doubled(mixer(500, { efficiency: 0.3, mixEfficiency: 0 })), 0.3 * arriving, 1e-9, `${name}, ${label}: harmonic, no mixing`);
      close(doubled(second), 0.3 * arriving, 1e-9, `${name}, ${label}: harmonic`);
      assert.equal(mixReading(second.id).state, 'oneBeam', `${name}, ${label}`);
    }
  }
});

test('a probe lists one colour as one beam for each kind of photons that made it', () => {
  const made = [cwLine(1200, 250, -150, 45), cwLine(1200, 250, 150, -45), pulsed(900, 100), mixer(400, { efficiency: 0, mixEfficiency: 0.3, aperture: 40 }), bandpass(500, 514, 28)];
  const parallel = { out0: { mode: 'diverge', na: 0.001 }, out1: { mode: 'diverge', na: 0.001 } };
  const glass = rod(650, 20, 'nsf11'), displacer = place('beamdisplacer', 650, { material: 'calcite', lengthMm: 2 });
  for (const [label, optics, beams] of [['open', [], []], ['glass', [glass], []], ['displacer', [displacer], []],
    ['fiber', [], [relayAt(560, parallel)]], ['fiber and glass', [glass], [relayAt(560, parallel)]]]) {
    const total = signalAt([...made, ...optics], 900, beams), read = probeBeamsAt(760, 0, 8);
    assert.equal(read.length, 2, `${label}: ${read.map(beam => beam.wl)}`);
    for (const beam of read) {
      close(beam.wl, 514.286, 0.05, label);
      close(beam.power, total / 2, 1e-9, `${label}: power`);
      close(beam.bw, 7.8, 0.1, `${label}: width`);
    }
  }
  // Steady light too.
  signalAt([...made.slice(0, 2), cwLine(900, 100), ...made.slice(3)], 900, []);
  assert.deepEqual(probeBeamsAt(760, 0, 8).map(beam => Number(beam.power.toFixed(9))), [0.6, 0.6], 'steady');
  // One colour that several crystals made of the same photons is one beam: each
  // harmonic of one laser through three crystals is listed once.
  for (const source of [pulsed(1064, 0), cwLine(1064, 0)]) {
    traceScene([source, ...[150, 200, 250].map(x => mixer(x, { efficiency: 0.3, mixEfficiency: 0.3, aperture: 40 }))]);
    const harmonics = probeBeamsAt(360, 0, 8);
    assert.deepEqual(harmonics.map(beam => Math.round(1064 / beam.wl)), [8, 7, 6, 5, 4, 3, 2], source.type);
    close(harmonics.reduce((sum, beam) => sum + beam.power, 0), 1, 1e-9, `${source.type}, three crystals: power`);
    // So is the fixed line of two crystals.
    traceScene([source, ...[150, 200].map(x => place('crystal', x, { convert: 'custom', transmitPump: true, outWl: 532 }))]);
    assert.equal(probeBeamsAt(360, 0, 8).filter(beam => beam.wl < 900).length, 1, `${source.type}: fixed line`);
  }
});

test('a probe tells apart what one pump made with two seeds, each with its own duration and power', () => {
  const watts = (avgPowerW, pulseWidthFs) => ({ avgPowerW, pulseWidthFs });
  const seeds = [pulsed(770, 0, 18, 0, watts(1e-4, 200)), pulsed(790, 150, -132, 90, watts(1e-4, 400))];
  const amplifier = [pulsed(515, 0, -18, 0, watts(1, 200)), place('bs', 150, { ratio: 0.5 }, 18, 90),
    place('opa', 300, { signalWl: 780, gainBandwidthNm: 60, smallSignalGainDb: 30, maxDepletion: 0.3, outputIdler: false })];
  everyPackage((name, make) => {
    for (const [order, sources] of [['in order', seeds], ['reversed', [...seeds].reverse()]]) {
      const opo = make({ ...timed, pumpWl: 780, pumpAcceptanceNm: 40, signalLinewidthCm: 600, aperture: 12 });
      Object.assign(opo, { x: 650, y: 18 });
      const end = place('detector', 800, { aperture: 40 }, 18);
      traceScene([...sources, ...amplifier, opo, end]);
      const byDuration = list => list.sort((a, b) => a - b);
      const signals = probeBeamsAt(780, 18, 8).filter(beam => Math.abs(beam.wl - 1200) < 1).sort((a, b) => a.pulse.durationFs - b.pulse.durationFs);
      const trains = byDuration(detectorReading(end.id).pulse.trains.filter(t => Math.abs(t.centerWavelengthNm - 1200) < 1).map(t => t.stretchedPulseWidthFs));
      assert.equal(signals.length, 2, `${name}, ${order}`);
      [[141.421, 0.0067590], [178.885, 0.0038212]].forEach(([fs, power], k) => {
        close(signals[k].pulse.durationFs, fs, 0.01, `${name}, ${order}: probe`);
        close(trains[k], fs, 0.01, `${name}, ${order}: detector`);
        close(signals[k].power, power, 1e-6, `${name}, ${order}: power`);
      });
    }
  });
});

test('two arms that enter one fiber keep their own arrivals, wherever a common delay lies', () => {
  const delay = (x, y, rot, delayMm) => place('delayline', x, { delayMm }, y, rot), X = 650, c = Math.SQRT1_2;
  const relay = extra => ({ id: 'one', kind: 'fiber', pts: [{ x: 400, y: 0 }, { x: 500, y: 0 }], propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.0005 }, out1: { mode: 'diverge', na: 0.0005 }, ...extra });
  // One arm 0.060 mm longer (200 fs), and 0.080 mm for both before the splitter
  // or after the fiber. The first 800 nm pulse to arrive meets a 1030 nm one.
  const arms = ({ late, lateMm = 0.06, before = 0, after = 0, blocked }) => [place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), delay(25, -75, 45, before),
    place('bs', 100, { ratio: 0.5 }, 0, 45), ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), delay(325, 75 * side, -45 * side, side === late ? lateMm : 0)]),
    ...(blocked ? [place('blocker', 175, {}, 75 * blocked, 45 * blocked)] : []), delay(560, 0, 0, after)];
  for (const [label, fiber] of [['fiber', relay()], ['capillary', relay({ fiberModel: 'argon', kerr: false })]]) {
    const read = setup => { traceScene(arms(setup), [fiber]); return probeBeamsAt(600, 0, 6); };
    for (const late of [1, -1]) {
      const [first] = read({ late, after: 0.08, blocked: late });
      const way = first.arrivalNs * 299.792458 + (X - 600) + 52;
      const mixed = setup => {
        const crystal = mixer(X, { efficiency: 0 }), end = place('detector', 800, { aperture: 60 });
        traceScene([...arms(setup), pulsed(1030, X - way * c, -way * c, 45), crystal, place('filter', 720, { ftype: 'bandpass', center: 450, band: 40, length: 60 }), end], [fiber]);
        return detectorReading(end.id)?.signal || 0;
      };
      const alone = mixed({ late, after: 0.08, blocked: late });
      assert.ok(alone > 0.4, `${label}: the first arm mixes, ${alone}`);
      close(mixed({ late, after: 0.08, blocked: -late }), 0, 1e-9, `${label}: the late arm alone`);
      for (const common of [{ after: 0.08 }, { before: 0.08 }]) {
        const what = `${label}, late ${late}, ${Object.keys(common)}`, beams = read({ late, ...common });
        close(mixed({ late, ...common }), alone, 1e-9, what);
        assert.equal(beams.length, 2, what);
        close((beams[1].arrivalNs - beams[0].arrivalNs) * 1e6, 200.138, 0.01, `${what}: fs apart`);
        for (const beam of beams) close(beam.power, first.power, 1e-9, `${what}: power`);
      }
    }
    // Arms of one length are one pulse again.
    const [whole, ...rest] = read({ late: 1, lateMm: 0 });
    assert.equal(rest.length, 0, label);
    assert.equal(whole.routes, 1, `${label}: one relaunch`);
  }
});

test('a probe reads the fluorescence of one spot as one beam, whatever the directions it collects', () => {
  // The bundled scene images a 488 nm and a 920 nm (two-photon) excitation.
  const file = '../Examples/Microscopy Implementations/Optical sectioning — linear versus nonlinear.json';
  const scene = parseSketch(readFileSync(new URL(file, import.meta.url), 'utf8'), registry);
  traceScene(scene.elements, scene.beams);
  for (const [y, excitation, powers] of [[-10, 488, [0.017311]], [29, 920, [0.0048835, 0.0048835]]]) {
    const beams = probeBeamsAt(y < 0 ? 153 : 158, y, 4), glow = beams.filter(beam => Math.abs(beam.wl - 507) < 1);
    assert.equal(beams.length - glow.length, 1, `${excitation} nm`);
    assert.equal(glow.length, powers.length, `${excitation} nm: ${glow.length}`);
    glow.forEach((beam, k) => close(beam.power, powers[k], 1e-6, `${excitation} nm: power`));
  }
});

test('a probe reads the arrival of each arm that a fiber relaunched, also behind the OPO', () => {
  const arms = [place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), ...[150, -150].map(y => place('mirror', 250, {}, y, 90))];
  const fiber = (side, lengthM) => ({ id: side < 0 ? 'below' : 'above', kind: 'fiber', pts: [[360, 40], [380, 20], [460, 3], [500, 3]].map(([x, y]) => ({ x, y: y * side })), propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 10, lengthM, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const opo = PACKAGES.crystal({ pumpAcceptanceNm: 60, aperture: 60 });
  opo.x = 620;
  for (const [label, optics, power] of [['open', [], 0.5], ['glass', [rod(550, 10)], 0.4608], ['OPO', [opo], 0.5 / 3]]) {
    traceScene([...arms, ...optics], [fiber(-1, 1), fiber(1, 1.001)]);
    const read = () => probeBeamsAt(760, 0, 10).filter(beam => beam.wl < 1300), beams = read();
    assert.equal(beams.length, 2, `${label}: ${beams.map(beam => beam.wl)}`);
    close((beams[1].arrivalNs - beams[0].arrivalNs) * 1000, 4.897, 0.001, `${label}: ps apart`);
    for (const beam of beams) close(beam.power, power, 1e-6, `${label}: power`);
    // Arms of one length arrive together, and are one beam.
    traceScene([...arms, ...optics], [fiber(-1, 1), fiber(1, 1)]);
    assert.equal(read().length, 1, `${label}: together`);
  }
});

// One mixed pulse of 514.3 nm: 900 nm pulses, through the optics given, meet a
// 1200 nm beam in the first crystal.
const mixedPump = (optics, partner) => [pulsed(900, 0), ...optics, partner, mixer(400, { efficiency: 0, aperture: 60 }), bandpass(440, 514, 60)];
const METALENS = place('metalens', 150, { designWavelength: 900, f: 300 });

test('a mixed pulse made behind a metalens is one pump, as without it', () => {
  const at = 400 * (1 - Math.SQRT1_2), up = -400 * Math.SQRT1_2;
  const partners = { steady: cwLine(1200, at, up, 45), '1 ps': pulsed(1200, at, up, 45, { pulseWidthFs: 1000 }), '50 fs': pulsed(1200, at, up, 45) };
  const read = (made, opo, x = 860) => {
    const end = place('detector', x, { aperture: 60 });
    traceScene([...made, opo, end]);
    const signals = probeBeamsAt(x - 20, 0, 12).filter(beam => Math.abs(beam.wl - opo.params.signalWl) < 1);
    return { signals, idlers: probeBeamsAt(x - 20, 0, 12).filter(beam => beam.wl > 900).length, state: opoReading(opo.id), end: detectorReading(end.id) };
  };
  const crystal = (acceptance, more = {}) => place('crystal', 660, { convert: 'opo', transmitPump: false, pumpWl: 514.3, pumpAcceptanceNm: acceptance, signalWl: 800, opoDepletion: 0.5, aperture: 40, ...more });
  const element = (more = {}) => place('opo', 660, { signalWl: 800, opoDepletion: 0.5, ...more });
  for (const [name, partner] of Object.entries(partners)) {
    for (const [after, optics] of [['', []], [', glass after', [rod(540, 5)]]]) {
      const what = name + after, plain = read([...mixedPump([], partner), ...optics], element());
      // The crystal's samples make one idler, whatever the acceptance. (With the
      // 1 ps and the steady partner it converted 0.138, 0.369 and 0.570 of 1.140
      // at 51ca05c2, before this file, with one, three and five idlers.)
      const powers = [2, 6, 25].map(acceptance => {
        const made = read([...mixedPump([METALENS], partner), ...optics], crystal(acceptance));
        assert.equal(made.idlers, 1, `${what}, ±${acceptance} nm: idlers`);
        return made.end.signal;
      });
      const before = place('detector', 620, { aperture: 60 });
      traceScene([...mixedPump([METALENS], partner), ...optics, before]);
      for (const power of powers) close(power, 0.5 * detectorReading(before.id).signal, 1e-9, `${what}: half`);
      const made = read([...mixedPump([METALENS], partner), ...optics], element());
      assert.equal(made.signals.length, 1, what);
      close(made.state.pumpNm, plain.state.pumpNm, 1e-3, `${what}: pump`);
      close(made.signals[0].bw / plain.signals[0].bw, 1, 0.001, `${what}: width`);
    }
    // A set duration is that of the pulse, also from five lines with a record each.
    const lasting = read(mixedPump([METALENS], partner), element(timed)), without = read(mixedPump([], partner), element(timed));
    const fs = without.state.pulses.signal.outputDurationFs;
    close(lasting.state.pulses.signal.outputDurationFs, fs, 1e-6, `${name}: panel`);
    close(lasting.signals[0].pulse.durationFs, fs, 1e-6, `${name}: probe`);
    close(lasting.end.pulse.trains.find(train => Math.abs(train.centerWavelengthNm - 800) < 1).stretchedPulseWidthFs, fs, 1e-6, `${name}: detector`);
    // Cut by a filter, it is as wide as what is left of it, and its lines no
    // longer say how long it lasts.
    const cut = optics => read([...mixedPump(optics, partner), bandpass(500, 514.3, 3)], element(timed));
    const slice = cut([METALENS]);
    close(slice.state.pumpNm, cut([]).state.pumpNm, 0.05, `${name}, cut: pump`);
    assert.equal(slice.state.pulses.signal.outputDurationFs ?? null, null, `${name}, cut: panel`);
    assert.equal(slice.signals[0].pulse.durationFs ?? null, null, `${name}, cut: probe`);
  }
  // Two parts far apart are two pumps still.
  const steady = partners.steady, apart = [...mixedPump([METALENS], steady), place('filter', 500, { ftype: 'notch', center: 514.3, band: 14 })];
  assert.equal(read(apart, crystal(25)).idlers, 2, 'the two ends of the band');
  // So is a harmonic of the mixed pulse.
  const doubler = mixer(500, { transmitPump: false, efficiency: 0.5 });
  const harmonic = optics => read([...mixedPump(optics, steady).slice(0, -1), doubler, bandpass(560, 257, 60)], element({ signalWl: 400 }));
  close(harmonic([METALENS]).signals[0].bw / harmonic([]).signals[0].bw, 1, 0.001, 'harmonic: width');
  assert.equal(harmonic([METALENS]).signals.length, 1, 'harmonic');
});

test('a mixed pulse is one pump wherever its samples were cut and whatever mixed them', () => {
  const c = Math.SQRT1_2, sloped = (wavelength, params, way = 400) => pulsed(wavelength, 400 - way * c, -way * c, 45, params), long = { pulseWidthFs: 1000 };
  const steady = cwLine(1200, 400 - 400 * c, -400 * c, 45), crystal = mixer(400, { efficiency: 0, aperture: 60 });
  const specimen = kind => place('sample', 400, { specimenType: 'nonlinear', transmitExc: true, aperture: 60, channels: [{ ...newSampleChannel(kind), eff: 0.5 }] }, 0, 90);
  const slopedLens = place('metalens', 400 - 250 * c, { designWavelength: 900, f: 300 }, -250 * c, 45);
  const parallel = { out0: { mode: 'diverge', na: 0.0005 }, out1: { mode: 'diverge', na: 0.0005 } }, fiber = [relayAt(480, parallel)];
  const read = (optics, signalWl, beams) => {
    const opo = place('opo', 760, { signalWl, opoDepletion: 0.5 });
    traceScene([...optics, opo], beams);
    const signals = probeBeamsAt(940, 0, 12).filter(beam => Math.abs(beam.wl - signalWl) < 1);
    return { count: signals.length, bw: signals[0]?.bw, pumpNm: opoReading(opo.id)?.pumpNm };
  };
  const waves = (optics, signalWl, pumpWl, beams) => {
    traceScene([...optics, place('crystal', 760, { convert: 'opo', transmitPump: false, pumpWl, pumpAcceptanceNm: 60, signalWl, opoDepletion: 0.5, aperture: 40 })], beams);
    return probeBeamsAt(940, 0, 12).length;
  };
  for (const [label, signalWl, plain, sampled, beams = []] of [
    // (Both paths to the first crystal are equally long, the glass counted.)
    ['glass', 800, [pulsed(900, 0), sloped(1200, long), crystal, bandpass(440, 514, 60)], [pulsed(900, 0), rod(150, 20), sloped(1200, long, 410.35), crystal, bandpass(440, 514, 60)]],
    ['samples of the longer wavelength', 800, [sloped(900), cwLine(700, 0), crystal, bandpass(440, 394, 60)], [sloped(900), slopedLens, cwLine(700, 0), crystal, bandpass(440, 394, 60)]],
    ['a pulsed partner, and a fiber', 800, [pulsed(900, 0), sloped(1200, long), crystal, bandpass(440, 514, 60)], [pulsed(900, 0), METALENS, sloped(1200, long), crystal, bandpass(440, 514, 60)], fiber],
    ['a steady partner, and a fiber', 800, [pulsed(900, 0), steady, crystal, bandpass(440, 514, 60)], [pulsed(900, 0), METALENS, steady, crystal, bandpass(440, 514, 60)], fiber],
    ['anti-Stokes', 1100, [pulsed(900, 0), sloped(1200, long), specimen('cars'), bandpass(440, 720, 100)], [pulsed(900, 0), METALENS, sloped(1200, long), specimen('cars'), bandpass(440, 720, 100)]],
    ['sum in a specimen', 800, [pulsed(900, 0), sloped(1200, long), specimen('shg'), bandpass(440, 514, 60)], [pulsed(900, 0), METALENS, sloped(1200, long), specimen('shg'), bandpass(440, 514, 60)]],
  ]) {
    const expected = read(plain, signalWl, beams), made = read(sampled, signalWl, beams);
    assert.deepEqual([expected.count, made.count], [1, 1], label);
    assert.equal(waves(sampled, signalWl, Math.round(expected.pumpNm), beams), 2, `${label}: one signal, one idler`);
    close(made.pumpNm, expected.pumpNm, 1e-3, `${label}: pump`);
    close(made.bw, expected.bw, 0.001 * expected.bw + 1e-9, `${label}: width`);
  }
  // What an element took from its samples unevenly, or cut away, is missed as
  // it is from a laser's behind the same metalens.
  const direct = [pulsed(514.2857, 0), place('metalens', 150, { designWavelength: 514.2857, f: 300 })];
  for (const [label, element] of [['etalon', place('etalon', 500, { centerWavelength: 510, bandwidth: 12, fsr: 60 })], ['bandpass', bandpass(500, 515, 6)]]) {
    for (const partner of [steady, sloped(1200, long)]) {
      const expected = read([...direct, element], 800), made = read([...mixedPump([METALENS], partner), element], 800);
      close(made.pumpNm, expected.pumpNm, 0.03, `${label}: pump`);
      close(made.bw / expected.bw, 1, 0.02, `${label}: width`);
    }
  }
});

test('two arrivals of a pulse are two pumps, each judged and timed on its own', () => {
  // Arms of 1.000 and 1.001 m of fiber, 4.897 ps apart, each with a band of its own.
  const arms = [place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), ...[150, -150].map(y => place('mirror', 250, {}, y, 90)),
    place('filter', 325, { ftype: 'bandpass', center: 794, band: 10 }, -75, 45), place('filter', 325, { ftype: 'bandpass', center: 806, band: 10 }, 75, -45)];
  const fiber = (side, lengthM) => ({ id: side < 0 ? 'below' : 'above', kind: 'fiber', pts: [[360, 40], [380, 20], [460, 3], [500, 3]].map(([x, y]) => ({ x, y: y * side })), propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 10, lengthM, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const read = (params, lengths, blocked) => {
    const opo = place('crystal', 620, { convert: 'opo', transmitPump: false, signalWl: 1200, opoDepletion: 0.5, aperture: 60, ...params }), end = place('detector', 760, { aperture: 60 });
    traceScene([...arms, ...(blocked ? [place('blocker', 290, {}, 110 * blocked, 45 * blocked)] : []), opo, end], [fiber(-1, lengths[0]), fiber(1, lengths[1])]);
    const signals = probeBeamsAt(740, 0, 12).filter(beam => Math.abs(beam.wl - 1200) < 1);
    const durations = list => list.map(fs => Number(fs.toFixed(2))).sort((a, b) => a - b);
    return {
      power: signals.reduce((sum, beam) => sum + beam.power, 0), probe: durations(signals.map(beam => beam.pulse.durationFs)),
      detector: durations((detectorReading(end.id).pulse?.trains || []).filter(train => Math.abs(train.centerWavelengthNm - 1200) < 1).map(train => train.stretchedPulseWidthFs)),
    };
  };
  const long = { ...timed, signalLinewidthCm: 600 };
  for (const lengths of [[1, 1.001], [1.001, 1]]) {
    // As at 51ca05c2, before this file: nothing within 1 nm of 800, and the first arm at 795.
    for (const [params, first, second] of [[{ pumpWl: 800, pumpAcceptanceNm: 1 }, 0, 0], [{ pumpWl: 795, pumpAcceptanceNm: 1 }, 0.0607269, 0], [{ pumpWl: 800, pumpAcceptanceNm: 60, ...long }, 0.0607269, 0.0615286]]) {
      const what = `${lengths}, ${params.pumpWl} ± ${params.pumpAcceptanceNm} nm`;
      close(read(params, lengths, 1).power, first, 1e-6, `${what}: first arm`);
      close(read(params, lengths, -1).power, second, 1e-6, `${what}: second arm`);
      close(read(params, lengths).power, first + second, 1e-6, `${what}: both`);
    }
    const both = read({ pumpWl: 800, pumpAcceptanceNm: 60, ...long }, lengths);
    assert.deepEqual(both.probe, [189.57, 195.27], `${lengths}: probe`);
    assert.deepEqual(both.detector, [189.57, 195.27], `${lengths}: detector`);
  }
  // Half of a wide beam goes through glass before the splitter: each of the two
  // arrivals has both halves, which are no two pumps, and so no one duration.
  const wide = half => [place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'beam', beamWidth: 4 }, -150, 45), ...(half ? [place('glassrod', -5 - 10 * Math.SQRT1_2, { rodlen: 10, dia: 20, material: 'nsf11' }, -105 + 10 * Math.SQRT1_2, 45)] : []),
    ...arms.slice(1, 4), place('delayline', 200, { delayMm: 3 }, 100, 45)];
  for (const half of [false, true]) {
    const opo = place('crystal', 400, { convert: 'opo', transmitPump: false, pumpWl: 800, pumpAcceptanceNm: 60, signalWl: 1200, opoDepletion: 0.5, aperture: 60, ...long });
    traceScene([...wide(half), opo]);
    const fs = opoReading(opo.id).pulses.signal.outputDurationFs ?? null;
    if (half) assert.equal(fs, null, 'half the beam through glass'); else close(fs, 50, 1e-6, 'a wide beam');
  }
  // Arriving together, the two bands are one pulse with a hole in it.
  const together = read({ pumpWl: 800, pumpAcceptanceNm: 1, ...long }, [1, 1]);
  close(together.power, 0.1222555, 1e-6, 'together');
  assert.deepEqual(together.probe, [86.22], 'together: probe');
});

test('the signal of an OPO is no longer a sample of the pulse that pumped it', () => {
  // Notched, it is two bands that mix, whatever its pump came through.
  const made = optics => mixedPump(optics, pulsed(1200, 400 * (1 - Math.SQRT1_2), -400 * Math.SQRT1_2, 45));
  const opo = place('opo', 560, { signalWl: 800, opoDepletion: 0.5, outputIdler: false, linewidthMode: 'signal', signalLinewidthCm: 300 });
  const notch = place('filter', 640, { ftype: 'notch', center: 800, band: 3 }), crystal = mixer(720, { efficiency: 0.3 });
  for (const [label, optics] of [['no glass', []], ['metalens', [METALENS]]]) {
    const before = place('detector', 700, { aperture: 60 });
    traceScene([...made(optics), opo, notch, before]);
    const arriving = detectorReading(before.id).signal;
    const converted = signalAt([...made(optics), opo, notch, crystal, place('filter', 760, { ftype: 'shortpass', cutoff: 500 })], 860, []);
    close(converted / arriving, 0.58, 1e-9, `${label}: both bands mix`);
    traceScene([...made(optics), opo, crystal]);
    assert.equal(mixReading(crystal.id).state, 'oneBeam', `${label}, not notched`);
  }
  // A continuum is made by each of the samples, and is one pulse all the same.
  traceScene([...made([METALENS]), place('crystal', 560, { convert: 'sc', efficiency: 1, transmitPump: false, aperture: 40 }), crystal]);
  assert.ok(specimenIncidentBeams(crystal.id).length > 1);
  assert.equal(mixReading(crystal.id).state, 'oneBeam', 'continuum');
});

// Gratings that take a pulse apart and put it together again, and what a mark
// of the wavelength sample looks like in the name of the step: alone, after the
// order of a grating, or between the layers of one SLM.
const layer = (orders, lines = 300) => ({ type: 'grating', orders, lines });
const slm = (...layers) => [place('slm', 120, { transmissive: true, zeroOrder: false, length: 40, layers })];
const grating = (x, orders) => place('grating', x, { transmissive: true, lines: 300, orders });
const lenslet = { type: 'lensarray', n: 1, f: 1e9 };
const RECOMBINED = {
  'metalens': [place('metalens', 120, { designWavelength: 800, f: 300 })],
  'two gratings': [grating(120, '1'), grating(121, '-1')],
  'SLM': slm(layer('1'), layer('-1')),
  'SLM, zero order first': slm(layer('0'), layer('1'), layer('-1')),
  'SLM, lens first': slm(lenslet, layer('1'), layer('-1')),
  'metasurface': [{ ...slm(layer('0'), layer('1'), layer('-1'))[0], type: 'metasurface' }],
  'two SLMs': [...slm(layer('0'), layer('1')), { ...slm(layer('0'), layer('-1'))[0], id: 'second-slm', x: 125 }],
};
const PATCH = { id: 'patch', kind: 'fiber', pts: [{ x: 160, y: 0 }, { x: 180, y: 0 }], propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.0005 }, out1: { mode: 'diverge', na: 0.0005 } };

test('a pulse whose spectrum a stack of gratings took apart pumps one signal', () => {
  const c = Math.SQRT1_2, mixing = mixer(600, { efficiency: 0.2, mixEfficiency: 0.1, aperture: 60 });
  const steady = cwLine(800, 600 - 300 * c, -300 * c, 45), only = place('filter', 600 + 80 * c, { ftype: 'bandpass', center: 800, band: 20 }, 80 * c, 45);
  const end = place('detector', 600 + 160 * c, { aperture: 60 }, 160 * c, 45);
  everyPackage((name, make) => {
    for (const [label, optics] of Object.entries(RECOMBINED)) {
      for (const beams of [[], [PATCH]]) {
        const opo = make({ pumpAcceptanceNm: 60, outputIdler: false, aperture: 60 });
        traceScene([laser(), ...optics, opo, bandpass(420, 1200, 300), steady, mixing, only, end], beams);
        const signal = specimenIncidentBeams(mixing.id).filter(beam => beam.wl > 1000), where = `${name}, ${label}, ${beams.length} fiber`;
        assert.equal(signal.length, 1, `${where}: beams of the signal`);
        close(signal[0].power, label === 'metalens' ? 0.7 / 3 : 1 / 3, 1e-6, `${where}: signal`);
        // 20 % doubled and 10 % mixed with one partner, not with each sample.
        close(detectorReading(end.id).signal, 0.72, 1e-9, `${where}: what is left of the steady beam`);
      }
    }
  });
});

test('the depleted beam of an AOTF pumps one signal, though it is cut into pieces', () => {
  const a = 6 * Math.PI / 180, along = (type, d, params) => place(type, 100 + d * Math.cos(a), params, d * Math.sin(a), 6);
  const aotf = place('aotf', 100, { passband: 3, channels: [{ wl: 800, eff: 0.8 }], showDepleted: true, deflect: 6 });
  const opo = along('crystal', 200, { convert: 'opo', pumpWl: 800, pumpAcceptanceNm: 60, signalWl: 1200, opoDepletion: 0.5, transmitPump: false, aperture: 20 });
  const after = along('crystal', 400, { convert: 'shg', aperture: 20 }), before = along('detector', 200, { aperture: 20 });
  traceScene([laser(), aotf, before]);
  const pump = detectorReading(before.id).signal;
  assert.ok(pump > 0.8, `pump ${pump}`);
  traceScene([laser(), aotf, opo, along('filter', 300, { ftype: 'bandpass', center: 1200, band: 300, length: 20 }), after]);
  const signal = specimenIncidentBeams(after.id);
  assert.equal(signal.length, 1);
  close(signal[0].power, pump / 3, 1e-6, 'signal');
});

test('a filtered pulse that gratings or a deflector took apart does not mix with itself', () => {
  const benches = { ...RECOMBINED, 'deflector': [place('aod', 120, { centerDeflect: 1 })] };
  const second = mixEfficiency => mixer(300, { efficiency: 0.3, mixEfficiency, aperture: 60 }), harmonic = place('filter', 400, { ftype: 'shortpass', cutoff: 550, length: 80 });
  for (const [label, optics] of Object.entries(benches)) {
    // (A deflector also passes an undiffracted beam: too early to meet the
    // other, except where a fiber takes both.)
    for (const beams of label === 'deflector' ? [[]] : [[], [PATCH]]) {
      const doubled = mixEfficiency => {
        const end = place('detector', 500, { aperture: 100 });
        traceScene([laser(), bandpass(60, 800, 14), ...optics, second(mixEfficiency), harmonic, end], beams);
        return detectorReading(end.id).signal;
      };
      const alone = doubled(0);
      assert.ok(alone > 0.1, `${label}, ${beams.length} fiber: ${alone}`);
      close(doubled(0.4), alone, 1e-9, `${label}, ${beams.length} fiber`);
    }
  }
  // Two colours of it that a notch left are two bands, and mix as before.
  const crystal = second(0.4);
  traceScene([laser(), place('filter', 60, { ftype: 'notch', center: 800, band: 3 }), crystal]);
  assert.equal(mixReading(crystal.id).state, 'mixing');
});
