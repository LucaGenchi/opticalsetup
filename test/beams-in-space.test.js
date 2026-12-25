// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Light that two beams make together is made only where both of them are: at a
// mixing crystal, in a specimen and in an OPA. How much of them that is
// (sketch/js/beam-overlap.js) is checked against validation/reference/beam_overlap.py.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { channelWarning, createElement, opaPortLocal, mixStateText, newSampleChannel, registry, specimenRamanReadout, specimenTimingReadout, specimenTimingText } from '../sketch/js/elements.js';
import { MIXING_LENGTH_MM, overlapInSpace } from '../sketch/js/beam-overlap.js';
import { detectorReading, mixReading, opaReading, probeBeamsAt, specimenIncidentBeams, specimenRamanDrivers, specimenRamanReading, specimenTimingReading, traceScene } from '../sketch/js/raytrace.js';
import { buildSVG } from '../sketch/js/export.js';
import { wavelengthToColor } from '../sketch/js/util.js';
import { state } from '../sketch/js/state.js';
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
  assert.match(partly.text, /% relative overlap with the pump/);
});

// A specimen, turned by `tilt` from square to the x axis, and what a detector behind it sees.
const specimenAt = (x, sources, channels, { tilt = 90, params = {}, end = place('detector', x + 200, { aperture: 160 }) } = {}) => {
  const sample = place('sample', x, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: channels.map(channel => ({ ...newSampleChannel(channel.kind), ...channel })), ...params }, 0, tilt);
  traceScene([...sources, sample, end]);
  const lines = detectorReading(end.id)?.spectrum || [];
  return { reading: specimenTimingReading(sample.id), raman: specimenRamanReading(sample.id, sample.params.channels[0]), beams: specimenIncidentBeams(sample.id),
    at: wl => lines.filter(line => Math.abs(line.wavelength - wl) < 3).reduce((sum, line) => sum + line.power, 0) };
};
const pulsedLine = (wavelength, y = 0, params = {}, x = 0, rot = 0) => place('pulsedlaser', x, { wavelength, beamMode: 'line', repRateMHz: 80, pulseWidthFs: 200, avgPowerW: 1, ...params }, y, rot);
const specimenOf = (x, kind, eff) => place('sample', x, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel(kind), eff, transferEff: eff }] }, 0, 90);
// A laser from the side, joined to the x axis at x, `y` beside it.
// A laser that joins the axis at x by a path as long as that along the axis, `more` mm longer.
const joinArmAt = (wavelength, x, cutoff, params = {}, more = 0) => [pulsedLine(wavelength, -x - more, params, x, 90), place('dichroic', x, { dtype: 'shortpass', cutoff, length: 80 }, 0, -45)];
const joining = (x, laser, wavelength, cutoff, y = 0, params = {}) => [laser(wavelength, -60, params, x + y, 90), place('dichroic', x, { dtype: 'shortpass', cutoff, length: 80 }, 0, -45)];
const sum = (a, b) => 1 / (1 / a + 1 / b);
const cars = (pump, stokes) => 1 / (2 / pump - 1 / stokes);

test('colour, timing and power of a two-beam signal come from one pair that meets', () => {
  // A third beam that hardly meets the pump neither sets the colour nor silences the pair.
  for (const [wavelength, y] of [[1200, 0.95], [1200, 12], [1200, 0.6]]) {
    const { at } = specimenAt(200, [pulsedLine(800), pulsedLine(1040), pulsedLine(wavelength, y)], [{ kind: 'cars', eff: 0.5 }]);
    close(at(cars(800, 1040)), 0.5, 1e-9, `third beam at ${y} mm`);
    assert.equal(at(cars(800, 1200)), 0);
  }
  // Of two alike the nearer one counts, in whichever order they are drawn.
  for (const offsets of [[0, 0.8], [0.8, 0]]) close(specimenAt(200, [pulsedLine(800), ...offsets.map(y => pulsedLine(1040, y))], [{ kind: 'cars', eff: 0.5 }]).at(650), 0.5, 1e-9, `${offsets}`);
  // A pair that comes too far apart in time does not silence one that makes light (Andrea, #360).
  const late = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0.85), pulsedLine(1200, 0, {}, -0.0899)], [{ kind: 'cars', eff: 0.5 }]);
  close(late.at(650), 0.5 * Math.exp(-(4 / 3) * (0.85 / 0.5) ** 2), 1e-6, 'beside one 300 fs late');
  assert.equal(late.reading.partnerWl, 1040);
  // The backward signal falls with the forward one.
  const both = y => {
    const back = place('detector', 60, { aperture: 160 }, 100, 180), { at } = specimenAt(200, [pulsedLine(800, 0, {}, 0), pulsedLine(1040, y)], [{ kind: 'cars', eff: 0.5, epi: true, epiRatio: 0.2 }], { end: place('detector', 400, { aperture: 160 }) });
    const forward = at(650), sample = place('sample', 200, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel('cars'), eff: 0.5, epi: true, epiRatio: 0.2 }] }, 0, 90);
    traceScene([pulsedLine(800), pulsedLine(1040, y), place('dichroic', 120, { dtype: 'longpass', cutoff: 720, length: 60 }, 0, 45), sample, Object.assign(back, { x: 120, y: 100, rot: 90 })]);
    return [forward, signal(back)];
  };
  const [full, partly] = [both(0), both(0.4)];
  assert.ok(full[1] > 0.05, `${full}`);
  close(partly[1] / full[1], partly[0] / full[0], 1e-9, 'backward like forward');
  assert.ok(partly[0] < 0.6 * full[0]);
});

test('light that an earlier specimen makes has to meet its partner like any other', () => {
  const read = (y, source = {}) => {
    const doubler = place('sample', 150, { aperture: 40, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90);
    return specimenAt(300, [pulsedLine(800, 0, source), place('filter', 220, { ftype: 'shortpass', cutoff: 600, length: 20 }), doubler, place('dichroic', 260, { dtype: 'shortpass', cutoff: 700, length: 80 }, 0, -45), pulsedLine(1040, -260, {}, 260 + y, 90)], [{ kind: 'shg', eff: 0.5 }]).at(1 / (1 / 400 + 1 / 1040));
  };
  close(read(0), 0.25, 1e-9, 'on one axis');
  close(read(0.3), 0.25 * Math.exp(-0.36), 1e-6, '0.3 mm apart');
  for (const apart of [2, 24]) assert.equal(read(apart), 0, `${apart} mm apart`);
  // A wide beam is judged by its axis, not by the ray that stands for it (Andrea, #360).
  const wide = y => read(y, { beamMode: 'beam', beamWidth: 6 });
  assert.ok(wide(0) > 0);
  for (const y of [1, 3]) close(wide(y), wide(-y), 1e-9, `${y} mm to either side`);
  close(wide(1) / wide(0), Math.exp(-2 / (3 ** 2 + 0.5 ** 2)), 1e-6, 'as two Gaussian beams of 6 and 1 mm');
});

test('a slanted specimen or crystal does not part beams that share an axis or a focus', () => {
  // Two beams of 40 and 10 mm in one lens: both foci are at (300, 0), inside the layer.
  const wide = (wavelength, beamWidth) => cw(wavelength, 0, { beamMode: 'beam', beamWidth });
  for (const tilt of [90, 60, 30, 120]) {
    const { reading } = specimenAt(299.5, [wide(800, 40), wide(1040, 10), place('lens', 200, { f: 100, dia: 60 })], [{ kind: 'cars', eff: 0.5 }], { tilt, params: { sampleLayout: 'cuvette', activeThickness: 2 } });
    assert.equal(reading.state, 'mixing', `${tilt}°`);
    close(reading.space, 1, 1e-6, `${tilt}°`);
  }
  // Two beams that cross at one time do so in a slanted crystal as well, though each
  // reaches its surface at another time.
  const slope = Math.atan(0.1);
  for (const [x, rot] of [[300, 0], [300, 45], [290, 45], [295, -30]]) {
    const at = crystal(x), end = place('detector', 600, { aperture: 160 });
    at.rot = rot;
    traceScene([pulsedLine(800, -30, {}, 0, slope * 180 / Math.PI), pulsedLine(1030, 30, {}, 0, -slope * 180 / Math.PI), at, end]);
    const reading = mixReading(at.id);
    assert.equal(reading.state, 'mixing', `${x} mm, ${rot}°`);
    close(reading.skewNs, 0, 1e-9, `${x} mm, ${rot}°`);
    close(reading.overlap, 1, 1e-9, `${x} mm, ${rot}°`);
  }
});

test('the coherent Raman readout speaks of the beams that meet', () => {
  const third = specimenAt(200, [pulsedLine(800), pulsedLine(1040), pulsedLine(1200, 12)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.equal(third.state, 'resolved');
  assert.deepEqual([third.pump.wl, third.stokes.wl].map(Math.round), [800, 1040]);
  assert.equal(third.colours, 2);
  // The panel names the pair that makes the signal (Andrea, #360).
  const near = specimenAt(200, [pulsedLine(800), pulsedLine(1040), pulsedLine(1200, 0.95)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.deepEqual([near.pump.wl, near.stokes.wl].map(Math.round), [800, 1040]);
  close(near.shiftCm, 1e7 / 800 - 1e7 / 1040, 1e-6, 'its shift');
  // Also where a shorter wavelength comes too late, or where the pump was made in the sketch.
  const late = specimenAt(200, [pulsedLine(740, 0, { pulsePhaseNs: 0.1 }), pulsedLine(800), pulsedLine(1040)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.deepEqual([late.pump.wl, late.stokes.wl].map(Math.round), [800, 1040]);
  const made = specimenAt(300, [cw(1400), specimenOf(100, 'shg', 0.5), only(180, 700), ...joining(240, cw, 1200, 900)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.deepEqual([made.pump.wl, made.stokes.wl].map(Math.round), [700, 1200]);
  // Nor does the panel then ask for a second wavelength.
  const sample = specimenOf(300, 'cars', 0.5);
  traceScene([cw(1400), specimenOf(100, 'shg', 0.5), only(180, 700), ...joining(240, cw, 1200, 900), sample]);
  assert.equal(channelWarning(sample.params.channels[0], [...specimenIncidentBeams(sample.id), ...specimenRamanDrivers(sample.id)]), null);
  assert.match(channelWarning(sample.params.channels[0], specimenIncidentBeams(sample.id)), /needs two different excitation wavelengths/);
  // Of two like it, the Stokes beam that comes in time is read, in either order, and of two pumps the one that makes more.
  const stokes = [pulsedLine(1040), pulsedLine(1040, 0, { pulseWidthFs: 400, pulsePhaseNs: 0.1 })];
  const [one, other] = [stokes, stokes.slice().reverse()].map(list => specimenAt(200, [pulsedLine(800), ...list], [{ kind: 'cars', eff: 0.5 }]).raman);
  close(one.resolutionCm, other.resolutionCm, 1e-9, 'its resolution');
  const picked = specimenAt(200, [pulsedLine(740, 0.2, { repRateMHz: 40 }), pulsedLine(800), pulsedLine(1040)], [{ kind: 'cars', eff: 0.5 }]);
  assert.ok(picked.at(cars(740, 1040)) > picked.at(650));
  assert.equal(Math.round(picked.raman.pump.wl), 740);
  assert.equal(picked.reading.driverWl, 740);
  const turned = specimenAt(200, [pulsedLine(1040), pulsedLine(800), pulsedLine(740, 0.2, { repRateMHz: 40 })], [{ kind: 'cars', eff: 0.5 }]);
  assert.deepEqual([turned.raman.pump.wl, turned.reading.driverWl].map(Math.round), [740, 740], 'the timing panel names the same pair, in any order');
  // It goes by watts: 1 mW on the axis makes less than 1 W beside it.
  const strong = specimenAt(200, [pulsedLine(740, 0, { avgPowerW: 1e-3 }), pulsedLine(800, 0.2), pulsedLine(1040)], [{ kind: 'cars', eff: 0.5 }]);
  assert.deepEqual([strong.raman.pump.wl, strong.reading.driverWl].map(Math.round), [800, 800]);
  // Where the channel makes nothing the panel says why, by the channel's own rules.
  const beside = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0.95)], [{ kind: 'cars', eff: 0.5 }]);
  assert.deepEqual([beside.raman.state, beside.reading.state, beside.at(650)], ['apart', 'apart', 0]);
  const against = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0, {}, 400, 180)], [{ kind: 'cars', eff: 0.5 }], { end: place('detector', 500, { aperture: 160 }, 300) });
  assert.deepEqual([against.raman.state, against.reading.state], ['opposite', 'opposite']);
  assert.match(specimenRamanReadout(against.raman), /run against each other, so no CARS is made/);
  const apartInTime = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0, { pulsePhaseNs: 0.1 })], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.match(specimenRamanReadout(apartInTime), /arrive 100 ps apart, so nothing is excited/);
  assert.match(specimenRamanReadout(specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0, { repRateMHz: 76 })], [{ kind: 'cars', eff: 0.5 }]).raman), /rates of (80 and 76|76 and 80) MHz are not modelled together/);
  // A pump made in the sketch that misses the Stokes beam is named as well.
  const missed = specimenAt(300, [cw(1400), specimenOf(100, 'shg', 0.5), only(180, 700), ...joining(240, cw, 1200, 900, 12)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.deepEqual([missed.state, Math.round(missed.pump.wl), Math.round(missed.stokes.wl)], ['apart', 700, 1200]);
  const steady = specimenAt(200, [cw(800), cw(1040, 12)], [{ kind: 'cars', eff: 0.5 }]).raman;
  assert.equal(steady.state, 'apart');
  assert.match(specimenRamanReadout(steady), /do not meet: they pass 12 mm apart/);
});

