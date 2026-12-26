// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One laser's pulse on one path is one OPO pump, also behind glass; every other
// pump converts ray by ray (docs/physics/opo-pump.md). The crystal's OPO mode
// and the OPO element.
import { joinArm } from './fixtures/one-axis.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, probeBeamsAt, opoReading, mixReading, specimenIncidentBeams } from '../sketch/js/raytrace.js';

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
  const pumpDetector = place('detector', 145, { aperture: 40 });
  traceScene([...optics, pumpDetector]);
  const pump = detectorReading(pumpDetector.id);
  const detector = place('detector', 420, { aperture: 12 });
  traceScene([...optics, opo, detector]);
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

test('a band a filter cut is one pump of the width that is left, before or behind glass', () => {
  everyPackage((name, make) => {
    const cuts = [[bandpass(30, 806, 8)], [bandpass(30, 806, 8), rod(90)], [rod(30), bandpass(90, 806, 8)]]
      .map(optics => signalOf([laser(), ...optics], make({ pumpWl: 805, pumpAcceptanceNm: 2 })));
    for (const [i, made] of cuts.entries()) {
      close(made.state.waves.idler.wl, cuts[0].state.waves.idler.wl, 0.5, `${name} ${i}: idler, which follows the centre`);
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

test('a pulse converts all or none of its power, whatever the acceptance', () => {
  const read = pumpAcceptanceNm => signalOf([laser(), rod(60)], PACKAGES.crystal({ pumpAcceptanceNm })).signal;
  // Sample by sample 0.6690 passed at the two narrow ones: most of the pump unconverted.
  for (const acceptance of [2, 6, 25]) close(read(acceptance), 0.4608, 1e-6, `± ${acceptance} nm`);
});

test('a wide beam through a glass lens is one pump at any width', () => {
  // Its edge rays part their colours, by microns; the whole beam has one duration.
  for (const beamWidth of [2, 10, 20]) {
    for (const lens of [place('thicklens', 60), place('lensgroup', 60)]) {
      const opo = PACKAGES.crystal({ pumpAcceptanceNm: 6, aperture: 60 }), end = place('detector', 280, { aperture: 200 }), pump = place('detector', 200, { aperture: 60 });
      const optics = [laser({ beamMode: 'beam', beamWidth }), lens], label = `${lens.type}, ${beamWidth} mm`;
      traceScene([...optics, pump]);
      const seen = detectorReading(pump.id);
      traceScene([...optics, opo, end]);
      const beams = probeBeamsAt(215, 0, 10).filter(beam => Math.abs(beam.wl - 1200) < 1);
      close(detectorReading(end.id).signal, seen.signal / 2, 1e-9, label);
      assert.equal(beams.length, 1, `${label}: signals`);
    }
  }
});

test('far behind a lens the colours of a wide beam still meet', () => {
  // Up to a third of a millimetre apart where the beam is 10 cm wide.
  const opo = PACKAGES.crystal({ pumpAcceptanceNm: 60, aperture: 100 });
  opo.x = 400;
  traceScene([place('sclaser', -52, { beamMode: 'beam', beamWidth: 20, temporalMode: 'pulsed', scMin: 700, scMax: 900 }), place('thicklens', 60), opo]);
  const idlers = probeBeamsAt(415, 0, 30).filter(beam => beam.wl > 1300);
  assert.equal(idlers.length, 1);
  close(idlers[0].wl, 2400, 1e-6, 'idler');
});

test('an output is a beam of its own, with nothing of the colour that launched it', () => {
  // As it is without glass: as strong in the drawing, and dispersed from the crystal on.
  const grating = place('grating', 300, { transmissive: true, lines: 300, orders: '1' });
  const read = optics => {
    const opo = PACKAGES.crystal({ pumpAcceptanceNm: 6, aperture: 60 });
    const fills = traceScene([laser({ beamMode: 'beam', beamWidth: 4 }), ...optics, opo, place('detector', 700, { aperture: 120 })]).drawables
      .filter(d => d.type === 'poly' && Math.max(...d.pts.map(q => q.x)) > 600);
    const end = place('detector', 400, { aperture: 80 });
    traceScene([laser(), ...optics, opo, grating, end]);
    const gdd = detectorReading(end.id).pulse.trains.map(train => train.gddFs2);
    const colors = traceScene([laser(), ...optics, opo]).pulseTracks.filter(track => track.pts[0].x >= opo.x - 1).map(track => track.color);
    return { opacity: Math.max(...fills.map(d => d.opacity)), colors: [...new Set(colors)].sort(), gdd };
  };
  const bare = read([]), glass = read([rod(60)]);
  close(glass.opacity / bare.opacity, 1, 0.01, 'opacity');
  assert.deepEqual(glass.colors, bare.colors);
  assert.ok(bare.colors.length > 0);
  assert.ok(bare.gdd.some(gdd => gdd < -1000), 'the grating disperses');
  assert.deepEqual(glass.gdd.map(gdd => gdd.toFixed(3)), bare.gdd.map(gdd => gdd.toFixed(3)));
});

test('an OPO is planned with the light the OPOs before it leave', () => {
  // Converted sample by sample, a pulse loses its 788 nm part at a first OPO
  // tuned there; as one pump centred on 800 nm it passes whole, and its light
  // at 788 nm still meets a second laser's pulse at the second OPO.
  const read = (first, second) => {
    const tuned = (x, pumpWl) => place('crystal', x, { convert: 'opo', pumpWl, pumpAcceptanceNm: 1, signalWl: 1200, opoDepletion: 0.5, transmitPump: false, aperture: 20 });
    const other = place('pulsedlaser', 40, { beamMode: 'line', wavelength: 788, pulseWidthFs: 300 }, -220, 45);
    const glass = place('glassrod', 100, { rodlen: 5, dia: 20, material: 'nbk7' }, -160, 45);
    const opo = tuned(100, first);
    traceScene([laser(), rod(40), opo, other, glass, tuned(260, second)]);
    assert.equal(opoReading(opo.id)?.state, undefined, 'the first OPO takes nothing');
    return probeBeamsAt(330, 70, 5).filter(line => Math.abs(line.wl - 1200) < 1).reduce((sum, line) => sum + line.power, 0);
  };
  for (const [second, onMain] of [[788, 0.165899], [786, 0.064887]]) {
    close(read(760, second), onMain, 1e-6, `${second} nm, first OPO tuned away`);
    close(read(788, second), onMain, 1e-6, `${second} nm, first OPO tuned to a part of the pulse`);
  }
});

test('the output has the polarization of all the light that made it', () => {
  // A Faraday rotator turns each colour by its own angle.
  const continuum = place('sclaser', -52, { beamMode: 'line', temporalMode: 'pulsed', scMin: 700, scMax: 900 });
  everyPackage((name, make) => {
    for (const [source, onMain] of [[continuum, 0.031832], [laser({ pulseWidthFs: 20 }), 0.006350]]) {
      const read = (first, second, analyzer = true) => {
        const end = place('detector', 340, { aperture: 60 });
        traceScene([source, first, second, make({ pumpAcceptanceNm: 100 }), ...(analyzer ? [place('polarizer', 280, { length: 60 })] : []), end]);
        return detectorReading(end.id);
      };
      const turned = place('faraday', 130), after = read(rod(30), turned), whole = read(rod(30), turned, false);
      if (name === 'crystal') close(after.signal, onMain, 1e-6, 'behind the analyzer');
      // The same light turned before the glass cuts it says the same of itself.
      const before = read(place('faraday', 30), rod(80));
      close(after.signal, before.signal, 1e-3, `${name}: rotator on either side of the glass`);
      assert.equal(after.pulse.stretchedPulseWidthFs ?? null, null);
      assert.equal(before.pulse.stretchedPulseWidthFs ?? null, null);
      assert.ok(whole.signal > 3 * after.signal);
      // ...and carries the same warnings, on both sides of the analyzer.
      const caveats = (first, second) => [true, false].map(behind => {
        const { paths } = traceScene([source, first, second, make({ pumpAcceptanceNm: 100 }), place('polarizer', 280, { length: 60 })]);
        return paths.find(path => Math.abs(path.wl - 1200) < 10 && (path.pts.at(-1).x > 290) === behind)?.approximation;
      });
      const [behind] = caveats(rod(30), turned);
      assert.match(behind, /varies across its spectrum after a Faraday element/);
      assert.match(behind, /Spectrum past a polarizer not computed/);
      assert.deepEqual(caveats(rod(30), turned), caveats(place('faraday', 30), rod(80)));
    }
  });
});

test('a Faraday rotator leaves the output as undefined before the glass as after it', () => {
  // The analyzer passes the edge of the band 1.1 % differently from its average,
  // more than the 1 % past which no duration is given (docs/physics/faraday.md).
  // Behind the glass a part of that lies between the samples, a part inside each.
  const rotator = x => place('faraday', x, { material: 'tgg', fieldT: 0.05, lengthMm: 18 });
  everyPackage((name, make) => {
    for (const [order, optics] of [['glass, rotator', [rod(30), rotator(130)]], ['rotator, glass', [rotator(30), rod(80)]]]) {
      const { paths } = traceScene([laser(), ...optics, make({ pumpAcceptanceNm: 100 }), place('polarizer', 280, { pangle: 45, length: 60 })]);
      const signal = probeBeamsAt(320, 0, 8).find(line => Math.abs(line.wl - 1200) < 1);
      assert.equal(signal.pulse.durationFs, null, `${name}: ${order}`);
      assert.match(signal.approximation, /Spectrum past a polarizer not computed/, `${name}: ${order}`);
      const spread = Math.max(...paths.filter(path => Math.abs(path.wl - 1200) < 1).map(path => path.stateSpread || 0));
      close(spread, 0.010013, 2e-4, `${name}: ${order}, spread`);
    }
  });
});

test('a window counts its edges in, also for a centre read from the band that arrives', () => {
  // The slice a filter leaves is centred on 800 nm to rounding only.
  const read = (pumpWl, pumpAcceptanceNm) => signalOf([laser(), rod(30), bandpass(90, 800, 8)], PACKAGES.crystal({ pumpWl, pumpAcceptanceNm })).state?.state;
  for (const [pumpWl, acceptance] of [[799, 1], [801, 1], [800, 0]]) assert.equal(read(pumpWl, acceptance), 'converting', `${pumpWl} ± ${acceptance} nm`);
  for (const [pumpWl, acceptance] of [[798.999, 1], [801.001, 1], [800.001, 0]]) assert.equal(read(pumpWl, acceptance), undefined, `${pumpWl} ± ${acceptance} nm`);
});

test('the pieces a curved mirror is built from are one mirror', () => {
  // A wide beam lands on many of the flat pieces of a parabola.
  const optics = [laser({ beamMode: 'beam', beamWidth: 12 }), rod(60), place('oap', 200, { f: 100, length: 50 }, 0, 170)];
  const turn = 163.2, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
  const at = (type, d, params) => place(type, 200 + c * d, params, s * d, turn);
  const read = elements => {
    const end = at('detector', 160, { aperture: 40 });
    traceScene([...optics, ...elements, end]);
    return detectorReading(end.id).signal;
  };
  const arriving = read([]);
  assert.ok(arriving > 0.8);
  close(read([at('crystal', 80, { convert: 'opo', transmitPump: false, pumpWl: 800, pumpAcceptanceNm: 6, signalWl: 1200, opoDepletion: 0.5, aperture: 30 })]), arriving / 2, 1e-9, 'half converts');
});

test('the harmonic of a pulse is one pump behind glass', () => {
  const shg = place('crystal', 100, { convert: 'shg', efficiency: 0.4, transmitPump: false, aperture: 20 });
  const read = (optics, pumpWl = 400) => signalOf([laser(), ...optics], PACKAGES.crystal({ ...timed, pumpWl, pumpAcceptanceNm: 1, signalWl: 1200, outputPhase: 'unknown' }));
  const whole = read([shg]);
  for (const [label, optics] of [['before the crystal', [rod(60), shg]], ['after it', [shg, rod(120)]]]) {
    const made = read(optics);
    close(made.signal / made.pump.signal, 0.5, 1e-9, `${label}: share`);
    close(made.state.waves.idler.bw / whole.state.waves.idler.bw, 1, 0.001, `${label}: idler width`);
    // (A probe names the strongest beam, here the idler.)
    for (const [where, fs] of [['panel', made.panelFs], ['detector', made.detectorFs]]) close(fs, Math.max(made.pumpFs, 49.0337), 1e-3, `${label}, ${where}`);
  }
  assert.equal(read([rod(60), shg], 402).state, null, 'outside the window');
});

test('where a detector reads no duration, none is set', () => {
  // Behind a Faraday rotator the colours point different ways: no one pulse.
  const rotator = place('faraday', 100);
  everyPackage((name, make) => {
    const made = signalOf([laser({ pulseWidthFs: 20 }), rod(60), rotator], make({ ...timed, outputPhase: 'unknown' }));
    assert.equal(made.pumpFs, null, `${name}: at the crystal`);
    noDuration(made, name);
    close(made.signal / made.pump.signal, CONVERTED[name], 1e-9, `${name}: converted all the same`);
    // An output at its transform limit does not ask for the pump's.
    agree(signalOf([laser({ pulseWidthFs: 20 }), rod(60), rotator], make({ ...timed, outputPhase: 'transformLimited' })), 49.0337, 1e-3, name);
  });
});

test('a pulsed continuum behind glass is one pump of its whole band', () => {
  const source = place('sclaser', -52, { beamMode: 'line', temporalMode: 'pulsed', scMin: 700, scMax: 900 });
  everyPackage((name, make) => {
    const made = signalOf([source, rod(60)], make({ ...timed, outputPhase: 'unknown' })), whole = signalOf([source], make({ ...timed, outputPhase: 'unknown' }));
    close(made.signal / made.pump.signal, CONVERTED[name], 1e-9, `${name}: share`);
    close(made.state.waves.idler.bw / whole.state.waves.idler.bw, 1, 0.001, `${name}: idler width`);
    agree(made, made.pumpFs, 1e-3, name);
    assert.ok(made.pumpFs > 1.5 * whole.pumpFs, 'the glass stretches it');
  });
});

test('a pulse whose colours a prism has sent apart is one pump only where they still meet', () => {
  const prism = place('prism', 100), pulse = laser();
  const paths = traceScene([pulse, prism]).paths.filter(path => path.pts.length > 2).map(path => path.pts.slice(-2));
  const [from, to] = paths[Math.floor(paths.length / 2)], length = Math.hypot(to.x - from.x, to.y - from.y);
  const u = { x: (to.x - from.x) / length, y: (to.y - from.y) / length }, turn = Math.atan2(u.y, u.x) * 180 / Math.PI;
  const idlers = distance => {
    const at = (type, d, params) => place(type, from.x + u.x * d, params, from.y + u.y * d, turn);
    const end = at('detector', distance + 60, { aperture: 80 });
    traceScene([pulse, prism, at('crystal', distance, { convert: 'opo', pumpWl: 800, pumpAcceptanceNm: 25, signalWl: 1200, opoDepletion: 0.5, transmitPump: false, aperture: 80 }), end]);
    return new Set(probeBeamsAt(from.x + u.x * (distance + 10), from.y + u.y * (distance + 10), 8).map(beam => beam.wl).filter(wl => wl > 1300).map(wl => wl.toFixed(3))).size;
  };
  assert.equal(idlers(15), 1, 'just behind the prism');
  assert.equal(idlers(300), 5, 'each colour on its own');
});

// ---- What is not one laser's pulse on one path converts ray by ray ----
const cw = (wavelength, x, y = 0, rot = 0) => place('cwlaser', x, { wavelength, beamMode: 'line' }, y, rot);
const pulsed = (wavelength, x, y = 0, rot = 0, params = {}) => place('pulsedlaser', x, { wavelength, pulseWidthFs: 50, beamMode: 'line', ...params }, y, rot);
const lensAt = (wavelength, x, y = 0, rot = 0) => place('metalens', x, { designWavelength: wavelength, f: 300 }, y, rot);
const mixer = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0.2, mixEfficiency: 0.4, transmitPump: true, aperture: 60, ...params });
const opoAt = (x, params = {}) => place('crystal', x, { convert: 'opo', pumpWl: 800, pumpAcceptanceNm: 60, signalWl: 1200, opoDepletion: 0.5, transmitPump: false, aperture: 60, ...params });
const fiber = (id, pts, params = {}) => ({ id, kind: 'fiber', pts: pts.map(([x, y]) => ({ x, y })), propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 10, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 }, ...params });
const flint = (x, y = 0, rot = 0, rodlen = 20) => place('glassrod', x, { rodlen, dia: 20, material: 'nsf11' }, y, rot);
// One laser on two arms, 45° up and down, that meet again at `x` + 300.
const arms = x => [pulsed(800, x, -150, 45), place('bs', x + 150, { ratio: 0.5 }, 0, 45), ...[150, -150].map(y => place('mirror', x + 300, {}, y, 90))];
const aom = (x, y = 0, rot = 0, params = {}) => place('aom', x, { modulate: true, modFreqMHz: 20, modShape: 'square', chopDuty: 0.25, phaseNs: 0, eff: 1, deflect: 0, ...params }, y, rot);
const c = Math.SQRT1_2;
// A pulse at 900 nm and one at 1200 nm, whose sum near 514 nm pumps the OPO.
const mixedPump = (lens, other, sideOptics = []) => [pulsed(900, 0), ...lens, ...joinArm([pulsed(1200, 0, 0, 0, other), ...sideOptics], { at: 360, cutoff: 1050 }), mixer(400, { efficiency: 0 }), bandpass(460, 514, 60)];
const long = { linewidthMode: 'signal', signalLinewidthCm: 600, outputPhase: 'positiveChirp', durationFactor: 1 };
const mixedOpo = more => opoAt(660, { pumpWl: 514.3, signalWl: 800, ...more });
const banded = [bandpass(0, 794, 10), bandpass(0, 806, 10)].map((filter, i) => Object.assign(filter, { x: 325, y: i ? 75 : -75, rot: i ? -45 : 45 }));
const toFibers = side => [[360, 40], [380, 20], [460, 3], [500, 3]].map(([x, y]) => [x, y * side]);
const depleted = 6 * Math.PI / 180;

// name: [elements, beams, where the reading is taken]. The numbers are those of
// 22585d9c, before this file: the power at the detector, then each beam a probe
// in front of it lists as "wavelength power duration".
// Four with a mixing crystal have changed since: the colours that glass or a
// metalens splits a pulse into ask the other beam for its share once, together,
// where each used to ask for all of it (test/mixing-split-pulse.test.js).
// Their two beams now share one axis, as they have to: the powers are the same, and
// what is left of the second laser reaches the detector too.
const AS_BEFORE = {
  'two arms, each through flint and a fiber, a gate on one': [() => [[...arms(-50), ...[-1, 1].map(side => flint(300, 100 * side, -45 * side)), aom(325, 75, -45), opoAt(620)], [fiber('below', toFibers(-1)), fiber('above', toFibers(1))], 900], ['0.288000', '1200.00 0.000406 50.00', '1200.00 0.000431 50.00', '1200.00 0.008131 50.00', '1200.00 0.008378 50.00', '1200.00 0.021053 50.00', '1200.00 0.153600 50.00', '2196.32 0.000222 50.00', '2196.32 0.000888 50.00', '2295.20 0.004251 50.00', '2295.20 0.017004 50.00', '2400.00 0.010527 50.00', '2400.00 0.042106 50.00', '2511.28 0.004004 50.00', '2511.28 0.016014 50.00', '2629.66 0.000197 50.00', '2629.66 0.000787 50.00']],
  'two arms of a band each, both through a fiber': [() => [[...arms(-50), ...banded, opoAt(620, { pumpWl: 795, pumpAcceptanceNm: 1 })], [fiber('below', toFibers(-1), { lengthM: 1 }), fiber('above', toFibers(1), { lengthM: 1.001 })], 760], ['0.275075', '1200.00 0.060727 109.73', '2353.40 0.030965 77.59', '805.25 0.183383 195.27']],
  'two arms of a band each, one of them through a fiber': [() => [[...arms(-50), ...banded, opoAt(400, { ...long })], [fiber('above', [[360, 40], [380, 20], [260, 0], [300, 0]], { lengthM: 1 })], 456, { y: 28, end: { aperture: 80 }, probeX: 412, probeY: 6, reach: 10 }], ['0.183383', '1200.00 0.060727 50.00', '1200.00 0.061529 50.00', '2353.40 0.030965 50.00', '2447.84 0.030163 50.00']],
  'the same, with an acceptance neither arm is in': [() => [[...arms(-50), ...banded, opoAt(400, { pumpAcceptanceNm: 1 })], [fiber('above', [[360, 40], [380, 20], [260, 0], [300, 0]], { lengthM: 1 })], 456, { y: 28, end: { aperture: 80 } }], ['0.366766', '805.25 0.183383 195.27']],
  'two arms through glass that meet at the crystal': [() => [[...arms(-50), ...[-1, 1].map(side => flint(300, 100 * side, -45 * side)), opoAt(400, { pumpAcceptanceNm: 6 })], [], 500], ['0.668961']],
  'two lasers of one colour': [() => [[pulsed(800, 100, -150, 45), pulsed(800, 100, 150, -45), ...[-1, 1].map(side => flint(150, 100 * side, -45 * side)), opoAt(250, { pumpAcceptanceNm: 6 })], [], 350], ['1.337923']],
  'both outputs of an AOTF on one crystal': [() => [[laser(), place('aotf', 100, { passband: 3, channels: [{ wl: 800, eff: 0.8 }], showDepleted: true, deflect: 6 }), opoAt(300), bandpass(340, 1200, 300)], [], 500, { end: { aperture: 10 } }], ['0.042571', '1200.00 0.042571 317.26']],
  'the output of an AOTF at 6° alone': [() => [[laser(), place('aotf', 100, { passband: 3, channels: [{ wl: 800, eff: 0.8 }], showDepleted: true, deflect: 6 }), opoAt(300)], [], 100 + 400 * Math.cos(depleted), { y: 400 * Math.sin(depleted), end: { aperture: 10 }, probeX: 100 + 390 * Math.cos(depleted), probeY: 390 * Math.sin(depleted) }], ['0.436144', '1200.00 0.033051 246.34', '1200.00 0.034204 263.83', '1200.00 0.223507 47.28', '2280.66 0.017390 174.19', '2400.00 0.111753 33.43', '2527.81 0.016237 186.56']],
  'two layers of an SLM, then a fiber': [() => [[laser(), place('slm', 120, { transmissive: true, zeroOrder: false, length: 40, layers: [{ type: 'grating', orders: '1', lines: 300 }, { type: 'grating', orders: '-1', lines: 300 }] }), opoAt(260)], [fiber('patch', [[160, 0], [180, 0]], { inputNA: 0.9, width: 20 })], 400], ['0.500000', '1200.00 0.333333 50.00', '2196.32 0.001926 50.00', '2295.20 0.036902 50.00', '2400.00 0.091377 50.00', '2511.28 0.034754 50.00', '2629.66 0.001708 50.00']],
  'a pulse behind glass and a fiber': [() => [[laser(), rod(60), opoAt(260, { pumpAcceptanceNm: 6 })], [fiber('patch', [[120, 0], [160, 0]], { inputNA: 0.9, width: 20 })], 400], ['0.668961', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '776.01 0.010048 51.67', '788.01 0.198113 51.59', '811.99 0.198113 51.44', '823.99 0.010048 51.36']],
  'a pump that returns': [() => [[laser(), rod(60), opoAt(200, { pumpAcceptanceNm: 6, transmitPump: true }), place('mirror', 300)], [], 600, { probeX: 250 }], ['0.000000', '1200.00 0.336852 50.00', '2400.00 0.168426 50.00', '800.00 1.337923 51.51']],
  'a gated pump': [() => [[laser(), rod(60), aom(120), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.167240', '1200.00 0.042106 50.00', '2400.00 0.021053 50.00', '800.00 0.104081 -']],
  'a metalens': [() => [[laser(), lensAt(800, 60), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.508109', '1200.00 0.127928 50.00', '2400.00 0.063964 50.00', '776.01 0.007632 50.00', '788.01 0.150477 50.00', '811.99 0.150477 50.00', '823.99 0.007632 50.00']],
  "a grating's order": [() => [[laser(), rod(30), place('grating', 60, { transmissive: true, lines: 300, orders: '0' }), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.668961', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '800.00 0.416323 -']],
  'a notch in the band': [() => [[laser(), rod(30), place('filter', 60, { ftype: 'notch', center: 800, band: 4 }), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.577696', '1200.00 0.107583 50.00', '2400.00 0.053791 50.00', '800.00 0.416323 41.43']],
  'an etalon': [() => [[laser(), rod(30), place('etalon', 60), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.022772', '790.04 0.022772 -']],
  'half a beam through glass': [() => [[laser({ beamMode: 'beam', beamWidth: 4 }), flint(60, 10.01, 0, 50), opoAt(200, { ...timed, pumpAcceptanceNm: 6 })], [], 300], ['0.581101', '1200.00 0.080844 50.00', '1200.00 0.173333 50.00', '2400.00 0.040422 50.00', '2400.00 0.086667 50.00', '800.00 0.199835 -']],
  'the signal of another OPO, behind glass': [() => [[laser(), opoAt(60), rod(120), opoAt(200, { pumpWl: 1200, signalWl: 2000 })], [], 300], ['0.307200', '2000.00 0.092180 50.00', '2404.21 0.153600 85.39', '3001.65 0.061420 50.00']],
  'the residual of a doubling crystal': [() => [[laser(), rod(30), mixer(80), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.719489', '1200.00 0.134741 50.00', '2400.00 0.067370 50.00', '399.99 0.184320 36.42', '800.00 0.333058 -']],
  'a sum frequency, one input behind a metalens': [() => [[...mixedPump([lensAt(900, 100)], { pulseWidthFs: 1000 }), mixedOpo({ pumpAcceptanceNm: 6 })], [], 860], ['0.347414', '1401.53 0.026559 706.69', '1440.00 0.066575 706.69', '1479.26 0.025654 706.69', '504.23 0.007414 49.94', '524.06 0.007414 49.94', '800.00 0.213799 999.41']],
  'a sum frequency, both inputs behind metalenses, one filtered': [() => [[...mixedPump([lensAt(900, 100)], {}, [lensAt(1200, 152.5), bandpass(279.8, 1227, 12)]), mixedOpo({ pumpWl: 519, pumpAcceptanceNm: 1 })], [], 860], ['0.246934', '1479.04 0.032735 35.36', '508.93 0.003709 35.36', '514.09 0.073130 35.36', '524.20 0.073130 35.36', '529.14 0.003709 35.36', '800.00 0.060521 35.36']],
  'a filtered sum frequency': [() => [[...mixedPump([lensAt(900, 100)]), bandpass(500, 514.3, 3), mixedOpo({ pumpAcceptanceNm: 25 })], [], 860], ['0.083355', '1431.60 0.000003 349.38', '1437.40 0.003076 163.84', '1440.10 0.023348 91.71', '1442.60 0.003332 150.91', '1445.98 0.000009 294.09', '800.00 0.000005 494.10', '800.00 0.000016 415.91', '800.00 0.005528 231.70', '800.00 0.006008 213.42', '800.00 0.042029 129.70']],
  'the harmonic from a crystal that also mixes': [() => [[laser(), rod(30), ...joinArm([cw(1064, 0)], { at: 100, cutoff: 930 }), mixer(150), opoAt(260, { pumpWl: 400, pumpAcceptanceNm: 1, signalWl: 700 })], [], 400, { end: { aperture: 20 } }], ['1.871072', '1064.00 0.480000 -', '399.96 0.083265 -', '456.64 0.614912 51.51', '532.00 0.200000 -', '700.00 0.028873 35.36', '800.00 0.442368 51.51', '933.33 0.021655 35.36']],
  'two arms of a plate that leave 10° apart': [() => [[laser(), rod(20), place('bs', 100, { ratio: 0.5, length: 100 }, 0, 40), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300, { end: { aperture: 100 } }], ['0.668961', '1200.00 0.084213 50.00', '2400.00 0.042106 50.00', '800.00 0.208161 -']],
  'two parts of a beam, each through another lens of a telescope': [() => [[laser({ beamMode: 'beam', beamWidth: 8 }), rod(20), place('telescope', 100, { f1: 50, f2: 50, dia: 12.7 }, 0, 7), opoAt(200, { pumpAcceptanceNm: 5 })], [], 260, { end: { aperture: 90 } }], ['0.668961', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '800.00 0.416323 -']],
  'the same through two separate lenses': [() => [[laser({ beamMode: 'beam', beamWidth: 8 }), rod(20), ...[-1, 1].map(s => place('lens', 100 + 50 * s * Math.cos(7 * Math.PI / 180), { f: 50, dia: 12.7 }, 50 * s * Math.sin(7 * Math.PI / 180), 7)), opoAt(200, { pumpAcceptanceNm: 5 })], [], 260, { end: { aperture: 90 } }], ['0.668961', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '800.00 0.416323 -']],
  'a pulse whose polarization is switched': [() => [[laser(), flint(60), place('eom', 100, { modulate: true, driveMode: 'switching', switchFreqMHz: 20, switchDuty: 0.25 }), opoAt(200, { ...timed, pumpAcceptanceNm: 5 })], [], 300], ['0.668961', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '800.00 0.416323 -']],
  'the same, with an analyzer behind the crystal': [() => [[laser(), flint(60), place('eom', 100, { modulate: true, driveMode: 'switching', switchFreqMHz: 20, switchDuty: 0.25 }), opoAt(200, { ...timed, pumpAcceptanceNm: 5 }), place('polarizer', 230, { length: 60 })], [], 300], ['0.501721', '1200.00 0.126319 50.00', '2400.00 0.063160 50.00', '800.00 0.312242 -']],
  // Alone, the pulse passes as one pump and a part of it returns; with that part
  // returning it is no pump, and the part is converted on its first way.
  'a pump that would return only if it were one': [() => [[laser(), rod(60), opoAt(200, { pumpWl: 788, pumpAcceptanceNm: 3 }), bandpass(260, 788, 4), place('mirror', 330)], [], 600, { probeX: 230 }], ['0.000000', '800.00 0.921600 51.51']],
  'a specimen after the glass': [() => [[laser(), rod(20), place('sample', 100, { transmitExc: true }, 0, 90), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.535169', '1200.00 0.134741 50.00', '2400.00 0.067370 50.00', '800.00 0.333058 -']],
  'two halves of the band that a dichroic parts and a lens brings together': [() => [[laser(), rod(20), place('dichroic', 100, { dtype: 'longpass', cutoff: 794, length: 100 }, 0, 85), place('lens', 200, { f: 50, dia: 60 }), opoAt(300, { pumpAcceptanceNm: 25 })], [], 400, { end: { aperture: 100 } }], ['0.460800', '1200.00 0.068262 50.00', '1200.00 0.238938 50.00', '2290.29 0.035766 50.00', '2433.31 0.117834 50.00']],
  'an optic that weakens part of the band': [() => [[laser(), rod(20), place('dichroic', 100, { dtype: 'notch', center: 788, band: 10, bandRefl: 50 }), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.588609', '1200.00 0.168426 50.00', '2400.00 0.084213 50.00', '802.47 0.335970 41.47']],
  'another laser in the band the pulse was cut from': [() => [[laser(), rod(20), bandpass(60, 796, 8), cw(812, 100, -100, 45), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['1.189240', '1200.00 0.084213 50.00', '2400.00 0.042106 50.00', '793.04 0.062920 925.72']],
  'a filter and no glass, with a set duration': [() => [[laser(), bandpass(60, 800, 6), opoAt(200, { ...timed, pumpAcceptanceNm: 6 })], [], 300], ['0.146630', '1200.00 0.097753 50.00', '2400.00 0.048877 50.00']],
  'a steady laser with a bandwidth': [() => [[place('cwlaser', 0, { wavelength: 800, beamMode: 'line', bandwidth: 20 }), rod(60), opoAt(200, { pumpAcceptanceNm: 6 })], [], 300], ['0.460800', '1200.00 0.307200 -', '2400.00 0.153600 -']],
};
function lineUp([elements, beams = [], x, params = {}]) {
  const end = place('detector', x, { aperture: 400, ...params.end }, params.y || 0, params.rot || 0);
  traceScene([...elements, end], beams);
  const beamsAt = probeBeamsAt(params.probeX ?? x - 10, params.probeY ?? 0, params.reach ?? 30);
  const line = beam => `${beam.wl.toFixed(2)} ${beam.power.toFixed(6)} ${beam.pulse?.durationFs?.toFixed(2) ?? '-'}`;
  return [(detectorReading(end.id)?.signal ?? 0).toFixed(6), ...beamsAt.map(line).sort()];
}
for (const [name, [bench, expected]] of Object.entries(AS_BEFORE)) {
  test(`reads as before: ${name}`, () => assert.deepEqual(lineUp(bench()), expected));
}
