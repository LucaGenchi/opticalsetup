// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement } from '../sketch/js/elements.js';
import '../sketch/js/detector-instruments.js';
import { detectorReading, traceScene } from '../sketch/js/raytrace.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';

// A beam-mode source launches 25 samples, each carrying 1/25 of its power,
// and each couples into a fiber on its own. The fiber relaunched only the
// first coupling of each emission, so a 100 mW beam delivered 4 mW past the
// fiber. Every coupling merged into one emission now brings its power.

const close = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-12, `${what}: ${actual} vs ${expected}`);

const cable = (overrides = {}) => ({
  id: 'fb', kind: 'fiber', pts: [{ x: 400, y: 10 }, { x: 600, y: 10 }], width: 20,
  propagate: true, lossDbPerM: 0, outMode: 'diverge', na: 0.01, ...overrides,
});

function laser(y, avgPowerW, beamMode = 'beam', beamWidth = 4) {
  const source = createElement('cwlaser', 0, y);
  Object.assign(source.params, { avgPowerW, beamMode, beamWidth });
  return source;
}

function meter() {
  const m = createElement('powermeter', 800, 10);
  m.params.aperture = 100;
  return m;
}

// Drawn light past the fiber's output end.
const relaunched = drawables => drawables.filter(d => (d.pts || []).some(p => p.x > 601));

test('a beam-mode source into a fiber delivers all of its coupled power', () => {
  for (const beamMode of ['beam', 'line']) {
    const source = laser(10, 0.1, beamMode), m = meter();
    const elements = [source, m];
    traceScene(elements, [cable()]);
    const reading = enhancedReading(m, elements);
    close(reading.detectedPowerW, 0.1, `${beamMode} mode, lossless fiber`);
    assert.deepEqual(reading.sourceFractions.map(f => f.sourceId), [source.id]);
  }
});

test('the fiber loss applies once to the merged power, the same in either beam mode', () => {
  // 200 mm at 10 dB/m is 2 dB.
  for (const beamMode of ['beam', 'line']) {
    const m = meter(), elements = [laser(10, 0.1, beamMode), m];
    traceScene(elements, [cable({ lossDbPerM: 10 })]);
    close(enhancedReading(m, elements).detectedPowerW, 0.1 * 10 ** -0.2, `${beamMode} mode, 2 dB`);
  }
});

test('a beam-mode relaunch is drawn once, like a line-mode one', () => {
  // Merging the 25 couplings sums their power into one emission; it does not
  // relaunch 25 bundles on top of each other.
  const counts = ['line', 'beam'].map(beamMode => {
    const { drawables } = traceScene([laser(10, 0.1, beamMode), meter()], [cable()]);
    return relaunched(drawables).length;
  });
  assert.ok(counts[0] > 0, 'the line-mode relaunch is drawn');
  assert.equal(counts[1], counts[0]);
});

test('two sources into one fiber are still delivered and attributed separately', () => {
  const strong = laser(6, 0.1, 'beam', 2), weaker = laser(14, 0.05, 'beam', 2), m = meter();
  const elements = [strong, weaker, m];
  traceScene(elements, [cable()]);
  const reading = enhancedReading(m, elements);
  close(reading.detectedPowerW, 0.15, 'both sources');
  const fractions = new Map(reading.sourceFractions.map(f => [f.sourceId, f.fraction]));
  assert.equal(fractions.size, 2);
  close(fractions.get(strong.id), 1, 'all of the strong source');
  close(fractions.get(weaker.id), 1, 'all of the weaker source');
});

test('weak beam-mode light through a fiber is drawn and relaunched at its full power', () => {
  // A 1 % ND puts every sample below 2 % of the source. Since #193 weak light
  // is drawn and traced like any other, so all 25 samples couple, merge into
  // one emission, and the relaunched beam is drawn past the fiber.
  const filter = createElement('filter', 200, 10);
  Object.assign(filter.params, { ftype: 'nd', trans: 0.01 });
  const lens = createElement('lens', 300, 10);
  lens.params.aperture = 10;
  const m = meter(), elements = [laser(10, 0.1), filter, lens, m];
  const { drawables } = traceScene(elements, [cable()]);
  const reading = enhancedReading(m, elements);
  close(reading.detectedPowerW, 0.001, 'behind a 1 % ND');
  assert.equal(reading.weakLightIncomplete, undefined);
  assert.ok(relaunched(drawables).length > 0, 'the relaunched weak beam is drawn past the fiber');
});

// Andrea's reproductions on 82ee048: an emission carried the first coupling's
// state for all the power merged into it. Couplings that disagree on
// polarization, spectrum or dispersion now relaunch as separate emissions,
// each with its own power, so the fiber changes none of the readings below.
const part = (type, x, y, params) => {
  const element = createElement(type, x, y);
  Object.assign(element.params, params);
  return element;
};