test('a slit that takes the edge of a beam leaves its sum frequency', () => {
  const read = slit => specimenAt(300, [pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 6 }), pulsedLine(1040, 0, { beamMode: 'beam', beamWidth: 2 }), ...(slit ? [place('slit', 200, { gap: 4, length: 40 })] : [])], [{ kind: 'shg', eff: 0.5 }]).at(1 / (1 / 800 + 1 / 1040));
  assert.ok(read(false) > 0);
  assert.ok(read(true) > 0);
  // At a focus all rays are in one place, and the one along the axis carries it (Andrea, #360).
  for (const x of [299.9, 300, 300.1]) {
    const passes = y => {
      const end = place('detector', 500, { aperture: 160 });
      traceScene([pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 6 }), pulsedLine(1040, 0, { beamMode: 'beam', beamWidth: 2 }), place('lens', 200, { f: 100, dia: 60 }), specimenOf(x, 'shg', 0.5), place('slit', 400, { gap: 1, length: 40 }, y), only(440, sum(800, 1040)), end]);
      return signal(end) > 0;
    };
    assert.deepEqual([-3, 0, 3].map(passes), [false, true, false], `${x} mm`);
  }
  // It leaves from the middle of what is left of the beam (Andrea, #360).
  const through = (y, cut = 0) => {
    const end = place('detector', 500, { aperture: 160 });
    traceScene([pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 6 }), pulsedLine(1040, cut, { beamMode: 'beam', beamWidth: 2 }), place('slit', 200, { gap: cut ? 2 : 4, length: 40 }, cut), specimenOf(300, 'shg', 0.5),
      place('slit', 360, { gap: cut ? 0.9 : 1, length: 40 }, y), only(420, sum(800, 1040)), end]);
    return signal(end);
  };
  assert.deepEqual([-2, 0, 2].map(y => through(y) > 0), [false, true, false]);
  assert.deepEqual([0, 1, 2, 3].map(y => through(y, 2) > 0), [false, false, true, false], 'cut to one side');
});

test('only a seed that takes part widens what an OPA gives, and only light that runs into it meets the pump', () => {
  const read = (moved, { other = null, slant = 0, power = 1e-3 } = {}) => {
    const opa = place('opa', 300, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 60, maxDepletion: 0.5 }), at = role => opaPortLocal(role, opa.params);
    const port = at('seedIn'), angle = Math.atan(slant), far = 60;
    const seed = cw(780, port.y + moved - far * Math.tan(angle), { avgPowerW: power }, 300 + port.x - far, angle * 180 / Math.PI);
    traceScene([cw(515, at('pumpIn').y), seed, ...(other ? [cw(1200, port.y, { avgPowerW: 1e-3, ...other }, 300 + port.x - far)] : []), opa]);
    const plan = opaReading(opa.id);
    return { plan, seed: plan.seeds.find(({ wl }) => Math.round(wl) === 780) };
  };
  const alone = read(0.7).plan, beside = read(0.7, { other: {} }).plan;
  close(beside.pumpInW - beside.pumpOutW, alone.pumpInW - alone.pumpOutW, 1e-9, 'a seed outside the band changes nothing');
  assert.ok(alone.pumpInW - alone.pumpOutW < 0.2);
  // Nor does one in the band without power; one with power takes what it reaches (Andrea, #360).
  const took = plan => plan.pumpInW - plan.pumpOutW;
  close(took(read(0.7, { other: { wavelength: 790, avgPowerW: 0 } }).plan), took(alone), 1e-9, 'a seed without power changes nothing');
  for (const [mine, others] of [[1e-3, 1e-3], [0.1, 1e-3], [1e-3, 0.1]]) close(took(read(0.7, { power: mine, other: { wavelength: 790, avgPowerW: others } }).plan), 0.5, 1e-3, 'an aligned seed reaches all that the other leaves');
  // 2 mm off its port: towards the pump it meets it 10 mm inside, away from it never.
  const [towards, away] = [read(2, { slant: -0.2 }), read(2, { slant: 0.2 })];
  assert.ok(towards.seed.space > 0.9, `${towards.seed?.space}`);
  assert.equal(away.seed.state, 'apart');
});

test('a seed that comes when no pump pulse does widens nothing in an OPA', () => {
  const took = other => {
    const opa = place('opa', 300, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 60, maxDepletion: 0.5 }), at = role => opaPortLocal(role, opa.params), port = at('seedIn');
    const line = (wavelength, y, watts, phaseNs = 0) => pulsedLine(wavelength, y, { avgPowerW: watts, pulsePhaseNs: phaseNs }, 240 + port.x);
    traceScene([line(515, at('pumpIn').y, 1), line(780, port.y + 0.7, 1e-3), ...(other === null ? [] : [line(790, port.y, 1e-3, other)]), opa]);
    const { pumpInW, pumpOutW } = opaReading(opa.id);
    return pumpInW - pumpOutW;
  };
  // 100 ps late, and together with the pump.
  assert.ok(took(null) > 0.01);
  close(took(0.1), took(null), 1e-9, 'late');
  assert.ok(took(0) > 3 * took(null));
});

test('two beams that run against each other are timed where they cross, also near the edge of a layer', () => {
  // The crossing is at (300, 0), inside a 2 mm layer in each place (Andrea, #360).
  const slope = Math.atan(0.1) * 180 / Math.PI;
  for (const x of [300, 299.5, 299.2, 300.7]) {
    const sample = place('sample', x, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, sampleLayout: 'cuvette', activeThickness: 2, channels: [{ ...newSampleChannel('srs'), transferEff: 0.3 }] }, 0, 90);
    traceScene([pulsedLine(800, -30, {}, 0, slope), pulsedLine(1040, -30, {}, 600, 180 - slope), place('chopper', 450, { length: 30 }, -15, -slope), sample]);
    const reading = specimenTimingReading(sample.id);
    assert.equal(reading?.state, 'mixing', `${x} mm`);
    close(reading.skewNs, 0, 1e-9, `${x} mm`);
  }
});

