// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Light that two beams make together is made only where both of them are: at a
// mixing crystal, in a specimen and in an OPA. How much of them that is
// (sketch/js/beam-overlap.js) is checked against validation/reference/beam_overlap.py.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { channelWarning, createElement, opaPortLocal, mixStateText, newSampleChannel, registry, specimenTimingReadout, specimenTimingText } from '../sketch/js/elements.js';
import { MIXING_LENGTH_MM, overlapInSpace } from '../sketch/js/beam-overlap.js';
import { detectorReading, mixReading, opaReading, specimenIncidentBeams, specimenTimingReading, traceScene } from '../sketch/js/raytrace.js';
import { joinArm } from './fixtures/one-axis.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const signal = el => detectorReading(el.id)?.signal ?? 0;
const cw = (wavelength, y = 0, params = {}, x = 0, rot = 0) => place('cwlaser', x, { wavelength, beamMode: 'line', avgPowerW: 1, ...params }, y, rot);
const crystal = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 80, ...params });
const only = (x, center, band = 20) => place('filter', x, { ftype: 'bandpass', center, band, length: 200 });
// What two beams make in a crystal at x = 300, and what leaves it in all.
const mixed = (lasers, more = {}) => {
  const at = crystal(300, more), end = place('detector', 600, { aperture: 160 });
  traceScene([...lasers, at, end]);
  const all = signal(end), reading = mixReading(at.id);
  traceScene([...lasers, at, only(450, 450.3), end]);
  return { all, made: signal(end), reading, text: mixStateText(reading) };
};

test('two beams side by side on one crystal make nothing', () => {
  for (const params of [{}, { beamMode: 'beam', beamWidth: 3 }]) {
    const { all, made, reading, text } = mixed([cw(800, -6, params), cw(1030, 6, params)]);
    assert.equal(made, 0);
    close(all, 2, 1e-9, 'all of it goes on');
    assert.equal(reading.state, 'apart');
    close(reading.apartMm, 12, 1e-9, 'distance');
    assert.match(text, /the two beams do not meet, they pass 12 mm apart in the crystal/);
  }
});

test('a beam moved across the other makes less and less, as two Gaussian beams do', () => {
  const full = mixed([cw(800), cw(1030)]).made;
  close(full, 0.8, 1e-9, 'on one axis');
  // A simple line counts as 1 mm wide; a sized beam is as wide as it is drawn.
  for (const [params, radius] of [[{}, 0.5], [{ beamMode: 'beam', beamWidth: 3 }, 1.5]]) {
    let last = Infinity;
    for (const distance of [0, 0.2, 0.5, 1]) {
      const { all, made, reading, text } = mixed([cw(800, 0, params), cw(1030, distance * radius, params)]), share = Math.exp(-(distance ** 2));
      close(reading.space, share, 1e-9, `${distance} radii`);
      close(made, full * share, 1e-9, `${distance} radii, made`);
      close(all, 2, 1e-9, 'power');
      assert.ok(made < last); last = made;
      if (distance) assert.match(text, /% overlap in space/); else assert.doesNotMatch(text, /in space/);
    }
  }
  // A thin beam inside a wide one is all where the wide one is.
  close(mixed([cw(800), cw(1030, 0, { beamMode: 'beam', beamWidth: 3 })]).made, full, 1e-9, 'thin in wide');
});

test('beams that cross count where they cross, anywhere inside the drawn crystal', () => {
  // A lens brings two parallel beams together 100 mm behind it.
  const bench = x => {
    const at = crystal(x);
    traceScene([cw(800, -10), cw(1030, 10), place('lens', 200, { f: 100, dia: 50 }), at]);
    return mixReading(at.id);
  };
  const angle = 2 * Math.atan(0.1), expected = overlapInSpace({ xMm: 0, angleRad: angle / 2, radiusMm: () => 0.5 }, { xMm: 0, angleRad: -angle / 2, radiusMm: () => 0.5 }).factor;
  for (const x of [300, 290, 310]) {
    const reading = bench(x);
    assert.equal(reading.state, 'mixing', `${x}`);
    close(reading.space, expected, 1e-9, `crystal at ${x} mm`);
    close(reading.angleDeg, angle * 180 / Math.PI, 1e-6, 'angle');
  }
  assert.ok(expected > 0.9 && expected < 1);
  for (const x of [260, 340]) assert.equal(bench(x).state, 'apart', `${x}`);
  assert.equal(MIXING_LENGTH_MM, 2);
});