test('a fiber keeps the polarization of each part of a beam it merges', () => {
  // A half-wave plate at 45° on one half of a 4 mm beam turns that half's
  // polarization by 90°; an analyzer at 0° after the fiber passes the rest.
  for (const plateY of [11, 9]) {
    const readThrough = withFiber => {
      const m = meter();
      const elements = [laser(10, 0.1), part('hwp', 200, plateY, { a: 45, length: 2 }),
        part('polarizer', 700, 10, { pangle: 0, length: 40 }), m];
      traceScene(elements, withFiber ? [cable()] : []);
      return enhancedReading(m, elements)?.detectedPowerW ?? 0;
    };
    const direct = readThrough(false);
    assert.ok(direct > 0.03 && direct < 0.07, `plate at y=${plateY}: about half passes the analyzer (${direct})`);
    close(readThrough(true), direct, `plate at y=${plateY}: the fiber changes nothing`);
  }
});

test('a fiber keeps the dispersion of each part of a beam it merges', () => {
  // A compressor adding +10 000 fs² to part of a 12 mm, 100 fs beam: the
  // arriving paths disagree, so no single duration exists, with or without
  // the fiber -- it must not come out as a clean transform-limited pulse.
  for (const withFiber of [false, true]) {
    const source = createElement('pulsedlaser', 0, 10);
    Object.assign(source.params, { avgPowerW: 0.1, beamMode: 'beam', beamWidth: 12, pulseWidthFs: 100, transformLimited: true });
    const detector = part('detector', 800, 10, { aperture: 100 });
    traceScene([source, part('pulsecompressor', 200, 13, { gddFs2: 10000, aperture: 6 }), detector], withFiber ? [cable()] : []);
    const reading = detectorReading(detector.id);
    close(reading.signal, 1, `${withFiber ? 'with' : 'without'} the fiber: all the power arrives`);
    assert.equal(reading.pulse.stretchedPulseWidthFs, null, `${withFiber ? 'with' : 'without'} the fiber: no single duration`);
    assert.match(reading.pulse.dispersionModel, /different dispersion/);
  }
});

test('light a fiber merges is followed as its strongest part, not as the first to arrive', () => {
  // The second crystal makes 198.03 nm twice: as the sum of 266 and 775 nm, and,
  // with its doubling at 0 %, as a harmonic of 396.06 nm that carries nothing.
  const at = (type, x, params) => { const el = createElement(type, x, 0); Object.assign(el.params, params); return el; };
  const crystal = (x, efficiency) => at('crystal', x, { convert: 'shg', efficiency, mixEfficiency: 0.4, aperture: 60 });
  const relay = { id: 'relay', kind: 'fiber', pts: [{ x: 200, y: 0 }, { x: 240, y: 0 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 4, out0: { mode: 'diverge', na: 0.001 }, out1: { mode: 'diverge', na: 0.001 } };
  const read = filter => {
    const detector = at('detector', 400, { aperture: 60 });
    traceScene([at('cwlaser', -52, { beamMode: 'line', wavelength: 532 }), at('cwlaser', -52, { beamMode: 'line', wavelength: 1550 }), crystal(60, 0.2), crystal(120, 0), ...filter, detector], [relay]);
    return detectorReading(detector.id)?.signal ?? 0;
  };
  const clear = read([at('filter', 300, { ftype: 'longpass', cutoff: 100, length: 40 })]);
  assert.ok(Math.abs(clear - read([])) < 1e-9, `a clear filter behind the fiber: ${clear} of ${read([])}`);
  assert.ok(read([at('filter', 300, { ftype: 'bandpass', center: 198.03, band: 4, length: 40 })]) > 0.05, 'the 198 nm line goes on');
});

test('two lines closer than a nanometre stay two behind a fiber', () => {
  // 1000 nm mixes with 1499 and 1501 nm to 599.84 and 600.16 nm; only the first
  // of these passes a 600 nm shortpass, in whatever order the lasers stand.
  const at = (type, x, params) => { const el = createElement(type, x, 0); Object.assign(el.params, params); return el; };
  const tip = { mode: 'diverge', na: 0.001 };
  const link = argon => ({ id: 'relay', kind: 'fiber', pts: [{ x: 200, y: 0 }, { x: 240, y: 0 }], propagate: true, inputNA: 0.4, lossDbPerM: 0, width: 4, out0: tip, out1: tip, ...(argon ? { fiberModel: 'argon', lengthM: 0.001, lossModel: 'manual' } : {}) });
  for (const wls of [[1000, 1499, 1501], [1501, 1000, 1499]]) {
    const read = beams => {
      const detector = at('detector', 400, { aperture: 60 });
      traceScene([...wls.map(wavelength => at('cwlaser', -52, { beamMode: 'line', wavelength })), at('crystal', 60, { convert: 'shg', efficiency: 0.2, mixEfficiency: 0.4, transmitPump: true, aperture: 60 }),
        at('filter', 300, { ftype: 'shortpass', cutoff: 600, length: 40 }), detector], beams);
      return detectorReading(detector.id).signal;
    };
    const direct = read([]);
    for (const argon of [false, true]) assert.ok(Math.abs(read([link(argon)]) - direct) < 1e-9, `${wls}, ${argon ? 'capillary' : 'fiber'}: ${read([link(argon)])} of ${direct}`);
  }
});