test('a crystal gives no power to light that never comes', () => {
  // 700 nm made in one specimen misses 1200 nm in the next, so no 442.1 nm reaches the crystal (Andrea, #360).
  const read = (beside, efficiency) => {
    const end = place('detector', 700, { aperture: 160 });
    const front = [cw(1400), specimenOf(60, 'shg', 0.5), only(120, 700), ...joining(180, cw, 1200, 900, beside), specimenOf(240, 'shg', 0.5), only(300, sum(700, 1200))];
    traceScene([...front, ...joining(380, (wavelength, y, params, x) => cw(wavelength, 60, params, x, -90), 405, 420).map(el => (el.type === 'dichroic' ? Object.assign(el, { rot: 45, params: { ...el.params, dtype: 'longpass' } }) : el)),
      crystal(500, { mixEfficiency: efficiency }), end]);
    return signal(end);
  };
  close(read(12, 0), 1, 1e-9, 'only 405 nm comes');
  close(read(12, 0.4), 1, 1e-9, 'and leaves whole');
  const both = read(0, 0);
  assert.ok(both > 1.1, `${both}`);
  close(read(0, 0.4), both, 1e-9, 'as much as came, where the two do meet');
});

test('light that a crystal made is a beam in the specimen behind it', () => {
  // 1400 nm, 6 mm wide, is doubled, summed with 1200 nm in a crystal, and that with 900 nm in a specimen (Andrea, #360).
  const read = y => {
    const end = place('detector', 700, { aperture: 160 });
    traceScene([cw(1400, 0, { beamMode: 'beam', beamWidth: 6 }), specimenOf(60, 'shg', 0.5), only(120, 700), ...joining(180, cw, 1200, 900, 0, { beamMode: 'beam', beamWidth: 6 }), crystal(260), only(330, sum(700, 1200)),
      ...joining(400, cw, 900, 600, y), specimenOf(500, 'shg', 0.5), only(600, sum(sum(700, 1200), 900)), end]);
    return signal(end);
  };
  assert.ok(read(0) > 1e-4, `${read(0)}`);
  close(read(1), read(-1), 1e-9, 'the same to either side');
  assert.ok(read(3) < 0.4 * read(0));
});

test('two crystals behind a specimen give out what came to each', () => {
  // Between planning passes the 442.1 nm light only moves from the edge of its beam to the middle (Andrea, #360).
  const read = (efficiency, reverse) => {
    const end = place('detector', 900, { aperture: 160 });
    const elements = [cw(1400, 0, { beamMode: 'beam', beamWidth: 6 }), specimenOf(60, 'shg', 0.5), only(120, 700), ...joining(180, cw, 1200, 900), specimenOf(240, 'shg', 0.5), only(300, sum(700, 1200)),
      ...joining(380, cw, 900, 600), crystal(460), only(540, 900), place('cwlaser', 620, { wavelength: 650, beamMode: 'line', avgPowerW: 1 }, -60, 90), place('dichroic', 620, { dtype: 'longpass', cutoff: 750, length: 80 }, 0, -45), crystal(700, { mixEfficiency: efficiency })];
    traceScene([...(reverse ? elements.reverse() : elements), end]);
    return signal(end);
  };
  for (const reverse of [false, true]) {
    close(read(0, reverse), 1.6, 1e-6, 'what comes to the second');
    close(read(0.4, reverse), 1.6, 1e-6, 'and leaves it');
  }
});

test('a specimen with CARS and stimulated Raman reads the channel that works, in either order', () => {
  // Beams that run against each other make no CARS, but transfer by stimulated Raman (Andrea, #360).
  const against = { sources: [pulsedLine(800), pulsedLine(1040, 0, { repRateMHz: 40 }, 400, 180)] }, beside = { sources: [pulsedLine(800), pulsedLine(1040, 0.95, { repRateMHz: 40 })] };
  for (const { sources } of [against, beside]) for (const kinds of [['cars', 'srs'], ['srs', 'cars']]) {
    const { raman, reading } = specimenAt(200, sources, kinds.map(kind => ({ kind, eff: 0.5 })), { end: place('detector', 600, { aperture: 20 }, 300) });
    assert.equal(raman.state, 'resolved', kinds.join());
    assert.deepEqual([raman.pump.wl, raman.stokes.wl].map(Math.round), [800, 1040]);
    assert.equal(reading.kind, 'srs');
    assert.match(specimenRamanReadout(raman), /2884\.6 cm⁻¹ probed/);
  }
});

test('the sum frequency a specimen makes of wide beams has the power of all their rays', () => {
  const at452 = (width, params = {}) => {
    const lasers = [800, 1040].map(wavelength => pulsedLine(wavelength, 0, width ? { beamMode: 'beam', beamWidth: width } : {})), end = place('detector', 500, { aperture: 160 }), sample = specimenOf(200, 'shg', 0.5);
    Object.assign(sample.params.channels[0], params);
    traceScene([...lasers, sample, only(300, sum(800, 1040)), end]);
    return signal(end);
  };
  for (const width of [0, 1, 3, 8]) close(at452(width), 0.5, 1e-9, `${width} mm`);
  // What a slit takes from the driving beam is missing from it, and the backward light has its share.
  const cut = specimenAt(300, [pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 6 }), pulsedLine(1040), place('slit', 200, { gap: 3, length: 40 })], [{ kind: 'shg', eff: 0.5 }]);
  close(cut.at(sum(800, 1040)), 0.5 * cut.beams.find(beam => beam.wl === 800).power * cut.reading.space, 1e-9, 'behind a slit');
  const back = place('detector', 100, { aperture: 160 }, 100, 90), sample = specimenOf(300, 'shg', 0.5);
  Object.assign(sample.params.channels[0], { epi: true, epiRatio: 0.2 });
  traceScene([pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 3 }), pulsedLine(1040, 0, { beamMode: 'beam', beamWidth: 3 }), place('dichroic', 100, { dtype: 'longpass', cutoff: 720, length: 60 }, 0, 45), sample, place('filter', 100, { ftype: 'bandpass', center: sum(800, 1040), band: 20, length: 100 }, 50, 90), back]);
  close(signal(back), 0.1, 1e-9, 'backward');
  // It is one ray, and drawn as one, forward and backward (Andrea, #360).
  for (const width of [0, 1, 6]) {
    const alone = specimenOf(200, 'shg', 0.5);
    Object.assign(alone.params.channels[0], { epi: true, epiRatio: 0.2 });
    const lasers = [800, 1040].map(wavelength => pulsedLine(wavelength, 0, width ? { beamMode: 'beam', beamWidth: width } : {}));
    state.elements = [...lasers, alone];
    state.beams = [];
    const colour = wavelengthToColor(sum(800, 1040)), lines = drawn => drawn.filter(one => one.color === colour && one.pts?.length === 2).map(({ pts }) => Math.sign(pts.at(-1).x - pts[0].x)).sort();
    assert.deepEqual(lines([traceScene(state.elements, [])].flatMap(out => out.drawables || out)), [-1, 1], `${width} mm`);
    assert.equal(buildSVG().split(colour).length - 1 >= 2, true, `${width} mm, SVG`);
  }
  state.elements = [];
});

test('of several pairs a specimen reads the one that makes most, also in a focus', () => {
  const beam = (wavelength, beamWidth, avgPowerW) => cw(wavelength, 0, { beamMode: 'beam', beamWidth, avgPowerW });
  const { reading } = specimenAt(300, [beam(740, 2, 1), beam(800, 20, 0.5), beam(1040, 6, 1), place('lens', 200, { f: 100, dia: 60 })], [{ kind: 'shg', eff: 0.5 }], { params: { sampleLayout: 'cuvette', activeThickness: 2 } });
  const made = [[740, 800], [740, 1040], [800, 1040]].map(([a, b]) => {
    const sample = place('sample', 300, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, sampleLayout: 'cuvette', activeThickness: 2, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90), end = place('detector', 500, { aperture: 200 });
    traceScene([beam(740, 2, 1), beam(800, 20, 0.5), beam(1040, 6, 1), place('lens', 200, { f: 100, dia: 60 }), sample, only(400, sum(a, b), 10), end]);
    return [signal(end) * (a === 800 ? 0.5 : 1), a, b];
  }).sort(([a], [b]) => b - a);
  assert.deepEqual([reading.driverWl, reading.partnerWl].map(Math.round), made[0].slice(1), JSON.stringify(made));
});

test('the order of the sources changes neither a CARS signal nor what the panels say', () => {
  // Three Stokes colours closer than 1 nm to their neighbours, in every order (Andrea, #360).
  const three = [[1040, 0], [1040.6, 0.15], [1041.2, 0.3]].map(([wavelength, y]) => pulsedLine(wavelength, y, { pulseWidthFs: 20000 }));
  const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0]].map(order => {
    const end = place('detector', 400, { aperture: 160 });
    traceScene([pulsedLine(800, 0, { pulseWidthFs: 20000 }), ...order.map(i => three[i]), specimenOf(200, 'cars', 0.5), only(300, 650, 10), end]);
    return [signal(end), (detectorReading(end.id).spectrum || []).map(line => line.wavelength).join()];
  });
  for (const order of orders) assert.deepEqual(order, orders[0]);
  // Two pumps that make the same: the shorter pulse is read.
  const pumps = [pulsedLine(800), pulsedLine(800, 0, { pulseWidthFs: 400 })], [one, two] = [pumps, pumps.slice().reverse()].map(list => specimenAt(200, [...list, pulsedLine(1040)], [{ kind: 'cars', eff: 0.5 }]).raman.resolutionCm);
  close(one, two, 1e-9, 'two pumps');
  // A slower train cannot make more than the pump brings, so it does not take the place of an aligned one.
  const slow = rate => pulsedLine(1040, rate === 40 ? 0 : 0.25, { repRateMHz: rate });
  for (const stokes of [[slow(40)], [slow(40), slow(80)], [slow(80), slow(40)]]) close(specimenAt(200, [pulsedLine(800, 0, { repRateMHz: 40 }), ...stokes], [{ kind: 'cars', eff: 1 }]).at(650), 1, 1e-9, `${stokes.length} Stokes sources`);
  const read = (rates, widths, reverse) => {
    const stokes = rates.map((repRateMHz, i) => pulsedLine(1040, 0, { repRateMHz, pulseWidthFs: widths[i] }));
    const { at, raman } = specimenAt(200, [pulsedLine(800, 0, { repRateMHz: rates[0] === rates[1] ? 80 : 40 }), ...(reverse ? stokes.reverse() : stokes)], [{ kind: 'cars', eff: 0.5 }]);
    return [at(650), raman.resolutionCm];
  };
  for (const [rates, widths] of [[[80, 40], [200, 200]], [[80, 80], [200, 400]]]) assert.deepEqual(read(rates, widths, false), read(rates, widths, true), `${rates}, ${widths}`);
});