test('beams that run against each other mix no colours, but do transfer by stimulated Raman', () => {
  const facing = [cw(800), cw(1030, 0, {}, 600, 180)];
  const at = crystal(300);
  traceScene([...facing, at]);
  assert.equal(mixReading(at.id).state, 'opposite');
  assert.match(mixStateText(mixReading(at.id)), /run against each other/);
  const specimen = kind => {
    const sample = place('sample', 300, { aperture: 40, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel(kind), transferEff: 0.3, eff: 0.5 }] }, 0, 90);
    const pulsed = (wavelength, x, rot, params = {}) => place('pulsedlaser', x, { wavelength, beamMode: 'line', repRateMHz: 80, pulseWidthFs: 2000, ...params }, 0, rot);
    traceScene([pulsed(800, 0, 0), pulsed(1040, 600, 180), place('chopper', 450, { modulate: true, frequencyHz: 1e6, diameter: 10 }), sample]);
    return specimenTimingReading(sample.id);
  };
  assert.equal(specimen('srs').state, 'mixing');
  assert.equal(specimen('cars').state, 'opposite');
  assert.match(specimenTimingText(specimen('cars')), /run the same way/);
});

// Two beams, 800 and 1040 nm, `apart` mm from each other on a specimen.
const onSpecimen = (kind, apart, channel = {}) => {
  const full = { ...newSampleChannel(kind), eff: 0.5, transferEff: 0.3, ...channel };
  const sample = place('sample', 200, { aperture: 60, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [full] }, 0, 90), end = place('detector', 400, { aperture: 80 });
  const pulsed = (wavelength, y, params = {}) => place('pulsedlaser', 0, { wavelength, beamMode: 'line', repRateMHz: 80, pulseWidthFs: 200, ...params }, y);
  traceScene([pulsed(800, 0), pulsed(1040, apart, { pulsePhaseNs: channel.lateNs || 0 }), sample, end]);
  const lines = detectorReading(end.id)?.spectrum || [], at = wl => lines.filter(line => Math.abs(line.wavelength - wl) < 3).reduce((sum, line) => sum + line.power, 0);
  return { made: at(kind === 'cars' ? 1 / (2 / 800 - 1 / 1040) : 1 / (1 / 800 + 1 / 1040)), reading: specimenTimingReading(sample.id), warning: channelWarning(full, specimenIncidentBeams(sample.id)) };
};

test('a specimen makes no two-beam signal where the beams do not meet, and says so', () => {
  for (const kind of ['cars', 'shg']) {
    const together = onSpecimen(kind, 0), near = onSpecimen(kind, 0.4), apart = onSpecimen(kind, 12);
    assert.ok(together.made > 0, kind);
    assert.equal(together.reading.space, 1);
    // Two photons of the 800 nm beam count for CARS, one for a sum frequency.
    const share = Math.exp(-(kind === 'cars' ? 16 * 8 / (16 + 8) : 8 * 8 / (8 + 8)) * 0.4 ** 2);
    close(near.reading.space, share, 1e-9, kind);
    close(near.made / together.made, near.reading.space, 1e-9, `${kind}, follows the overlap`);
    assert.equal(apart.made, 0, kind);
    assert.equal(apart.reading.state, 'apart', kind);
    assert.match(specimenTimingReadout(apart.reading), /the beams do not meet, they pass 12 mm apart/);
    assert.match(specimenTimingText(apart.reading), /needs both beams on one spot: they pass 12 mm apart/);
  }
  assert.match(onSpecimen('cars', 12).warning, /CARS is not drawn: the two beams do not meet, they pass 12 mm apart/);
});

