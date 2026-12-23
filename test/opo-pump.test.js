// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The pump an OPO converts, traced: one pulse is one pump, whether it arrives
// whole or as the wavelength samples dispersive glass made of it
// (docs/physics/opo-pump.md). The crystal's OPO mode and the OPO element.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, probeBeamsAt, opoReading } from '../sketch/js/raytrace.js';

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