test('the Raman panel says that nothing is excited where no signal is there, and only there', () => {
  // Chirped 100 fs pulses, 0.09 mm apart, compressed again on the way: short and apart at the
  // specimen, so nothing is excited (Andrea, #360).
  const chirped = (wavelength, bandwidth, x) => pulsedLine(wavelength, 0, { transformLimited: false, bandwidth, inputChirp: 'positive', chirpGddFs2: 60000 }, x);
  for (const applied of [0, -60000]) {
    const { at, raman } = specimenAt(300, [chirped(800, 9.41, 0), chirped(1040, 15.9, -0.09), place('pulsecompressor', 60, { gddFs2: applied })], [{ kind: 'cars', eff: 0.5 }]);
    const meet = applied === 0;
    assert.equal(at(650) > 0.3, meet, `${applied} fs²`);
    if (!meet) assert.equal(at(650), 0);
    assert.equal(raman.state, meet ? 'resolved' : 'unsynchronized', `${applied} fs²`);
  }
});

test('the sums made with several lasers of one colour are lights of their own in the next specimen', () => {
  // 452.2 nm made with one, two or three 1040 nm lasers, or by two channels, and 301 nm made of it with 900 nm (Andrea, #360).
  const read = (lasers, channels, beamMode, wavelengths) => (center, second) => {
    const first = specimenOf(100, 'shg', 0.5), end = place('detector', 500, { aperture: 160 });
    first.params.channels = Array.from({ length: channels }, () => ({ ...first.params.channels[0] }));
    traceScene([cw(800, 0, { beamMode, beamWidth: 3 }), ...Array.from({ length: lasers }, () => cw(1040, 0, { beamMode, beamWidth: 3 })), first, only(160, sum(800, 1040), 10), ...joining(240, cw, 900, 600, 0, { beamMode, beamWidth: 3 }),
      ...(second ? [specimenOf(320, 'shg', 0.5)] : []), only(420, center, 10), end]);
    return signal(end);
  };
  for (const beamMode of ['line', 'beam']) for (const [lasers, channels] of [[1, 1], [2, 1], [3, 1], [1, 2], [2, 2]]) {
    const at = read(lasers, channels, beamMode), name = `${beamMode}, ${lasers} lasers, ${channels} channels`, made = 0.5 * lasers * channels;
    close(at(sum(800, 1040), false), made, 1e-9, `${name}: 452 nm`);
    const [reach] = [at(sum(sum(800, 1040), 900), true)];
    if (beamMode === 'line') close(reach, 0.5 * made, 1e-9, `${name}: 301 nm`);
    else close(reach / made, read(1, 1, beamMode)(sum(sum(800, 1040), 900), true) / 0.5, 1e-9, `${name}: 301 nm`);
  }
});

test('a Raman channel that works is read before one that is refused', () => {
  // CARS without the timing check makes light, stimulated Raman with it is refused (Andrea, #360).
  for (const rate of [40, 76]) for (const order of [[0, 1], [1, 0]]) {
    const channels = [{ kind: 'cars', eff: 0.5, requireOverlap: false }, { kind: 'srs', transferEff: 0.3 }], { at, raman } = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0, { repRateMHz: rate }, -0.6)], order.map(i => channels[i]));
    close(at(650), 0.5, 1e-9, `${rate} MHz`);
    assert.ok(!['unsynchronized', 'unsupported'].includes(raman.state), `${rate} MHz: ${raman.state}`);
    assert.match(specimenRamanReadout(raman), /2884\.6 cm⁻¹/);
  }
  // At rates that never fall into step stimulated Raman makes nothing either, checked or not.
  for (const order of [[0, 1], [1, 0]]) {
    const channels = [{ kind: 'cars', eff: 0.5 }, { kind: 'srs', transferEff: 0.3, requireOverlap: false }], { at, raman } = specimenAt(200, [pulsedLine(800), pulsedLine(1040, 0, { repRateMHz: 76 })], order.map(i => channels[i]));
    assert.equal(at(650), 0);
    assert.equal(raman.state, 'unsupported');
  }
  // Of two that work the stronger is read, however their timing is judged.
  for (const order of [[0, 1], [1, 0]]) {
    const channels = [{ kind: 'cars', eff: 0.01 }, { kind: 'cars', eff: 0.5, requireOverlap: false }];
    const { raman, reading } = specimenAt(200, [pulsedLine(800), pulsedLine(940, 0, { avgPowerW: 0.1 }), pulsedLine(1040, 0, {}, -0.6)], order.map(i => channels[i]));
    assert.deepEqual([raman.pump.wl, raman.stokes.wl].map(Math.round), [800, 1040]);
    // The timing panel speaks of the channel whose timing is checked.
    assert.deepEqual([reading.state, Math.round(reading.partnerWl)], ['mixing', 940]);
  }
});

test('a specimen makes its sum frequency of the power that arrives, once for each partner', () => {
  // A crystal on the way takes its share by doubling or by mixing, and a metalens splits one pulse into colours (Andrea, #360).
  const long = { ftype: 'longpass', cutoff: 700, length: 80 }, split = (x, y, rot) => place('metalens', x, { designWavelength: 1040, f: 1e5, focusEff: 100 }, y, rot);
  for (const beamMode of ['line', 'beam']) {
    const read = (before, between = [], arm = []) => {
      const end = place('detector', 600, { aperture: 160 });
      traceScene([pulsedLine(800, 0, { beamMode, beamWidth: 6 }), ...before, pulsedLine(1040, -200, { beamMode, beamWidth: 6, pulseWidthFs: 100 }, 200, 90), ...arm, place('dichroic', 200, { dtype: 'shortpass', cutoff: 900, length: 80 }, 0, -45), ...between, specimenOf(400, 'shg', 0.5), only(500, sum(800, 1040), 44), end]);
      return signal(end);
    };
    const behind = (doubles, mixes) => [place('crystal', 260, { convert: 'shg', efficiency: doubles, mixEfficiency: mixes, aperture: 60 }), place('filter', 300, long)];
    close(read([]), 0.5, 1e-9, beamMode);
    for (const [doubles, mixes, left] of [[0.5, 0, 0.5], [0, 0.5, 0.5], [0, 0.3, 0.7], [0.2, 0.5, 0.4]]) close(read([], behind(doubles, mixes)), 0.5 * left, 1e-9, `${beamMode}: ${doubles} doubled, ${mixes} mixed`);
    close(read([], [], [split(200, -100, 90)]), 0.5, 2e-3, `${beamMode}: the partner in five colours`);
    close(read([split(60, 0, 0)]), 0.5, 2e-3, `${beamMode}: the driver in five colours`);
  }
});

test('a Stokes pulse that glass or a metalens splits into colours is one partner of a CARS channel', () => {
  // Its strongest colour stands for it, not the outermost, which holds a hundredth of it.
  const line = optic => {
    const end = place('detector', 600, { aperture: 160 }), sample = specimenOf(400, 'cars', 0.1);
    sample.params.channels[0].requireOverlap = false;
    traceScene([pulsedLine(800, 0, { pulseWidthFs: 50 }), pulsedLine(1030, -200, { pulseWidthFs: 50 }, 200, 90), ...optic, place('dichroic', 200, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45), sample, end]);
    return (detectorReading(end.id).spectrum || []).filter(one => one.wavelength > 600 && one.wavelength < 700).map(one => [Math.round(one.wavelength), Number(one.power.toFixed(6))]);
  };
  const whole = line([]);
  assert.deepEqual(whole, [[654, 0.1]]);
  assert.deepEqual(line([place('metalens', 200, { designWavelength: 1030, f: 1e5, focusEff: 100 }, -100, 90)]), whole);
  assert.deepEqual(line([place('glassrod', 200, { rodlen: 20, dia: 30, material: 'nbk7' }, -100, 90)]), whole);
});