test('stimulated Raman transfers nothing between beams that do not meet', () => {
  const read = apart => {
    const sample = place('sample', 260, { aperture: 60, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel('srs'), transferEff: 0.3 }] }, 0, 90), end = place('detector', 400, { aperture: 80 });
    const pulsed = wavelength => place('pulsedlaser', 0, { wavelength, beamMode: 'line', repRateMHz: 80, pulseWidthFs: 200 }), chopper = place('chopper', 80, { modulate: true, frequencyHz: 1e6, diameter: 10 });
    // The Stokes arm meets the pump on the dichroic; moved, it runs beside it.
    traceScene([pulsed(800), ...joinArm([pulsed(1040), chopper], { at: 160 }).map((el, i, all) => (i < all.length - 1 ? { ...el, x: el.x + apart } : el)), sample, end]);
    return { reading: specimenTimingReading(sample.id), gates: (detectorReading(end.id)?.pulse?.trains || []).filter(train => Math.abs(train.centerWavelengthNm - 800) < 1).flatMap(train => train.gates || []) };
  };
  assert.equal(read(0).gates.length, 1);
  close(read(0).gates[0].high, 0.7, 1e-9, 'the whole transfer');
  const partly = read(0.4), away = read(6);
  close(partly.gates[0].high, 1 - 0.3 * partly.reading.space, 1e-9, 'as much as they meet');
  assert.ok(partly.reading.space < 0.9);
  assert.equal(away.gates.length, 0);
  assert.equal(away.reading.state, 'apart');
});

test('the switch turns off the timing check only: the beams always have to meet', () => {
  const late = { lateNs: 1 };
  assert.equal(onSpecimen('cars', 0, late).made, 0, 'late, checked');
  const unchecked = onSpecimen('cars', 0, { ...late, requireOverlap: false });
  assert.ok(unchecked.made > 0, 'late, not checked');
  assert.match(specimenTimingReadout(unchecked.reading), /arrival timing is not checked/);
  assert.equal(unchecked.warning, null);
  const apart = onSpecimen('cars', 12, { requireOverlap: false });
  assert.equal(apart.made, 0, 'apart, not checked');
  assert.equal(apart.reading.state, 'apart');
  assert.match(apart.warning, /do not meet/);
});

test('two beams on two spots of a specimen each drive their own fluorescence', () => {
  const lit = (wavelengths, ys) => {
    const sample = place('sample', 200, { aperture: 60, specimenType: 'linear', transmitExc: false, channels: [{ ...newSampleChannel('fluor'), eff: 0.5 }] }, 0, 90);
    const { drawables } = traceScene([...wavelengths.map((wavelength, i) => cw(wavelength, ys[i])), sample]);
    return new Set(drawables.filter(d => d.type === 'path' && d.pts?.length > 1 && Math.abs(d.pts[0].x - 200) < 3).map(d => Math.round(d.pts[0].y)).filter(y => ys.some(at => Math.abs(at - y) < 2)));
  };
  assert.deepEqual([...lit([405, 488], [-10, 10])].sort((a, b) => a - b), [-10, 10]);
  assert.deepEqual([...lit([488, 405], [-10, 10])].sort((a, b) => a - b), [-10, 10]);
});

test('an OPA amplifies the part of the seed that is where the pump is', () => {
  const read = (moved, params = {}) => {
    const opa = place('opa', 300, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 20, maxDepletion: 0.5, ...params });
    const at = role => opaPortLocal(role, opa.params).y;
    traceScene([cw(515, at('pumpIn')), cw(780, at('seedIn') + moved, { avgPowerW: 1e-6 }), opa]);
    return { seed: opaReading(opa.id).seeds[0], text: registry.opa.params.filter(p => p.type === 'readout').map(p => p.readout(opa.params, opa)).join('\n') };
  };
  const full = read(0);
  assert.equal(full.seed.state, 'amplifying');
  assert.equal(full.seed.space, 1);
  const partly = read(0.3);
  close(partly.seed.space, Math.exp(-0.09 / 0.25), 1e-9, 'overlap');
  close(partly.seed.gainW / full.seed.gainW, partly.seed.space, 1e-6, 'gain');
  const away = read(2.4);
  assert.equal(away.seed.state, 'apart');
  assert.equal(away.seed.gainW, 0);
  close(away.seed.apartMm, 2.4, 1e-9, 'distance');
  assert.match(away.text, /misses the pump by 2.4 mm inside/);
  assert.match(partly.text, /% of the seed is where the pump is/);
});