test('a beam is one partner behind a slanted modulator, and none where that is closed', () => {
  const aom = (tilt, phaseNs = 0) => place('aom', 200, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs, deflect: 0, aperture: 30 }, -100, 90 + tilt), join = cutoff => place('dichroic', 200, { dtype: 'shortpass', cutoff, length: 80 }, 0, -45);
  const made = (elements, center, band = 20) => {
    const end = place('detector', 600, { aperture: 160 });
    traceScene([...elements, only(500, center, band), end]);
    return signal(end);
  };
  // Each ray of a wide beam reaches a slanted modulator at a time of its own (Andrea, #360).
  for (const tilt of [0, 1, -5]) {
    const sample = specimenOf(400, 'shg', 0.5);
    close(made([pulsedLine(800, 0, { beamMode: 'beam', beamWidth: 6 }), pulsedLine(1040, -200, { beamMode: 'beam', beamWidth: 6 }, 200, 90), aom(tilt), join(900), sample], sum(800, 1040)), 0.5, 1e-9, `${tilt}°`);
    assert.equal(specimenIncidentBeams(sample.id).length, 2);
  }
  // Closed at every pulse of the 1040 nm laser, it leaves the 940 nm one as the partner.
  for (const [phase, open] of [[0, true], [6.25, false]]) for (const requireOverlap of [true, false]) {
    const sample = specimenOf(400, 'cars', 0.5), bench = [pulsedLine(800), pulsedLine(940, 0, { avgPowerW: 0.1 }), pulsedLine(1040, -200, {}, 200, 90), aom(0, phase), join(1000), sample];
    sample.params.channels[0].requireOverlap = requireOverlap;
    close(made(bench, 650, 10), open ? 0.5 : 0, 1e-9, `phase ${phase}: 650 nm`);
    close(made(bench, cars(800, 940), 10), open ? 0 : 0.5, 1e-9, `phase ${phase}: 696 nm`);
    const alone = specimenOf(400, 'cars', 0.5);
    alone.params.channels[0].requireOverlap = requireOverlap;
    close(made([pulsedLine(800), pulsedLine(1040, -200, {}, 200, 90), aom(0, phase), join(1000), alone], 650, 10), open ? 0.5 : 0, 1e-9, 'without another partner');
    if (!open) {
      assert.match(specimenTimingReadout(specimenTimingReading(alone.id)), /a modulator is closed whenever pulses of both would meet/);
      assert.match(specimenTimingText(specimenTimingReading(alone.id)), /CARS needs pulses of both beams/);
      assert.match(specimenRamanReadout(specimenRamanReading(alone.id, alone.params.channels[0])), /so nothing is excited/);
    }
  }
});

test('a laser that a crystal has used up is no partner in the specimen behind it', () => {
  // Three beams at 50 % mixing give all they have to their sums (Andrea, #360).
  for (const [kind, center] of [['shg', sum(800, 1040)], ['cars', 650]]) for (const wavelengths of [[1040, 1064, 1100], [1040, 1064]]) {
    const sample = specimenOf(400, kind, 0.5), end = place('detector', 600, { aperture: 160 });
    traceScene([...wavelengths.map(wavelength => cw(wavelength)), crystal(100, { mixEfficiency: 0.5 }), only(160, 1040, 10), cw(800, -100, {}, 250, 90), place('dichroic', 250, { dtype: 'longpass', cutoff: 900, length: 60 }, 0, -45), sample, only(500, center), end]);
    const left = specimenIncidentBeams(sample.id).find(beam => Math.round(beam.wl) === 1040);
    close(left?.power ?? 0, wavelengths.length === 3 ? 0 : 0.5, 1e-9, 'what the crystal leaves');
    close(signal(end), left ? 0.5 : 0, 1e-9, `${kind}, ${wavelengths.length} lasers`);
  }
});

test('a pulse split into colours is one beam to every two-beam channel, and no partner of itself', () => {
  // A metalens or glass in either arm, or none: the same light, the same transfer and the same words (Andrea, #360).
  const optics = { none: () => [], metalens: (x, y, rot) => [place('metalens', x, { designWavelength: 900, f: 1e5, focusEff: 100 }, y, rot)], glass: (x, y, rot) => [place('glassrod', x, { rodlen: 10, dia: 30, material: 'nbk7' }, y, rot)] };
  const bench = (first, second, channels, { alone = false, modulated = false, reverse = false } = {}) => {
    const sample = place('sample', 400, { aperture: 80, specimenType: 'nonlinear', transmitExc: channels.some(({ kind }) => kind !== 'cars') || !channels.length, transmission: 1, channels: channels.map(channel => ({ ...newSampleChannel(channel.kind), ...channel })) }, 0, 90);
    const elements = [...(alone ? [] : [pulsedLine(800, 0, { pulseWidthFs: 50 })]), ...optics[first](60, 0, 0), pulsedLine(1030, -200, { pulseWidthFs: 50 }, 200, 90), ...(modulated ? [place('aom', 200, { modulate: true, modShape: 'square', modFreqMHz: 40, duty: 0.5, eff: 1, deflect: 0, aperture: 30 }, -120, 90)] : []), ...optics[second](200, -70, 90), place('dichroic', 200, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45), sample];
    const read = (center, band) => {
      const end = place('detector', 700, { aperture: 160 });
      traceScene([...(reverse ? elements.slice().reverse() : elements), ...(center ? [only(600, center, band)] : []), end]);
      return detectorReading(end.id);
    };
    return { sample, read };
  };
  for (const first of Object.keys(optics)) for (const second of Object.keys(optics)) {
    const name = `${first}, ${second}`, { sample, read } = bench(first, second, [{ kind: 'cars', eff: 0.1, requireOverlap: false }]), lines = (read()?.spectrum || []).filter(({ wavelength }) => wavelength > 500);
    if (first === 'none') assert.deepEqual(lines.map(({ wavelength }) => Math.round(wavelength)), [654], name);
    assert.ok(lines.every(({ wavelength }) => wavelength < 740), `${name}: ${lines.map(({ wavelength }) => wavelength)}`);
    const raman = specimenRamanReading(sample.id, sample.params.channels[0]);
    assert.deepEqual([raman.pump.wl, raman.stokes.wl, raman.colours].map(Math.round), [800, 1030, 2], name);
    // Without the 800 nm laser there is one colour, and nothing is made.
    const single = bench('none', second, [{ kind: 'cars', eff: 0.1, requireOverlap: false }], { alone: true });
    assert.equal((single.read()?.spectrum || []).filter(({ wavelength }) => wavelength < 1000 && wavelength > 880).reduce((all, { power }) => all + power, 0), 0, `${second}: with itself`);
    assert.equal(specimenRamanReading(single.sample.id, single.sample.params.channels[0]).state, 'oneColour', second);
    // Half of the Stokes pulses pass a modulator, and take 30 % of the pump that meets them.
    const whole = bench(first, 'none', [], {}).read(800, 100).signal;
    for (const reverse of [false, true]) close(bench(first, second, [{ kind: 'srs', transferEff: 0.3, requireOverlap: false }], { modulated: true, reverse }).read(800, 100).signal, 0.85 * whole, 2e-3, `${name}: stimulated Raman`);
  }
});

test('a modulator that is open for part of a wide beam passes that part of the signal, whichever way it is slanted', () => {
  const made = (tilt, kind, side) => {
    const wide = { beamMode: 'beam', beamWidth: 6 }, ahead = side === 1040 ? 800 : 1040, sample = specimenOf(400, kind, 0.5), modulator = place('aom', 200, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 0.2, eff: 1, deflect: 0, aperture: 30 }, -88, 90 + tilt);
    const read = (elements, center) => {
      const end = place('detector', 600, { aperture: 160 });
      traceScene([pulsedLine(ahead, 0, wide), pulsedLine(side, -200, wide, 200, 90), modulator, place('dichroic', 200, { dtype: side === 1040 ? 'shortpass' : 'longpass', cutoff: 900, length: 80 }, 0, -45), ...elements, only(500, center), end]);
      return signal(end);
    };
    return [read([], side), read([sample], kind === 'srs' ? ahead : kind === 'cars' ? 650 : sum(800, 1040))];
  };
  for (const side of [1040, 800]) for (const kind of ['shg', 'cars']) for (const tilt of [5, -5]) {
    const [passes, signals] = made(tilt, kind, side), name = `${kind}, ${side} nm, ${tilt}°`;
    assert.ok(passes > 0.1 && passes < 0.95, `${name}: ${passes}`);
    // The drawn strength of CARS does not follow the share of its Stokes pulses.
    close(signals, kind === 'cars' && side === 1040 ? 0.5 : 0.5 * passes, 1e-3, name);
  }
  // Stimulated Raman: the other beam loses or gains in proportion to the pulses that come.
  for (const side of [1040, 800]) for (const tilt of [5, -5]) {
    const [passes, signals] = made(tilt, 'srs', side);
    close(signals, 1 + (side === 1040 ? -0.5 : 0.5) * passes, 2e-3, `stimulated Raman, ${side} nm, ${tilt}°`);
  }
});

test('stimulated Raman with a beam that never comes is not read before a CARS pair that works', () => {
  for (const order of [[0, 1], [1, 0]]) {
    const channels = [{ kind: 'cars', eff: 0.1 }, { kind: 'srs', transferEff: 0.3 }].map(channel => ({ ...newSampleChannel(channel.kind), ...channel })), sample = place('sample', 400, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: order.map(i => channels[i]) }, 0, 90);
    traceScene([pulsedLine(800), pulsedLine(940, 0, { avgPowerW: 0.1 }), pulsedLine(1040, -200, {}, 200, 90), place('aom', 200, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 6.25, eff: 1, deflect: 0, aperture: 30 }, -100, 90), place('dichroic', 200, { dtype: 'shortpass', cutoff: 1000, length: 80 }, 0, -45), sample]);
    const raman = specimenRamanReading(sample.id, sample.params.channels[0]);
    close(raman.carrierShiftCm, 1e7 / 800 - 1e7 / 940, 1e-6, 'the pair that makes light');
  }
});

test('a beam that its modulator never lets through does not stand in the way of stimulated Raman', () => {
  // 800 nm on the axis; 940 nm, half of its pulses let through; and an arm at 1040 nm that never comes.
  const arm = (wavelength, x, modFreqMHz, phaseNs, cutoff, params = {}) => [pulsedLine(wavelength, -x, params, x, 90), place('aom', x, { modulate: true, modShape: 'square', modFreqMHz, duty: 0.5, phaseNs, eff: 1, deflect: 0, aperture: 30 }, -100, 90), place('dichroic', x, { dtype: 'shortpass', cutoff, length: 80 }, 0, -45)];
  const works = arm(940, 200, 40, 0, 870), closed = { modulator: arm(1040, 400, 80, 6.25, 990), 'slower laser': arm(1040, 400, 40, 12.5, 990, { repRateMHz: 40 }) };
  const read = (elements, center) => {
    const end = place('detector', 900, { aperture: 160 });
    traceScene([pulsedLine(800), ...elements, only(800, center), end]);
    return signal(end);
  };
  const sample = specimenOf(600, 'srs', 0.3), alone = read([...works, sample], 800);
  close(alone, 0.85, 1e-3, 'with the arm that comes');
  for (const [name, extra] of Object.entries(closed)) {
    assert.equal(read([...works, ...extra], 1040), 0, `${name}: closed`);
    for (const elements of [[...works, ...extra], [...extra, ...works]]) close(read([...elements, sample], 800), alone, 1e-9, name);
    // On its own it drives nothing, and the panel says why.
    close(read([...extra, sample], 800), 1, 1e-9, `${name}, on its own`);
    assert.equal(specimenTimingReading(sample.id).state, 'blocked', name);
  }
});

test('two lasers of one colour stay so where glass or a metalens splits their pulses', () => {
  const made = (kind, optic, second) => {
    const pulse = { pulseWidthFs: 50 }, sample = specimenOf(600, kind, 0.1), end = place('detector', 900, { aperture: 160 });
    sample.params.transmitExc = false;
    traceScene([pulsedLine(1030, 0, pulse), ...(second ? [pulsedLine(second, -200, pulse, 200, 90)] : []), place('bs', 200, {}, 0, 90), ...optic, sample, end]);
    return { power: (detectorReading(end.id)?.spectrum || []).reduce((all, line) => all + line.power, 0), warning: channelWarning(sample.params.channels[0], specimenIncidentBeams(sample.id)) };
  };
  const optics = { nothing: [], metalens: [place('metalens', 300, { designWavelength: 1030, f: 3000, focusEff: 100, dia: 40 })], glass: [place('glassrod', 300, { rodlen: 2, dia: 20, material: 'nbk7' })] };
  for (const [name, optic] of Object.entries(optics)) {
    for (const second of [null, 1030]) {
      assert.equal(made('cars', optic, second).power, 0, `CARS, ${name}, ${second}`);
      for (const kind of ['cars', 'srs']) assert.match(made(kind, optic, second).warning, /needs two/, `${kind}, ${name}, ${second}`);
    }
    // Each doubles, and nothing comes on top.
    close(made('shg', optic, 1030).power, 2 * made('shg', optic, null).power, 1e-9, `second harmonic, ${name}`);
    // Another colour does work.
    assert.ok(made('cars', optic, 1200).power > 0.01, `CARS with 1200 nm, ${name}`);
  }
});

test('the panels weigh a CARS pair by the light that its modulators leave', () => {
  const arm = (wavelength, x, cutoff, avgPowerW) => [pulsedLine(wavelength, -x, { avgPowerW }, x, 90), place('dichroic', x, { dtype: 'shortpass', cutoff, length: 80 }, 0, -45)];
  const gate = duty => (duty ? [place('aom', 80, { modulate: true, modShape: 'square', modFreqMHz: 40, duty, phaseNs: 0, eff: 1, deflect: 0, aperture: 30 })] : []);
  for (const [duty, pump] of [[0.5, 870], [null, 800]]) for (const reverse of [false, true]) {
    const arms = [arm(870, 200, 835, 0.8), arm(1040, 400, 950, 1)], sample = specimenOf(600, 'cars', 0.5), elements = [pulsedLine(800), ...gate(duty), ...(reverse ? arms.reverse() : arms).flat(), sample];
    // In watts: the signals are shares of the laser that makes them.
    const watts = [[800, 1], [870, 0.8]].map(([from, power]) => {
      const end = place('detector', 900, { aperture: 160 });
      traceScene([...elements, only(800, 1 / (2 / from - 1 / 1040), 6), end]);
      return signal(end) * power;
    });
    close(watts[0], duty ? 0.25 : 0.5, 2e-3, '650 nm');
    close(watts[1], 0.4, 2e-3, '748 nm');
    traceScene(elements);
    close(specimenTimingReading(sample.id).driverWl, pump, 1e-6, `timing, ${duty}`);
    close(specimenRamanReading(sample.id, sample.params.channels[0]).pump.wl, pump, 1e-6, `Raman, ${duty}`);
  }
});

test('how far two pulses miss each other weakens stimulated Raman, whatever the modulator does meanwhile', () => {
  // The modulator opens while the wide beam reaches it: 0.17 ps later it is already closed for some rays that passed.
  const read = (tilt, delayMm, pulseWidthFs, elements, center, receiverFs = pulseWidthFs) => {
    const wide = { beamMode: 'beam', beamWidth: 6, pulseWidthFs }, end = place('detector', 700, { aperture: 160 });
    traceScene([pulsedLine(800, 0, { ...wide, pulseWidthFs: receiverFs }), pulsedLine(1040, -200, wide, 200, 90), place('aom', 200, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 0.2, eff: 1, deflect: 0, aperture: 30 }, -88, 90 + tilt),
      place('delayline', 200, { delayMm, aperture: 30 }, -60, 90), place('dichroic', 200, { dtype: 'shortpass', cutoff: 900, length: 80 }, 0, -45), ...elements, only(500, center), end]);
    return signal(end);
  };
  for (const width of [200, 500]) for (const delayMm of [0, 0.05]) for (const tilt of [5, -5]) {
    const passes = read(tilt, delayMm, width, [], 1040), late = delayMm / 0.299792458 * 1000, overlap = Math.exp(-4 * Math.LN2 * late ** 2 / (2 * width ** 2));
    assert.ok(passes > 0.1 && passes < 0.95, `${passes}`);
    close(read(tilt, delayMm, width, [specimenOf(400, 'srs', 0.3)], 800), 1 - 0.3 * passes * overlap, 1e-3, `${width} fs, ${delayMm} mm, ${tilt}°`);
  }
  // Nor does it matter how long the other pulse is: the modulator acted on the modulated one.
  for (const [width, receiver] of [[200, 2000], [2000, 200], [1500, 5000]]) for (const tilt of [5, -5]) {
    close(read(tilt, 0, width, [specimenOf(400, 'srs', 0.3)], 800, receiver), 1 - 0.3 * read(tilt, 0, width, [], 1040, receiver), 1e-3, `${width} fs on ${receiver} fs, ${tilt}°`);
  }
});

test('two lasers with overlapping spectra keep their roles where a metalens splits their pulses', () => {
  const lens = (x, y, rot) => place('metalens', x, { designWavelength: 1035, f: 3000, focusEff: 100, dia: 40 }, y, rot);
  const read = (kind, split, swap) => {
    const lasers = swap ? [[1040, 1], [1030, 0.01]] : [[1030, 0.01], [1040, 1]], [first, second] = lasers.map(([wavelength, avgPowerW]) => ({ wavelength, params: { avgPowerW, pulseWidthFs: 50 } }));
    const sample = specimenOf(600, kind, 0.1), end = place('powermeter', 900, { aperture: 160 }), gate = kind === 'srs' ? [place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: 40, duty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 30 })] : [];
    sample.params.transmitExc = kind === 'srs';
    traceScene([pulsedLine(first.wavelength, 0, first.params), ...gate, pulsedLine(second.wavelength, -200, second.params, 200, 90), ...(split.includes(first.wavelength) ? [lens(120, 0, 0)] : []), ...(split.includes(second.wavelength) ? [lens(200, -80, 90)] : []), place('bs', 200, {}, 0, 90), sample, end]);
    const raman = specimenRamanReading(sample.id, sample.params.channels[0]), timing = specimenTimingReading(sample.id);
    // Each line as a share of the laser it comes from.
    const lines = detectorReading(end.id)?.spectrum || [];
    return { lines, pairs: [raman.pump.wl, raman.stokes.wl, raman.colours, Math.min(timing.driverWl, timing.partnerWl), Math.max(timing.driverWl, timing.partnerWl)].map(x => Math.round(x)) };
  };
  const total = lines => lines.reduce((all, line) => all + line.power, 0);
  for (const kind of ['cars', 'shg', 'srs']) for (const swap of [false, true]) {
    const plain = read(kind, [], swap);
    assert.deepEqual(plain.pairs, [1030, 1040, 2, 1030, 1040], kind);
    for (const split of [[1030], [1040], [1030, 1040]]) {
      const one = read(kind, split, swap), name = `${kind}, ${split}, ${swap}`;
      close(total(one.lines), total(plain.lines), 1e-9, name);
      assert.deepEqual(one.pairs, plain.pairs, name);
    }
  }
});

test('the warning looks at the laser that drives stimulated Raman, not at one that never comes', () => {
  // 800 nm at 80 MHz with 940 nm at 40 MHz work; the closed 1040 nm arm is 1 mm longer.
  const works = joinArmAt(940, 200, 870, { repRateMHz: 40 }), closed = [...joinArmAt(1040, 400, 990, {}, 1), place('aom', 400, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 6.25, eff: 1, deflect: 0, aperture: 30 }, -100, 90)];
  for (const elements of [[...works, ...closed], [...closed, ...works]]) {
    const sample = specimenOf(600, 'srs', 0.3), end = place('detector', 900, { aperture: 160 });
    traceScene([pulsedLine(800), ...elements, sample, only(800, 800), end]);
    close(signal(end), 0.75, 1e-3, 'the pump');
    assert.equal(channelWarning(sample.params.channels[0], specimenIncidentBeams(sample.id)), null);
    // Alone, the closed one is what there is to say something about.
    traceScene([pulsedLine(800), ...closed, sample]);
    assert.match(channelWarning(sample.params.channels[0], specimenIncidentBeams(sample.id)), /3\.34 ps apart/);
  }
});

test('a pulse whose colours lie apart is read by those that meet the other beam', () => {
  // A metalens spreads a 20 fs pulse, and only its red part reaches the 1040 nm beam.
  const spread = [pulsedLine(800, 0, { pulseWidthFs: 20 }), place('metalens', 150, { designWavelength: 800, f: 60, dia: 25, focusEff: 100 }, 8)];
  const stokes = [pulsedLine(1040, -403.16, {}, 500, 90), place('dichroic', 500, { dtype: 'shortpass', cutoff: 970, length: 80 }, 104, -45)];
  const third = [pulsedLine(900, 104, { avgPowerW: 0.3 }, -7.16)];
  const read = elements => {
    const sample = place('sample', 900, { aperture: 80, specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('cars'), eff: 0.1 }] }, 100, 90), end = place('detector', 1200, { aperture: 300 }, 100);
    traceScene([...elements, sample, end]);
    const channel = sample.params.channels[0], raman = specimenRamanReading(sample.id, channel), timing = specimenTimingReading(sample.id);
    return { light: signal(end), raman, timing, warning: channelWarning(channel, specimenIncidentBeams(sample.id)) };
  };
  for (const turn of [list => list, list => list.slice().reverse()]) {
    const red = read(turn([...spread, ...stokes]));
    assert.ok(red.light > 0.01, `${red.light}`);
    assert.equal(red.timing.state, 'mixing');
    assert.equal(red.raman.state, 'resolved');
    assert.equal(red.warning, null);
    for (const pump of [red.timing.driverWl, red.raman.pump.wl]) close(pump, 830, 1, 'the colour that does it');
    assert.equal(red.raman.colours, 2);
    // Beside it a weaker laser that meets the Stokes beam fully makes more.
    const both = read(turn([...spread, ...stokes, ...third]));
    assert.deepEqual([both.timing.driverWl, both.raman.pump.wl].map(Math.round), [900, 900]);
    // And on its own the spread pulse, all of it out of reach, says so.
    const missed = read(turn([...spread, pulsedLine(1040, 130, {}, 500)]));
    assert.equal(missed.timing.state, 'apart');
    assert.equal(missed.raman.state, 'apart');
    assert.match(missed.warning, /do not meet/);
  }
});

test('where the strongest colour of a spread pulse is not there, the others take its place', () => {
  // As above, with a slit behind the metalens that a part of the pulse passes.
  const read = (wavelength, { params = {}, dichroic = { dtype: 'shortpass', cutoff: 750 }, more = [], kind = 'cars', gap = 3, slit = 41, line = null, ahead = 0 }) => {
    const sample = place('sample', 900, { aperture: 80, specimenType: 'nonlinear', transmitExc: kind === 'srs', channels: [{ ...newSampleChannel(kind), eff: 0.1, transferEff: 0.3 }] }, 100, 90), end = place('detector', 1200, { aperture: 300 }, 100);
    traceScene([pulsedLine(800, 0, { pulseWidthFs: 20 }), place('metalens', 150, { designWavelength: 800, f: 60, dia: 25, focusEff: 100 }, 8), place('slit', 450, { length: 25, gap }, slit),
      pulsedLine(wavelength, -403.16 + ahead, params, 500, 90), ...more, place('dichroic', 500, { length: 80, ...dichroic }, 104, -45), sample, ...(line ? [place('filter', 1100, { ftype: 'bandpass', center: line, band: 6, length: 300 }, 100)] : []), end]);
    const channel = sample.params.channels[0], raman = specimenRamanReading(sample.id, channel), timing = specimenTimingReading(sample.id);
    return { light: signal(end), lines: (detectorReading(end.id)?.spectrum || []).filter(({ power }) => power > 1e-4).map(line => line.wavelength), shift: raman.carrierShiftCm, pair: [raman.pump?.wl, raman.stokes?.wl, timing?.driverWl, timing?.partnerWl].map(Math.round), warning: channelWarning(channel, specimenIncidentBeams(sample.id)) };
  };
  // 815 nm is longer than 800 nm, but only the 830 nm part of that pulse is there. The
  // slit can cut the rest away without changing anything. So for a laser of 800 nm itself.
  for (const wavelength of [815, 800]) {
    const wide = read(wavelength, {}), narrow = read(wavelength, { gap: 1.6 });
    assert.ok(wide.light > 0.05, `${wavelength} nm: ${wide.light}`);
    close(wide.light, narrow.light, 1e-9, `${wavelength} nm`);
    assert.deepEqual(wide.pair, [wavelength, 830, wavelength, 830]);
    assert.equal(wide.lines.length, 1);
    close(wide.lines[0], cars(wavelength, 830), 0.1, 'on the blue side');
    close(wide.shift, 1e7 / wavelength - 1e7 / 830, 2, 'Raman shift');
    assert.equal(wide.warning, null);
  }
  // Less than 1 nm from the part that is there, two beams are of one colour, and mix as little.
  for (const wavelength of [829, 830, 830.5]) {
    const { light, pair, warning } = read(wavelength, {});
    assert.equal(light, 0, `${wavelength} nm`);
    assert.match(warning, /do not meet/);
    assert.deepEqual(pair, [800, wavelength, 800, wavelength].map(Math.round));
    // Each doubles as if the other came at another time.
    close(read(wavelength, { kind: 'shg' }).light, read(wavelength, { kind: 'shg', params: { pulsePhaseNs: 5 } }).light, 1e-9, `${wavelength} nm, second harmonic`);
  }
  // Its colours can lie on both sides of the other laser. Each keeps its own role: what the
  // 800 nm part does with 815 nm is the same whether the 830 nm part is there or not.
  const both = { slit: 40.5, params: { pulseWidthFs: 5000, beamMode: 'beam', beamWidth: 8 } }, chopped = { ...both, kind: 'srs', line: 800, more: [place('aom', 500, { modulate: true, modShape: 'square', modFreqMHz: 40, duty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 30 }, -200, 90)] };
  const blue = read(815, { ...both, line: cars(800, 815) }).light, pump = read(815, chopped).light;
  assert.ok(blue > 1e-3, `${blue}`);
  close(blue, read(815, { ...both, gap: 1.6, line: cars(800, 815) }).light, 1e-9, '785.5 nm');
  close(pump, read(815, { ...chopped, gap: 1.6 }).light, 1e-9, '800 nm behind stimulated Raman');
  assert.ok(pump < read(815, { ...chopped, more: [] }).light - 1e-3, 'the pump loses');
  // So it is beside a laser wide enough to meet both parts, which are apart all the same.
  const broad = { params: { pulseWidthFs: 5000, beamMode: 'beam', beamWidth: 14 } }, gain = { ...chopped, ...broad, slit: 41, line: 830 };
  close(read(815, { ...broad, line: cars(815, 830) }).light, read(815, { ...broad, gap: 1.6, line: cars(815, 830) }).light, 1e-9, '800.5 nm');
  assert.equal(read(815, { ...broad, line: cars(830, 815) }).light, 0, 'nothing on the red side');
  close(read(815, gain).light, read(815, { ...gain, gap: 1.6 }).light, 1e-9, '830 nm behind stimulated Raman');
  assert.ok(read(815, gain).light > read(815, { ...gain, more: [] }).light + 1e-3, 'the Stokes part gains');
  // Beside a shorter pulse the 800 nm part comes late and the 830 nm part, which makes most,
  // in time: no advice to match the arms, which would lose that one.
  const shorter = read(815, { ...broad, params: { ...broad.params, pulseWidthFs: 1500 } });
  assert.deepEqual(shorter.pair, [815, 830, 815, 830]);
  assert.equal(shorter.warning, null);
  // A modulator is closed for the 800 nm part and open for the 830 nm part.
  const gated = { params: { pulseWidthFs: 5000, beamMode: 'beam', beamWidth: 18 }, dichroic: { dtype: 'longpass', cutoff: 700 }, more: [place('aom', 409.4, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 1.2, eff: 1, deflect: 0, aperture: 30 }, 34.6)] };
  const open = read(650, gated);
  assert.ok(open.light > 0.09, `${open.light}`);
  close(open.light, read(650, { ...gated, gap: 1.6 }).light, 1e-9, 'the closed colour changes nothing');
  assert.deepEqual(open.pair, [650, 830, 650, 830]);
  // A little early, that laser meets the open part too weakly: the closed one has no say.
  const early = gap => read(650, { ...gated, gap, ahead: 1.36 });
  assert.equal(early(3).light, 0);
  assert.match(early(3).warning, /is not drawn: .*1\.36 mm/);
  assert.equal(early(3).warning, early(1.6).warning);
  // Where the modulator blocks the pair, there is no signal left to give a share of.
  const shut = read(815, { params: gated.params, more: gated.more, ahead: 1.36 });
  assert.equal(shut.light, 0);
  assert.match(shut.warning, /a modulator never lets/);
  assert.ok(read(815, { params: gated.params, ahead: 1.36 }).light > 5e-3, 'without it there is');
  // Here the 800 nm part meets the wide beam as well, but too late.
  const late = read(1040, { kind: 'srs', params: { beamMode: 'beam', beamWidth: 12 }, dichroic: { dtype: 'shortpass', cutoff: 970 }, more: [place('aom', 500, { modulate: true, modShape: 'square', modFreqMHz: 40, duty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 30 }, -200, 90)] });
  assert.deepEqual(late.pair.slice(0, 2), [830, 1040]);
  assert.equal(late.warning, null);
});

test('a pulse spread into its colours, half of it late, makes what its two halves make alone', () => {
  // Each half is an arrival of its own, and in each the colours count for themselves. The
  // second laser lies between them in colour and comes with the early or the late half.
  const read = ({ wl, other, h, f, x, fs, width, late, when, wide, longer, ox, side, kind, rate = 80, tilt = 0, dump = false }, block) => {
    const slope = h / f, path = 312 + (x - 260) * Math.hypot(1, slope), at = x - 90, y = slope * (at - 260), axis = slope * (x - 260);
    const pulse = (wavelength, beamWidth, pulseWidthFs) => ({ wavelength, beamMode: 'beam', beamWidth, pulseWidthFs, avgPowerW: 1, repRateMHz: 80 });
    const end = place('detector', x + 50, { aperture: 500 }, axis);
    const specimen = place('sample', x, { aperture: 120, activeThickness: 1, specimenType: 'nonlinear', transmitExc: false, transmission: 1, channels: [{ ...newSampleChannel(kind), eff: 0.2 }] }, axis, 90 + tilt);
    const spread = [place('pulsedlaser', -52, pulse(wl, width, fs), 0.15), place('delayline', 150, { delayMm: late, aperture: 12 }, side),
      place('metalens', 260, { designWavelength: wl, f, dia: 25, focusEff: 100 }, h), ...(block ? [place('beamdump', 90, { aperture: 12 }, block)] : [])];
    const second = [place('pulsedlaser', at + ox, { ...pulse(other, wide, longer), repRateMHz: rate, pulsePhaseNs: (path + when - 250) / 299.792458 }, y - 160, 90), place('bs', at, { size: 60 }, y, 90)];
    const beyond = dump ? [place('beamdump', x + 12, { aperture: 12 }, axis + 6)] : [];
    traceScene([...spread, ...second, specimen, ...beyond, end]);
    const probed = probeBeamsAt(x + 25, axis, 15);
    const all = signal(end), arrivals = new Set(specimenIncidentBeams(specimen.id).filter(beam => beam.originId === spread[0].id).map(beam => /arrival\d/.exec(beam.key)?.[0])).size;
    // Each laser alone doubles in the specimen too.
    const alone = [[...spread, specimen, end], [...second, specimen, end]].map(bench => { traceScene(bench); return signal(end); });
    return { made: all - alone[0] - alone[1], arrivals, probed };
  };
  const slow = { kind: 'cars', wl: 1040, other: 1055, h: 6, f: 200, x: 480, fs: 50, width: 8, late: 10, when: 10, wide: 16, longer: 200, ox: 1.029, side: -6 };
  for (const [name, setup, least] of [
    ['sum frequency', { kind: 'shg', wl: 1040, other: 1055, h: 4, f: 120, x: 416, fs: 30, width: 8, late: 1, when: 1, wide: 16, longer: 200, ox: -1.216, side: -6 }, 0.01],
    ['CARS', slow, 3e-3],
  ]) {
    const whole = read(setup), halves = [6, -6].map(y => read(setup, y).made);
    assert.ok(whole.arrivals > 1, `${name}: ${whole.arrivals} arrivals`);
    assert.ok(whole.made > least, `${name}: ${whole.made}`);
    close(whole.made, halves[0] + halves[1], 1e-9, name);
  }
  // With every second pulse of the other laser, the light carries its own time and duration,
  // of the two colours that make it. On a tilted specimen each ray has another time, so a
  // dump behind it that leaves some of them must not move the pulse.
  for (const dump of [false, true]) {
    const line = read({ ...slow, rate: 40, tilt: 25, dump }).probed.find(beam => Math.abs(beam.wl - 1049.78) < 0.1);
    assert.ok(line, `light at 1049.8 nm, dump: ${dump}`);
    close(line.pulse.repRateMHz, 40, 1e-9, 'rate');
    close(line.pulse.pulseWidthFs, 47.14, 0.01, 'duration');
    close(line.arrivalNs * 299.792458, 515.14045, 1e-3, 'arrival');
  }
});

test('the light, the timing panel and the inline warning agree where a spread pulse is crossed at an angle', () => {
  // An 800 nm pulse that a metalens hardly spreads, crossed by an 812 nm laser. CARS counts
  // the envelope of the pump twice, so who is the pump decides about the overlap.
  const read = ({ degrees, far, y = 6.25, turned = false }) => {
    const angle = degrees * Math.PI / 180;
    const sample = place('sample', 900, { aperture: 240, specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('cars'), eff: 0.1 }] }, 6.25, 90), end = place('detector', 1200, { aperture: 300 }, 6.25);
    const sources = [pulsedLine(800, 0, { pulseWidthFs: 30 }), place('metalens', 150, { designWavelength: 800, f: 60, dia: 25, focusEff: 100 }, 0.5),
      pulsedLine(812, y - far * Math.sin(angle), { pulseWidthFs: 100, beamMode: 'beam', beamWidth: 8 }, 900 - far * Math.cos(angle), degrees)];
    traceScene([...(turned ? sources.reverse() : sources), sample, end]);
    return { light: signal(end), timing: specimenTimingReading(sample.id), warning: channelWarning(sample.params.channels[0], specimenIncidentBeams(sample.id)) };
  };
  for (const turned of [false, true]) {
    // No colours work together: none may do so in the role of another colour.
    const none = read({ degrees: 4, far: 900 - 0.012, turned });
    assert.equal(none.light, 0);
    assert.equal(none.timing.state, 'unsynchronized');
    assert.match(none.warning, /^CARS is not drawn: the two pulses arrive 0\.13 ps apart/);
    // The strongest just do, and so the 820 nm part is a pump as they are.
    const some = read({ degrees: 7, far: 900 - 0.0103, turned });
    close(some.light, 3.825e-3, 1e-6, 'light');
    assert.equal(some.timing.state, 'mixing');
    assert.match(some.warning, /^The 820 \+ 812 nm pair has 10\.8 % temporal overlap for CARS: the two pulses arrive 0\.09 ps apart/);
    // Beside each other: by the wavelengths alone they would not meet.
    const aside = read({ degrees: 7, far: 900 + 0.3165, y: 11.25, turned });
    assert.ok(aside.light > 1e-4, `${aside.light}`);
    close(aside.timing.space, 0.0559, 1e-4, 'overlap in space');
    assert.match(aside.warning, /^The 820 \+ 812 nm pair has 10\.3 % temporal overlap/);
  }
});

test('a modulator that blocks a pulse split into its colours does not take the pulse apart', () => {
  // Three lasers on one axis. The 951 and the 926 nm one never pass their modulators
  // together, so the panel has the 866 and the 926 nm laser to name, whether a metalens has
  // split the pulses into their colours or not.
  const read = split => {
    const lasers = [[950.93, 0.3, 50, 40, 3, true], [865.93, 1, 50, 80, null, true], [925.93, 0.3, 100, 80, 11.3, false]];
    const arms = lasers.flatMap(([wavelength, avgPowerW, pulseWidthFs, repRateMHz, phaseNs, lens], i) => {
      const x = i * 200, put = (type, along, params) => (i ? place(type, x, params, along - x - 250, 90) : place(type, along - 250, params));
      return [put('pulsedlaser', 0, { wavelength, beamMode: 'line', pulseWidthFs, repRateMHz, avgPowerW }),
        ...(phaseNs == null ? [] : [put('aom', 90, { modulate: true, modShape: 'square', modFreqMHz: 40, duty: 0.5, phaseNs, eff: 1, deflect: 0, aperture: 30 })]),
        ...(split && lens ? [put('metalens', 160, { designWavelength: Math.round(wavelength), f: 1e5, focusEff: 100, aperture: 40 })] : []),
        ...(i ? [place('bs', x, {}, 0, 90)] : [])];
    });
    const sample = place('sample', 900, { aperture: 80, specimenType: 'nonlinear', transmitExc: false, transmission: 1, channels: [{ ...newSampleChannel('cars'), eff: 0.4, requireOverlap: false }] }, 0, 90), end = place('detector', 1300, { aperture: 200 });
    traceScene([...arms, sample, end]);
    const { state: found, driverWl, partnerWl } = specimenTimingReading(sample.id);
    return { light: signal(end), found, pair: [driverWl, partnerWl] };
  };
  const whole = read(false), split = read(true);
  assert.deepEqual(whole.pair, [865.93, 925.93]);
  assert.equal(whole.found, 'ignored');
  assert.deepEqual([split.found, split.pair], [whole.found, whole.pair]);
  assert.ok(whole.light > 0.01);
  close(split.light, whole.light, 1e-9, 'light');
});

test('a blocked colour does not take the place of the pair that makes the light', () => {
  // Timing is not checked. The 700 and 770 nm lasers make the light. The modulator blocks the
  // 800 nm pulse, whose strongest colour passes beside them and whose 760 nm part does not.
  for (const turned of [false, true]) {
    const crossing = (wavelength, degrees) => pulsedLine(wavelength, 5.2 - 900 * Math.sin(degrees * Math.PI / 180), { pulseWidthFs: 100 }, 900 - 900 * Math.cos(degrees * Math.PI / 180), degrees);
    const sample = place('sample', 900, { aperture: 240, specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('cars'), eff: 0.1, requireOverlap: false }] }, 6.25, 90), end = place('detector', 1200, { aperture: 300 }, 6.25);
    const bench = [pulsedLine(800, 0, { pulseWidthFs: 30 }), place('aom', 90, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, phaseNs: 6.25, eff: 1, deflect: 0 }),
      place('metalens', 150, { designWavelength: 800, f: 60, dia: 25, focusEff: 100 }, 0.5), crossing(770, 7), crossing(700, -7)];
    traceScene([...(turned ? bench.reverse() : bench), sample, end]);
    close(signal(end), 0.09105, 1e-5, 'light');
    const { state: found, driverWl, partnerWl } = specimenTimingReading(sample.id);
    assert.deepEqual([found, driverWl, partnerWl], ['ignored', 700, 770]);
  }
});

test('the panel says that two rates are not modelled for stimulated Raman beside a channel that works', () => {
  // Stimulated Raman needs rates that are a multiple of each other, also where the timing is
  // not checked. CARS beside it makes light, and the panel still has to say the other.
  const kinds = ['cars', 'srs'];
  for (const order of [kinds, [...kinds].reverse()]) {
    const sample = place('sample', 300, { aperture: 40, specimenType: 'nonlinear', channels: order.map(kind => ({ ...newSampleChannel(kind), requireOverlap: false })) }, 0, 90);
    traceScene([pulsedLine(800), ...joinArm([pulsedLine(1040, 0, { repRateMHz: 76 })]), sample]);
    assert.equal(specimenTimingReading(sample.id).state, 'unsupported', `${order}`);
  }
});
