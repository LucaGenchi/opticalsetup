// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// A pulse that glass or a metalens has split into its colours mixes with a second
// beam like the whole pulse: the other beam gives its share once, not once for
// each colour the pulse is traced as.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { createElement, mixStateText } from '../sketch/js/elements.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';
import { mixOverlap } from '../sketch/js/parametric.js';
import { detectorReading, mixReading, spaceBetween, specimenIncidentBeams, traceScene } from '../sketch/js/raytrace.js';
import { joinArm } from './fixtures/one-axis.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, message, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const glass = (x, y = 0, rot = 0, rodlen = 20) => place('glassrod', x, { rodlen, dia: 30, material: 'nbk7' }, y, rot);
const metalens = (x, y = 0, rot = 0) => place('metalens', x, { designWavelength: 800, f: 1e4, focusEff: 100 }, y, rot);
const crystal = (efficiency, mixEfficiency) => place('crystal', 400, { convert: 'shg', efficiency, mixEfficiency, aperture: 80 });
// A fiber without loss or dispersion; a longer one delays the light (Andrea, #359).
const lossless = (id, x1, x2, y = 0, lengthM = 0) => ({ id, kind: 'fiber', pts: [{ x: x1, y }, { x: x2, y }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM, lossDbPerM: 0, beta2Ps2PerKm: 0,
  out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
// The power behind a crystal, in all and between two wavelengths.
const behind = (elements, crystalAt, far = 200, beams = []) => (lo = 0, hi = Infinity) => {
  const end = place('detector', 400 + far, { aperture: 120 });
  const band = hi < Infinity ? [place('filter', 400 + far / 2, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 })] : [];
  traceScene([...elements, crystalAt, ...band, end], beams);
  return detectorReading(end.id)?.signal ?? 0;
};

// What a crystal that mixes 0.2 makes of a pulse and the 1030 nm laser, and leaves of the
// laser: each part gives as far as it meets the laser, and each copy of the pulse
// (`copyOf`) takes one share of it.
const expected = (elements, at, { fibers = [], copyOf = () => 0 } = {}) => {
  traceScene([...elements, at], fibers);
  const beams = specimenIncidentBeams(at.id), laser = beams.find(beam => Math.abs(beam.wl - 1030) < 1e-6), copies = new Map();
  for (const beam of beams) if (beam !== laser) copies.set(copyOf(beam), [...(copies.get(copyOf(beam)) || []), beam]);
  const met = list => list.reduce((sum, beam) => sum + beam.power * spaceBetween(beam, laser).factor, 0), power = list => list.reduce((sum, beam) => sum + beam.power, 0);
  const takes = [...copies.values()].reduce((sum, list) => sum + 0.2 * met(list) / power(list), 0);
  return { copies: copies.size, takes, made: [...copies.values()].reduce((sum, list) => sum + 0.2 * met(list), 0) + takes };
};

test('a pulse split by glass or a metalens mixes with a second laser as if it were whole', () => {
  for (const beamMode of ['line', 'beam']) for (const [efficiency, mix] of [[0, 0.3], [0.2, 0.3], [0, 0.6]]) {
    for (const optics of [[], [glass(300, -150, 90)], [glass(300, -150, 90, 40)], [metalens(300, -150, 90)]]) {
      // The 800 nm pulse comes from the side and joins the 1030 nm beam at a dichroic.
      const front = [place('cwlaser', -60, { beamMode, beamWidth: 3, wavelength: 1030, avgPowerW: 1 }), place('pulsedlaser', 300, { beamMode, beamWidth: 3, wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -300, 90),
        ...optics, place('dichroic', 300, { cutoff: 900, length: 40 }, 0, -45)];
      const [p800, p1030] = [[730, 870], [960, 1100]].map(band => behind(front, crystal(0, 0))(...band)), read = behind(front, crystal(efficiency, mix)), name = `${beamMode}, ${efficiency}, ${mix}, ${optics[0]?.type || 'nothing'}`;
      const left = (1 - efficiency) * (1 - mix);
      assert.ok(p800 > 0.9 && p1030 > 0.99, name);
      close(read(430, 470), mix * (1 - efficiency) * (p800 + p1030), `${name}: sum frequency`);
      close(read(730, 870), left * p800, `${name}: 800 nm left`);
      close(read(960, 1100), left * p1030, `${name}: 1030 nm left`);
      close(read(), p800 + p1030, `${name}: in all`);
    }
  }
});

test('the two bands a notch leaves of a split pulse each give their share once', () => {
  const notch = x => place('filter', x, { ftype: 'notch', center: 800, band: 3, length: 60 });
  for (const [name, optics] of Object.entries({ notch: [notch(100)], 'metalens, notch': [metalens(60), notch(100)], 'glass, notch': [glass(60), notch(100)], 'notch, glass': [notch(60), glass(110)] })) {
    const front = [place('pulsedlaser', 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 50 }), ...optics], made = behind(front, crystal(0, 0.4))(0, 550);
    const at = crystal(0, 0);
    traceScene([...front, at]);
    const beams = specimenIncidentBeams(at.id), red = beams.filter(beam => beam.wl > 800), blue = beams.filter(beam => beam.wl < 800);
    const sum = list => list.reduce((all, beam) => all + beam.power, 0);
    // Each colour gives 0.4 of itself, shared over the colours of the other band and
    // less where glass has moved the two apart in time.
    const gives = (from, to) => from.reduce((all, a) => all + 0.4 * a.power * to.reduce((met, b) => met + b.power / sum(to) * mixOverlap(a, b).factor, 0), 0);
    assert.ok(red.length && blue.length && made > 0.05, name);
    close(made, gives(red, blue) + gives(blue, red), name);
    assert.ok(made <= 0.4 * sum(beams) + 1e-9, `${name}: no more than its share`);
  }
});

test('two arms of a split pulse stay two partners', () => {
  // The arms arrive 3 mm apart: a second laser gives its share to each, split or not.
  const read = (optics, mirror = (y) => place('mirror', 250, {}, y, 90)) => {
    const front = [place('pulsedlaser', -50, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -150, 45), ...optics, place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [mirror(150 * side), place('delayline', 325, { delayMm: side === 1 ? 3 : 0, aperture: 30 }, 75 * side, -45 * side)]), place('cwlaser', 330, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 })];
    // They leave the crystal 45° to either side, so the detector is close to it.
    const arrives = behind(front, crystal(0, 0), 40)(730, 870), at = crystal(0, 0.2);
    const lines = [[730, 870], [430, 470], [960, 1100]].map(band => behind(front, at, 40)(...band));
    return [arrives, ...lines, mixReading(at.id).space];
  };
  // A filter names the colours it cuts otherwise than those it passes: still two arms (Andrea, #359).
  const band = place('filter', 45, { ftype: 'bandpass', center: 800, band: 14, length: 30 }, -55, 45);
  const pass = { ftype: 'bandpass', center: 805, band: 15, length: 30 };
  // So does a mirror for only part of the pulse, and there is another one in each arm.
  const notch = y => place('dichroic', 250, { dtype: 'notch', center: 800, band: 14, bandRefl: 100, length: 35 }, y, 90);
  for (const [name, optics, mirror] of [['whole', []], ['metalens', [metalens(0, -100, 45)]], ['glass, filter', [glass(0, -100, 45), band]], ['metalens, filter', [metalens(0, -100, 45), band]], ['glass, cutting mirrors', [glass(0, -100, 45)], notch],
    // The filter stands before the glass in one arm and behind it in the other: no colour of one arm is among those of the other.
    ['filters at other places', [glass(175, 75, 45), glass(175, -75, -45), place('filter', 140, pass, 40, 45), place('filter', 210, pass, -110, -45)]],
    // One arm alone holds something that a route names: the splitter is enough (Andrea, #359).
    ['common filter, one metalens', [place('filter', 40, pass, -60, 45), metalens(175, 75, 45)]],
    ['common filter, one glass', [place('filter', 40, pass, -60, 45), glass(175, -75, -45)]]]) {
    // At that angle only part of each arm is where the other laser is.
    const [arrives, left, made, other, space] = read(optics, mirror);
    assert.ok(arrives > 0.5 && space > 0.5 && space < 0.8, `${name}: ${space}`);
    close(left, (1 - 0.2 * space) * arrives, `${name}: 800 nm left`);
    close(made, 0.2 * space * (arrives + 2), `${name}: sum frequency`);
    close(other, 1 - 2 * 0.2 * space, `${name}: 1030 nm left`);
  }
});

test('two orders of one pulse are two partners, whatever else passes the grating', () => {
  // The undiffracted order stays whole, the other is sampled: they share no colour (Andrea, #359).
  // A lens brings the two together on the crystal.
  const front = optic => [place('pulsedlaser', -52, { beamMode: 'line', avgPowerW: 1, wavelength: 800, pulseWidthFs: 50, pol: 0 }), place('filter', 40, { ftype: 'bandpass', center: 805, band: 15, length: 30 }),
    optic, place('lens', 304.5, { f: 47.75, dia: 60 }), place('cwlaser', 340, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const other = place('cwlaser', 275, { beamMode: 'line', avgPowerW: 1, wavelength: 532 }, -22, 180);
  for (const optic of [place('slm', 209, { transmissive: true, length: 60, layers: [{ type: 'grating', orders: '0,1', lines: 100 }] }),
    place('grating', 209, { mode: 'transmission', transmissive: true, orders: '0,1', lines: 100, length: 60 })]) {
    for (const more of [[], [other]]) {
      const name = `${optic.type}, ${more.length} other lasers`, bench = [...front(optic), ...more], at = crystal(0, 0);
      traceScene([...bench, at]);
      const beams = specimenIncidentBeams(at.id), second = beams.find(beam => beam.wl === 1030), pulse = beams.filter(beam => beam.wl > 730 && beam.wl < 870);
      const whole = pulse.reduce((best, beam) => (beam.bw > best.bw ? beam : best)), orders = [[whole], pulse.filter(beam => beam !== whole)];
      const space = beam => spaceBetween(beam, second).factor, sum = (list, of) => list.reduce((all, beam) => all + of(beam), 0);
      // Each order gives 0.2 of itself and takes 0.2 of the other laser, as far as they meet.
      const gives = sum(pulse, beam => 0.2 * beam.power * space(beam)), takes = orders.reduce((all, order) => all + 0.2 * sum(order, beam => beam.power * space(beam)) / sum(order, beam => beam.power), 0);
      assert.ok(orders[1].length > 3 && takes > 0.35, `${name}: ${takes}`);
      const read = behind(bench, crystal(0, 0.2), 80);
      close(read(430, 470), gives + takes, `${name}: sum frequency`);
      close(read(960, 1100), 1 - takes, `${name}: 1030 nm left`);
    }
  }
});

test('one output that an optic hands on in pieces or in coarse samples is one pulse', () => {
  const second = [place('cwlaser', 340, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const pulse = (x, y, rot) => place('pulsedlaser', x, { beamMode: 'line', avgPowerW: 1, wavelength: 800, pulseWidthFs: 50, pol: 0 }, y, rot);
  // Five orders leave an SLM few samples for each, and one order reaches the crystal; an
  // AOTF leaves what it does not select in pieces that touch (Andrea, #359).
  const slm = [pulse(-52, 0, 0), place('slm', 209, { transmissive: true, length: 60, layers: [{ type: 'grating', orders: '1,2,3,4,5', lines: 200 }] }), place('lens', 304.5, { f: 47.75, dia: 60 })];
  const aotf = passband => [pulse(-50, 150, -45), place('aotf', 100, { channels: [{ wl: 800, eff: 0.1 }], passband, showDepleted: true, deflect: 45, aperture: 30 }, 0, -45), place('beamdump', 200, { aperture: 22 }, -100, -45)];
  for (const [name, optics] of [['SLM', slm], ['SLM, metalens', [...slm, metalens(260, 10, 9)]], ['SLM, glass', [...slm, glass(260, 10, 9)]], ['SLM, filter, metalens', [...slm, place('filter', 235, { ftype: 'longpass', cutoff: 795, length: 30 }, 4, 9), metalens(260, 10, 9)]],
    ['AOTF', aotf(2)], ['AOTF, 7 nm', aotf(7)], ['AOTF, metalens', [...aotf(2), metalens(240)]], ['AOTF, glass', [...aotf(2), glass(240)]]]) {
    const front = [...optics, ...second], arrives = behind(front, crystal(0, 0), 80)(730, 870), read = behind(front, crystal(0, 0.2), 80);
    assert.ok(arrives > 0.05, `${name}: ${arrives}`);
    // A lens brings the order back onto the other laser, at an angle.
    const at = crystal(0, 0);
    traceScene([...front, at]);
    const beams = specimenIncidentBeams(at.id), other = beams.find(beam => beam.wl === 1030), meets = beams.reduce((all, beam) => all + (beam === other ? 0 : beam.power * spaceBetween(beam, other).factor), 0);
    assert.ok(meets > 0.8 * arrives, `${name}: ${meets}`);
    close(read(430, 470), 0.2 * meets + 0.2 * meets / arrives, `${name}: sum frequency`);
    close(read(960, 1100), 1 - 0.2 * meets / arrives, `${name}: 1030 nm left`);
  }
});

test('a wide beam divided over two fibers, or by a wave plate in half of it, is two partners', () => {
  const second = [place('cwlaser', 340, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const wide = beamWidth => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth, avgPowerW: 1, wavelength: 800, pulseWidthFs: 50 }, 0.15);
  const [top, bottom] = [lossless('top', 80, 180, -5, 0.2), lossless('bottom', 80, 180, 5, 0.21)], plate = place('hwp', 100, { a: 0, length: 10 }, 5.2);
  for (const [name, optics, fibers, copies, beamWidth = 10] of [['two fibers', [], [top, bottom], 2], ['one fiber', [], [lossless('one', 80, 180, 0, 0.2)], 1, 3], ['half a wave plate', [plate], [], 2], ['half a glass rod', [glass(100, 15)], [], 2],
    // A filter names the band, and half of the beam goes through a splitter and a delay line, the other past them.
    ['half a splitter', [place('filter', 80, { ftype: 'bandpass', center: 800, band: 45, length: 80 }), place('bs', 150, { size: 12.7, ratio: 0.5 }, 6.35), place('delayline', 280, { aperture: 10, delayMm: 10 }, 5)], [], 2], ['nothing', [], [], 1]]) {
    // A lens brings all parts together on the crystal, where the other laser is.
    const focus = place('lens', 230, { f: 170, dia: 60 });
    for (const lens of [[focus], [focus, metalens(225)], [focus, glass(260)], [Object.assign(metalens(230), { params: { ...metalens(230).params, f: 170, dia: 60 } })]]) {
      const label = `${name}, ${lens.map(({ type }) => type).join(' and ')}`, front = [wide(beamWidth), ...optics, ...lens, ...second], at = crystal(0, 0);
      const arrives = behind(front, crystal(0, 0), 200, fibers)(730, 870), read = behind(front, crystal(0, 0.2), 200, fibers);
      traceScene([...front, at], fibers);
      const beams = specimenIncidentBeams(at.id), other = beams.find(beam => beam.wl === 1030), pulse = beams.filter(beam => beam !== other);
      const partOf = beam => (beam.key.includes(':hwp') ? 'plate' : fibers.length > 1 || /glass|splitter/.test(name) ? Math.round(beam.opl / 7) : 'rest'), parts = new Map();
      for (const beam of pulse) parts.set(partOf(beam), [...(parts.get(partOf(beam)) || []), beam]);
      const total = (list, of) => list.reduce((all, beam) => all + of(beam), 0), space = beam => spaceBetween(beam, other).factor;
      const gives = total(pulse, beam => 0.2 * beam.power * space(beam)), takes = [...parts.values()].reduce((all, part) => all + 0.2 * total(part, beam => beam.power * space(beam)) / total(part, beam => beam.power), 0);
      assert.equal(parts.size, copies, label);
      assert.ok(arrives > 0.3 && takes > 0.1 * copies, `${label}: ${arrives}, ${takes}`);
      close(read(430, 470), gives + takes, `${label}: sum frequency`);
      close(read(960, 1100), 1 - takes, `${label}: 1030 nm left`);
    }
  }
});

test('the two beams of a displacer are two partners, each with its colours', () => {
  const front = [place('pulsedlaser', 200, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50, pol: 45 }, -200, 90), place('beamdisplacer', 200, { lengthMm: 20, axisPlane: 'normal', aperture: 20 }, -100, 90),
    place('cwlaser', -60, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }), place('dichroic', 200, { cutoff: 900, length: 40 }, 0, -45)];
  for (const plate of [[], [place('hwp', 200, { a: 0, length: 30 }, -60, 90)]]) {
    const read = behind([...front, ...plate], crystal(0, 0.2)), arrives = behind([...front, ...plate], crystal(0, 0))(730, 870);
    close(arrives, 1, 'both beams arrive');
    close(read(430, 470), 0.2 * 1 + 2 * 0.2, `sum frequency, ${plate.length} plates behind it`);
    close(read(960, 1100), 0.6, '1030 nm left');
  }
});

test('a colour that alone meets a partial mirror is still one of its pulse', () => {
  // Behind a fiber the other colours do not name the mirror at all (Andrea, #359).
  const patch = [{ id: 'patch', kind: 'fiber', pts: [{ x: 120, y: 0 }, { x: 160, y: 0 }], propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 20, out0: { mode: 'diverge', na: 0.0005 }, out1: { mode: 'diverge', na: 0.0005 } }];
  const front = [place('pulsedlaser', 0, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }), metalens(60), place('filter', 190, { ftype: 'bandpass', center: 800, band: 30, length: 60 }),
    place('dichroic', 250, { dtype: 'notch', center: 800, band: 6, bandRefl: 50, length: 60 }, 0, 30), ...joinArm([place('cwlaser', 230, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 })], { at: 340 })];
  for (const beams of [[], patch]) {
    const read = mix => behind(front, crystal(0, mix), 100, beams), arrives = read(0)(730, 870), made = read(0.2)(430, 470);
    assert.ok(arrives > 0.4);
    close(made, 0.2 * arrives + 0.2, `${beams.length} fibers`);
  }
});

test('a pulse split into its colours reads as a whole one through two crystals and with two more lasers', () => {
  // A metalens splits the pulse without loss or delay, a plain lens does not.
  const read = (lens, middle, first) => {
    const elements = [place('pulsedlaser', -200, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50, pol: 45 }), lens, ...middle(),
      ...[[1030, 90, 900], [1550, 150, 1300]].flatMap(([wavelength, x, cutoff]) => [place('cwlaser', x, { beamMode: 'line', wavelength, avgPowerW: 1 }, -140, 90), place('dichroic', x, { dtype: 'shortpass', cutoff, length: 30 }, 0, -45)]),
      place('crystal', 220, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 60, ...first }), place('crystal', 280, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 60 })];
    return [[100, 385], [386, 413], [440, 461], [516.5, 539], [610, 628], [760, 845], [1000, 1060], [1500, 1600]].map(([lo, hi]) => {
      const end = place('detector', 390, { aperture: 80 });
      traceScene([...elements, place('filter', 350, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 80 }), end]);
      return detectorReading(end.id)?.signal ?? 0;
    });
  };
  const displacer = () => [place('beamdisplacer', -80, { lengthMm: 20, axisPlane: 'normal', aperture: 20 })];
  for (const [name, middle] of [['nothing', () => []], ['a displacer', displacer]]) for (const first of [{}, { transmitPump: false }, { efficiency: 0.2 }]) {
    const whole = read(place('lens', -120, { f: 1e4 }), middle, first), split = read(metalens(-120), middle, first);
    assert.ok(whole[2] > 0.05 && whole[3] > 0.05, name);
    whole.forEach((value, i) => close(split[i], value, `${name}, ${JSON.stringify(first)}, band ${i}`, 1e-6));
  }
});

test('light mixed from two beams is one light whichever of them emits it, and two where a filter left two bands', () => {
  // Both lasers go through two crystals; the first keeps back what it does not mix.
  const through = (wavelength, optics, cube, between = [], fibers = []) => (lo = 0, hi = Infinity) => {
    const end = place('detector', 500, { aperture: 80 });
    const band = hi < Infinity ? [place('filter', 450, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 80 })] : [];
    traceScene([place('pulsedlaser', -200, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50, pol: 0 }), ...optics,
      place('cwlaser', 90, { beamMode: 'line', wavelength, avgPowerW: 1, pol: 90 }, -140, 90), cube,
      place('crystal', 200, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 60 }), ...between, place('crystal', 320, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 60 }), ...band, end], fibers);
    return detectorReading(end.id)?.signal ?? 0;
  };
  // 810 nm is among the colours of the pulse, so that now one beam emits and now the other.
  const cube = () => place('pbs', 90, { size: 25.4 }, 0, 90);
  for (const fibers of [[], [lossless('link', 270, 310)]]) for (const lens of [place('lens', -120, { f: 1e4 }), metalens(-120)]) {
    const read = through(810, [lens], cube(), [], fibers);
    close(read(380, 425), 0.4, `${lens.type}, ${fibers.length} fibers, sum frequency`, 1e-9);
    close(read(100, 300), 0, `${lens.type}, ${fibers.length} fibers, of it with itself`, 1e-9);
  }
  // The continuous laser emits the sums with both bands of the pulse: two lights.
  for (const fibers of [[], [lossless('link', 270, 310)]]) {
    const arrives = through(532, [place('filter', -60, { ftype: 'notch', center: 800, band: 14, length: 60 })], place('dichroic', 90, { dtype: 'longpass', cutoff: 650, length: 30 }, 0, -45), [place('filter', 255, { ftype: 'bandpass', center: 320, band: 30, length: 60 })], fibers);
    const [made, left] = [arrives(100, 200), arrives(300, 340)];
    assert.ok(made > 0.09, `${made}`);
    close(made, 0.2 * (made + left), 'the two bands mix with each other', 1e-9);
  }
});

test('mixed light starts anew, and a pulse is named alike whether it is sampled or not', () => {
  // A filter before the lens cuts the pulse. The 810 nm beam, which emits some of the sums, was not cut.
  const sumsWith = lens => {
    const run = (lo, hi) => {
      const end = place('detector', 500, { aperture: 80 });
      traceScene([place('pulsedlaser', -220, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50, pol: 0 }), place('filter', -135, { ftype: 'bandpass', center: 800, band: 30, length: 40 }), lens,
        place('cwlaser', 90, { beamMode: 'line', wavelength: 810, avgPowerW: 1, pol: 90 }, -140, 90), place('pbs', 90, { size: 25.4 }, 0, 90),
        place('crystal', 200, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 60 }), place('crystal', 320, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 60 }),
        place('filter', 450, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 80 }), end]);
      return detectorReading(end.id)?.signal ?? 0;
    };
    return [run(380, 425), run(100, 300)];
  };
  const plain = sumsWith(place('lens', -120, { f: 1e4 })), split = sumsWith(metalens(-120));
  assert.ok(plain[0] > 0.3);
  plain.forEach((value, i) => close(split[i], value, `cut pulse, line ${i}`, 1e-6));
  // Two arms that arrive together, with a metalens in none, one or both of them.
  const armsWith = lensed => {
    const second = crystal(0, 0.2), end = place('detector', 470, { aperture: 160 });
    second.x = 430; second.params.aperture = 100;
    traceScene([place('pulsedlaser', -50, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: 0, aperture: 30 }, 75 * side, -45 * side)]), ...lensed.map(side => metalens(175, 75 * side, 45 * side)),
      place('cwlaser', 330, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }), place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), second, place('filter', 450, { ftype: 'bandpass', center: 225, band: 30, length: 160 }), end]);
    return detectorReading(end.id)?.signal ?? 0;
  };
  for (const lensed of [[], [1], [-1], [1, -1]]) close(armsWith(lensed), 0, `metalens in ${lensed.length} arms`);
});

test('a fiber keeps two mixed pulses of one colour apart', () => {
  // Two arms 3 mm apart make sums with a 532 nm laser, which emits both along its own path:
  // only the pulses tell them apart. Behind a fiber a 1030 nm laser meets both (Andrea, #359).
  const read = (lens, fibers, late, mix = 0.2) => (lo, hi) => {
    const end = place('detector', 740, { aperture: 120 });
    traceScene([place('pulsedlaser', -50, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -150, 45), lens, place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === late ? 3 : 0, aperture: 30 }, 75 * side, -45 * side)]), place('cwlaser', 330, { beamMode: 'line', wavelength: 532, avgPowerW: 1 }),
      place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), place('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 40 }, 0, -45),
      place('cwlaser', 540, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -100, 90), place('crystal', 620, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), place('filter', 680, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 }), end], fibers);
    return detectorReading(end.id)?.signal ?? 0;
  };
  for (const lens of [place('lens', 0, { f: 1e4 }, -100, 45), metalens(0, -100, 45)]) for (const late of [1, -1]) for (const fibers of [[], [lossless('link', 435, 495)]]) {
    const at = read(lens, fibers, late), name = `${lens.type}, ${fibers.length} fibers`;
    // The arms cross the first laser at 45°, so they make less than on one axis.
    const mixed = read(lens, fibers, late, 0)(310, 330);
    assert.ok(mixed > 0.3 && mixed < 0.5, `${name}: ${mixed}`);
    close(at(218, 270), 0.2 * mixed + 2 * 0.2, `${name}: sum frequency`);
    close(at(960, 1100), 0.6, `${name}: 1030 nm left`);
  }
  // A 50 fs pulse in place of the 1030 nm laser meets each of them at its own time, and
  // nothing between the two (Andrea, #363).
  for (const late of [1, -1]) for (const fibers of [[], [lossless('link', 435, 495)]]) {
    const arms = [place('pulsedlaser', -50, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === late ? 3 : 0, aperture: 30 }, 75 * side, -45 * side)]), place('cwlaser', 330, { beamMode: 'line', wavelength: 532, avgPowerW: 1 }),
      place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), place('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 40 }, 0, -45)], at = place('crystal', 620, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 80 });
    traceScene([...arms, at], fibers);
    const arrivals = specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - 319.6) < 3).map(beam => beam.opl + (beam.pulse.phaseNs || 0) * 299.792458).sort((a, b) => a - b), name = `${late}, ${fibers.length} fibers`;
    close(arrivals.at(-1) - arrivals[0], 3, name, 1e-6);
    const read = when => {
      const end = place('detector', 740, { aperture: 120 });
      traceScene([...arms, place('pulsedlaser', 540, { beamMode: 'line', wavelength: 1030, avgPowerW: 1, pulseWidthFs: 50 }, 80 - 52 - when, 90), at, place('filter', 680, { ftype: 'bandpass', center: 244, band: 40, length: 120 }), end], fibers);
      return detectorReading(end.id)?.signal ?? 0;
    };
    close(read(arrivals[0]), read(arrivals.at(-1)), name);
    assert.ok(read(arrivals[0]) > 0.2, name);
    assert.equal(read(arrivals[0] + 1.5), 0, `${name}: between them`);
  }
});

test('two parts of a filtered pulse that nothing sampled stay two partners in a second crystal', () => {
  // Each half has a filter of its own and one of them is delayed; a 532 nm laser makes a sum with each (Andrea, #359).
  const read = (lens, mix, at = [80, 80], band = 14) => (lo, hi) => {
    const end = place('detector', 740, { aperture: 120 });
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, avgPowerW: 1, wavelength: 800, pulseWidthFs: 50 }, 0.15), ...lens, ...[-1, 1].map((side, i) => place('filter', at[i], { ftype: 'bandpass', center: 800, band, length: 10 }, 5 * side)),
      place('delayline', 280, { aperture: 10, delayMm: 10 }, 5), place('cwlaser', 340, { beamMode: 'line', wavelength: 532, avgPowerW: 1 }, -200, 90), place('dichroic', 340, { dtype: 'longpass', cutoff: 650, length: 60 }, 0, -45),
      place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), place('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 60 }, 0, -45),
      place('cwlaser', 540, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -100, 90), place('crystal', 620, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), place('filter', 680, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 }), end]);
    return detectorReading(end.id)?.signal ?? 0;
  };
  // Behind a metalens each filter passes the same one sample of it.
  // Or one filter stands before it and one behind, so that the two halves hold the same band in other samples.
  for (const [lens, at, band] of [[[]], [[place('lens', 0, { f: 1e4 })]], [[metalens(40)]], [[metalens(120)], [80, 160], 24], [[glass(120)], [80, 160], 24]]) {
    const mixed = read(lens, 0, at, band)(310, 330);
    // The halves run beside the 532 nm beam and only partly meet it.
    assert.ok(mixed > 0.04 && mixed < 0.1, `${mixed}`);
    close(read(lens, 0.2, at, band)(218, 270), 0.2 * mixed + 2 * 0.2, 'sum frequency');
    close(read(lens, 0.2, at, band)(960, 1100), 0.6, '1030 nm left');
  }
});

test('a plate on some colours of a pulse that a grating has spread leaves it one partner', () => {
  // The bench stands along the first order. The colours lie side by side, about 4 mm for 20 nm at the plate.
  const angle = Math.asin(0.48), along = (type, x, params, y = 0, rot = 0) => place(type, x * Math.cos(angle) - y * Math.sin(angle), params, x * Math.sin(angle) + y * Math.cos(angle), angle * 180 / Math.PI + rot);
  const front = (plates, beamWidth) => [place('pulsedlaser', -60, { beamMode: beamWidth ? 'beam' : 'line', beamWidth: beamWidth || 1, avgPowerW: 1, wavelength: 800, pulseWidthFs: 30, pol: 0 }), place('grating', 0, { transmissive: true, lines: 600, orders: '1', length: 40 }), ...plates, along('lens', 330, { f: 330 * 90 / 420, dia: 60 }),
    along('cwlaser', 360, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -200, 90), along('dichroic', 360, { dtype: 'shortpass', cutoff: 920, length: 80 }, 0, -45)];
  // A lens brings the colours together again on the crystal, where the other laser is.
  const plate = (y, length) => along('hwp', 300, { a: 0, length }, y), crystalAt = mix => along('crystal', 420, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 });
  const read = (plates, mix, lo, hi, width = 0) => {
    const end = along('detector', 480, { aperture: 200 });
    traceScene([...front(plates, width), crystalAt(mix), along('filter', 460, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 200 }), end]);
    return detectorReading(end.id)?.signal ?? 0;
  };
  for (const [name, plates] of Object.entries({ none: [], all: [plate(0, 40)], 'the middle colour': [plate(0, 6)], 'three colours in the middle': [plate(0, 10)], 'one half': [plate(10.05, 20)], 'both sides': [plate(11, 16), plate(-11, 16)] })) {
    const arrives = read(plates, 0, 700, 900);
    close(arrives, 1, `${name}: all of the pulse arrives`);
    const { made, takes } = expected(front(plates), crystalAt(0));
    assert.ok(takes > 0.1, `${name}: ${takes}`);
    close(read(plates, 0.2, 420, 480), made, `${name}: sum frequency`);
    close(read(plates, 0.2, 980, 1080), 1 - takes, `${name}: 1030 nm left`);
  }
  // A wide beam lets a plate cut through a colour: the parts share their rays, the outer two only by way of the middle one (Andrea, #359).
  for (const width of [4, 10]) for (const plates of [[plate(15, 10), plate(-15, 10)], [plate(0, 10)], [plate(10.05, 20)], [plate(15, 10)]]) for (const order of [plates, plates.slice().reverse()]) {
    close(read(order, 0.2, 420, 480, width), expected(front(order, width), crystalAt(0)).made, `${width} mm, ${order.length} plates`);
  }
  // Also behind a fiber, which sends out rays of its own, and in a second crystal, where all sums run along one ray.
  const at = (x, y = 0) => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) }), link = { ...lossless('link', 0, 0), width: 20, pts: [at(310), at(345)] };
  const twice = (plates, width, mix, lo, hi, fibers = []) => {
    const end = along('detector', 700, { aperture: 160 }), [laser, grating, ...rest] = front(plates, width);
    traceScene([laser, grating, ...rest.slice(0, -2), along('cwlaser', 360, { beamMode: 'line', avgPowerW: 1, wavelength: 532 }, -200, 90), along('dichroic', 360, { dtype: 'longpass', cutoff: 650, length: 80 }, 0, -45), along('crystal', 420, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }),
      along('cwlaser', 540, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -100, 90), along('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 60 }, 0, -45), along('crystal', 600, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), along('filter', 650, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 160 }), end], fibers);
    return detectorReading(end.id)?.signal ?? 0;
  };
  for (const width of [0, 4, 10]) for (const plates of [[], [plate(0, 10)], [plate(0, 40)], [plate(15, 10), plate(-15, 10)]]) {
    const end = along('detector', 500, { aperture: 120 }), name = `${width} mm, ${plates.length} plates`, coupled = mix => {
      traceScene([...front(plates, width), along('crystal', 420, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), along('filter', 460, { ftype: 'bandpass', center: mix ? 450 : 800, band: mix ? 60 : 200, length: 120 }), end], [link]);
      return detectorReading(end.id)?.signal ?? 0;
    };
    assert.ok(coupled(0) > 0.5, name);
    close(coupled(0.2), 0.2 * coupled(0) + 0.2, `${name}, fiber`);
    for (const fibers of [[], [link]]) {
      const sums = twice(plates, width, 0, 300, 340, fibers);
      assert.ok(sums > 0.25, name);
      close(twice(plates, width, 0.2, 218, 270, fibers), 0.2 * sums + 0.2, `${name}, second crystal, ${fibers.length} fibers`);
    }
  }
  // And where the light has been through a fiber or a crystal before the grating.
  const made = [place('pulsedlaser', -180, { beamMode: 'beam', beamWidth: 4, avgPowerW: 1, wavelength: 1200, pulseWidthFs: 30, pol: 0 }), place('cwlaser', -90, { beamMode: 'line', avgPowerW: 1, wavelength: 2400 }, -100, 90), place('dichroic', -90, { dtype: 'shortpass', cutoff: 1600, length: 40 }, 0, -45),
    place('crystal', -40, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 30 })];
  const feed = { ...lossless('feed', -120, -50), width: 12 }, early = width => [place('pulsedlaser', -180, { beamMode: width ? 'beam' : 'line', beamWidth: width || 1, avgPowerW: 1, wavelength: 800, pulseWidthFs: 30, pol: 0 })];
  for (const [name, source, fibers] of [['fiber, line', early(0), [feed]], ['fiber', early(4), [feed]], ['fibers before and behind', early(4), [feed, link]], ['crystal', made, []], ['crystal and fiber', made, [link]]]) for (const plates of [[], [plate(0, 10)], [plate(0, 40)], [plate(10.05, 20)]]) {
    const read = (mix, lo, hi) => {
      const end = along('detector', 500, { aperture: 160 });
      traceScene([...source, ...front(plates, 0).slice(1), along('crystal', 420, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 100 }), along('filter', 460, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 160 }), end], fibers);
      return detectorReading(end.id)?.signal ?? 0;
    };
    const arrives = read(0, 700, 900);
    assert.ok(arrives > 0.3, `${name}: ${arrives}`);
    close(read(0.2, 420, 480), expected([...source, ...front(plates, 0).slice(1)], crystalAt(0), { fibers }).made, `${name}, ${plates.length} plates of ${plates[0]?.params.length || 0} mm`);
  }
});

test('two fibers are two partners however few colours a filter leaves the light of one', () => {
  const pass = (x, y) => place('filter', x, { ftype: 'bandpass', center: 800, band: 15, length: 9.5 }, y), small = (x, y) => place('metalens', x, { designWavelength: 800, f: 1e4, focusEff: 100, dia: 9.5 }, y);
  const fibers = [lossless('top', 60, 180, 5, 0.2), lossless('bottom', 60, 180, -5, 0.21)];
  // Behind the metalens the filter passes one sample alone, before it five.
  for (const [name, optics] of Object.entries({ 'before in both': [pass(205, 5), small(233, 5), pass(205, -5), small(233, -5)], 'behind in one': [pass(205, 5), small(233, 5), small(205, -5), pass(233, -5)], 'one arm whole': [pass(205, 5), small(205, -5), pass(233, -5)] })) {
    const front = [place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, avgPowerW: 1, wavelength: 800, pulseWidthFs: 50 }, 0.15), ...optics, place('lens', 260, { f: 140, dia: 40 }),
      place('cwlaser', 340, { beamMode: 'line', avgPowerW: 1, wavelength: 1030 }, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 920, length: 90 }, 0, -45)];
    const arrives = behind(front, crystal(0, 0), 80, fibers)(700, 900), read = behind(front, crystal(0, 0.2), 80, fibers);
    assert.ok(arrives > 0.4, `${name}: ${arrives}`);
    // The fibers differ by 15 mm of path.
    const { copies, made, takes } = expected(front, crystal(0, 0), { fibers, copyOf: beam => Math.round(beam.opl / 7) });
    assert.ok(copies === 2 && takes > 0.2, `${name}: ${copies}, ${takes}`);
    close(read(410, 490), made, `${name}: sum frequency`);
    close(read(980, 1080), 1 - takes, `${name}: 1030 nm left`);
  }
});

test('the sums made by two parts of a wide pulse are two partners in a second crystal, sampled or not', () => {
  // The steady 532 nm laser emits both sums along the same rays: only the pulses tell them apart.
  const read = (lens, mix, lo, hi) => {
    const end = place('detector', 740, { aperture: 120 });
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, avgPowerW: 1, wavelength: 800, pulseWidthFs: 50 }, 0.15), lens, place('hwp', 80, { a: 0, length: 10 }, 5.2),
      place('cwlaser', 340, { beamMode: 'line', wavelength: 532, avgPowerW: 1 }, -200, 90), place('dichroic', 340, { dtype: 'longpass', cutoff: 650, length: 60 }, 0, -45),
      place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), place('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 60 }, 0, -45),
      place('cwlaser', 540, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -100, 90), place('crystal', 620, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), place('filter', 680, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 }), end]);
    return detectorReading(end.id)?.signal ?? 0;
  };
  for (const lens of [place('lens', 40, { f: 1e4 }), metalens(40), metalens(200)]) {
    // The halves run beside the 532 nm beam and only partly meet it; their sums run on its axis.
    assert.ok(read(lens, 0, 310, 330) > 0.05, `${lens.type}: the sums`);
    close(read(lens, 0.2, 960, 1100), 0.6, `${lens.type}: 1030 nm left`);
  }
});

test('mixed light that a metalens or glass takes apart is one partner in the next crystal', () => {
  // A mirror for a narrow band names some of its colours otherwise, also behind a fiber (Andrea, #359).
  const read = (between, fibers, mix) => (lo, hi) => {
    const end = place('detector', 740, { aperture: 120 });
    traceScene([place('pulsedlaser', -52, { beamMode: 'line', avgPowerW: 1, wavelength: 800, pulseWidthFs: 50 }), place('cwlaser', 340, { beamMode: 'line', wavelength: 532, avgPowerW: 1 }, -200, 90), place('dichroic', 340, { dtype: 'longpass', cutoff: 650, length: 60 }, 0, -45),
      place('crystal', 380, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, transmitPump: false, aperture: 80 }), ...between, place('dichroic', 540, { dtype: 'shortpass', cutoff: 650, length: 60 }, 0, -45),
      place('cwlaser', 540, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -100, 90), place('crystal', 620, { convert: 'shg', efficiency: 0, mixEfficiency: mix, aperture: 80 }), place('filter', 680, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 }), end], fibers);
    return detectorReading(end.id)?.signal ?? 0;
  };
  const split = { metalens: place('metalens', 410, { designWavelength: 320, f: 1000, focusEff: 100 }), glass: glass(410), lens: place('lens', 410, { f: 1000 }) }, notch = reflects => place('dichroic', 500, { dtype: 'notch', center: 320, band: 2, bandRefl: reflects, length: 50 }, 0, 30);
  for (const [name, optic] of Object.entries(split)) for (const reflects of [0, 1, 50]) for (const fibers of [[], [lossless('link', 430, 480)]]) {
    const at = mix => read([optic, notch(reflects)], fibers, mix), arrives = at(0)(300, 340), label = `${name}, ${reflects} %, ${fibers.length} fibers`;
    assert.ok(arrives > 0.2, `${label}: ${arrives}`);
    close(at(0.2)(218, 270), 0.2 * arrives + 0.2, `${label}: sum frequency`);
    close(at(0.2)(960, 1100), 0.8, `${label}: 1030 nm left`);
  }
});

// Two 50 fs lasers of near colours, one along the axis and one from below, joined on a
// beamsplitter: half of each reaches the crystal. `optics` stand in the arms or behind it.
const nearLasers = (wls, { first = [], second = [], both = [] } = {}, power = [1, 1]) => {
  const laser = (i, x, y, rot) => place('pulsedlaser', x, { beamMode: 'line', wavelength: wls[i], avgPowerW: power[i], pulseWidthFs: 50 }, y, rot);
  return [laser(0, -50, 0, 0), laser(1, 200, -250, 90), ...first.map(make => make(100)), ...second.map(make => make(200, -100, 90)), place('bs', 200, { ratio: 0.5 }, 0, 90), ...both.map(make => make(300))];
};
// The same as `behind`, in watts: these lasers need not be equally strong.
const wattsBehind = (elements, crystalAt) => (lo = 0, hi = Infinity) => {
  const meter = place('powermeter', 600, { aperture: 120 }), band = hi < Infinity ? [place('filter', 500, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 })] : [];
  const all = [...elements, crystalAt, ...band, meter];
  traceScene(all);
  return enhancedReading(meter, all)?.detectedPowerW || 0;
};
const lens1030 = (x, y = 0, rot = 0) => place('metalens', x, { designWavelength: 1030, f: 1e5, focusEff: 100, aperture: 60 }, y, rot);
const splitWays = make => ({ first: { first: [make] }, second: { second: [make] }, 'both arms': { first: [make], second: [make] }, behind: { both: [make] } });

test('two lasers of one colour make no sum frequency, whole or split into colours', () => {
  for (const wls of [[1030, 1030], [1030, 1030.5], [1040, 1040.99]]) for (const [optic, make] of Object.entries({ nothing: null, metalens: lens1030, glass })) {
    for (const [where, optics] of Object.entries(make ? splitWays(make) : { '-': {} })) {
      const front = nearLasers(wls, optics), arrives = wattsBehind(front, crystal(0, 0))(), at = crystal(0, 0.3), read = wattsBehind(front, at), name = `${wls}, ${optic}, ${where}`;
      assert.ok(arrives > 0.9, name);
      close(read(0, 700), 0, `${name}: sum frequency`);
      close(read(), arrives, `${name}: in all`);
      assert.equal(mixReading(at.id).state, 'oneBeam', name);
    }
  }
});

test('two lasers whose spectra overlap mix alike, whole or split into colours', () => {
  // Two of them exactly 1 nm apart, the least that mixes.
  for (const wls of [[1030, 1040], [1040, 1030], [1040, 1041], [1041, 1040], [1030, 1031.5], [1030, 1060]]) for (const mixDfg of [false, true]) for (const power of [[1, 1], [1, 0.1]]) {
    const read = optics => {
      const at = crystal(0.1, 0.3), front = nearLasers(wls, optics, power);
      at.params.mixDfg = mixDfg;
      const light = wattsBehind(front, at);
      return [light(0, 700), light(700, 1300), light()];
    };
    // The difference frequency lies near 100 µm, in a band so wide that a little of it is visible.
    const whole = read({}), near = mixDfg ? 1e-3 : 1e-6;
    // Doubling takes 0.1, mixing 0.3 of the rest, and half of that is the difference frequency.
    const arrives = (power[0] + power[1]) / 2, mixed = 0.9 * 0.3 * arrives;
    close(whole[0], 0.1 * arrives + mixed / (mixDfg ? 2 : 1), `${wls}: visible`, near);
    for (const [where, optics] of Object.entries(splitWays(lens1030))) read(optics).forEach((value, i) => close(value, whole[i], `${wls}, difference ${mixDfg}, ${power}, ${where}, ${['visible', 'left', 'in all'][i]}`, i === 2 ? 1e-6 : near));
  }
});

test('one laser cut into separate bands in two arms still mixes', () => {
  const cut = center => (x, y = 0, rot = 0) => place('filter', x, { ftype: 'bandpass', center, band: 14, length: 40 }, y, rot);
  const made = split => {
    // One laser, divided and joined again: both arms are equally long.
    const front = [place('pulsedlaser', -50, { beamMode: 'line', wavelength: 1030, avgPowerW: 1, pulseWidthFs: 50 }, -150), ...(split ? [lens1030(-10, -150)] : []), place('bs', 50, { ratio: 0.5 }, -150, 90),
      cut(1010)(120, -150), place('mirror', 200, {}, -150, -45), place('mirror', 50, {}, 0, -45), cut(1050)(120), place('bs', 200, { ratio: 0.5 }, 0, 90)];
    return [wattsBehind(front, crystal(0, 0))(), wattsBehind(front, crystal(0, 0.3))(0, 700), wattsBehind(front, crystal(0, 0.3))()];
  };
  for (const split of [false, true]) {
    const [arrives, sum, all] = made(split);
    assert.ok(arrives > 0.05, `${split}: ${arrives}`);
    close(sum, 0.3 * arrives, `split ${split}: sum frequency`, 1e-6);
    close(all, arrives, `split ${split}: in all`, 1e-6);
  }
});

test('a filter on one of two lasers of one colour makes them two, also behind a metalens', () => {
  const longpass = cutoff => (x, y = 0, rot = 0) => place('filter', x, { ftype: 'longpass', cutoff, length: 40 }, y, rot);
  const sum = first => { const front = nearLasers([1030, 1030], { first }), at = crystal(0, 0.3); return [wattsBehind(front, at)(0, 700), wattsBehind(front, at)(), wattsBehind(front, crystal(0, 0))()]; };
  // What is left at 1025 nm and up has its middle near 1037 nm; from 1000 nm up it is still the laser's.
  for (const [cutoff, mixing] of [[1025, true], [1031, true], [1000, false]]) for (const optics of [[longpass(cutoff)], [lens1030, x => longpass(cutoff)(x + 40)], [longpass(cutoff), x => lens1030(x + 40)]]) {
    const [made, all, arrives] = sum(optics), name = `${cutoff} nm, ${optics.map(make => make(0).type)}`;
    // Each gives 0.3 of itself, as they meet in full.
    close(made, mixing ? 0.3 * arrives : 0, `${name}: sum frequency`, 0.02);
    close(all, arrives, `${name}: in all`, 1e-6);
  }
});

test('two lasers of one colour make no sum frequency where half of one comes late', () => {
  // Each half is an arrival of its own, of the same colour as the laser it came from.
  const read = (wavelength, delayMm, lens) => {
    const wide = (wl, x, y, rot) => place('pulsedlaser', x, { beamMode: 'beam', beamWidth: 6, wavelength: wl, avgPowerW: 1, pulseWidthFs: 50 }, y, rot);
    const front = [wide(1030, -50, 0, 0), wide(wavelength, 200, -250, 90), place('delayline', 60, { delayMm, aperture: 12 }, 6), ...(lens === 'arm' ? [lens1030(130)] : []), place('bs', 200, { ratio: 0.5 }, 0, 90), ...(lens === 'both' ? [lens1030(280)] : [])], at = crystal(0, 0.3);
    return { sum: wattsBehind(front, at)(0, 700), all: wattsBehind(front, at)(), beams: specimenIncidentBeams(at.id).length };
  };
  for (const delayMm of [0, 5]) for (const lens of ['none', 'arm', 'both']) {
    const { sum, all } = read(1030, delayMm, lens), name = `${delayMm} mm, metalens: ${lens}`;
    close(sum, 0, `${name}: sum frequency`);
    close(all, 1, `${name}: in all`, 1e-6);
    assert.ok(read(1040, delayMm, lens).sum > 0.1, `${name}: 1040 nm mixes`);
  }
  assert.ok(read(1030, 5, 'none').beams > read(1030, 0, 'none').beams, 'two arrivals');
});

test('the colours of a spread pulse count for themselves in a crystal', () => {
  // A metalens spreads an 800 nm pulse. Its 830 nm part meets the second laser at the
  // crystal, its 800 nm part passes beside. A narrower slit takes that one away.
  const read = (wavelength, gap = 3, split = false) => {
    const at = place('crystal', 900, { convert: 'shg', efficiency: 0, mixEfficiency: 0.3, aperture: 80 }, 100), meter = place('powermeter', 1200, { aperture: 300 }, 100);
    const laser = (wl, pulseWidthFs, x, y, rot) => place('pulsedlaser', x, { beamMode: 'line', wavelength: wl, avgPowerW: 1, pulseWidthFs }, y, rot);
    const front = [laser(800, 20, 0, 0, 0), place('metalens', 150, { designWavelength: 800, f: 60, dia: 25, focusEff: 100 }, 8), place('slit', 450, { length: 25, gap }, 41),
      laser(wavelength, 50, 500, -403.16, 90), ...(split ? [lens1030(500, -100, 90)] : []), place('dichroic', 500, { length: 80, dtype: 'shortpass', cutoff: 750 }, 104, -45)];
    const watts = more => { const all = [...front, at, ...more, meter]; traceScene(all); return enhancedReading(meter, all)?.detectedPowerW || 0; };
    const sum = watts([place('filter', 1100, { ftype: 'shortpass', cutoff: 600, length: 300 }, 100)]), all = watts([]), beams = specimenIncidentBeams(at.id).map(({ wl }) => Math.round(wl));
    at.params.mixEfficiency = 0;
    close(all, watts([]), `${wavelength} nm, slit ${gap} mm: in all`, 1e-6);
    return { sum, beams };
  };
  assert.deepEqual(read(1040).beams.sort((a, b) => a - b), [800, 830, 1040], 'the bench');
  // A laser of the colour that the pulse had as a whole mixes with the part that is there,
  // also where a metalens split that laser, which stays one colour.
  for (const wavelength of [800, 815, 1040]) for (const gap of [3, 1.6]) for (const split of [false, true]) assert.ok(read(wavelength, gap, split).sum > 0.1, `${wavelength} nm, slit ${gap} mm`);
  // One of the colour that is there does not.
  for (const wavelength of [829.5, 830, 830.5]) for (const gap of [3, 1.6]) for (const split of [false, true]) close(read(wavelength, gap, split).sum, 0, `${wavelength} nm, slit ${gap} mm`);
});

test('a crystal says whose difference frequency it names', () => {
  // The samples of 1030 nm that a metalens makes reach up to 1070 nm. Beside a laser of
  // that colour they have no difference of their own, and take that of the pulses.
  const text = second => { const at = crystal(0, 0.3); at.params.mixDfg = true; traceScene([...nearLasers([1070, 1030], { second }), at]); return mixStateText(mixReading(at.id)); };
  assert.match(text([]), /^1030 \+ 1070 nm → 524\.8 nm, difference 27550 nm, /);
  assert.match(text([lens1030]), /^1070 \+ 1070 nm → 534\.9 nm, difference 27550 nm \(of the pulses, at 1030 and 1070 nm\), /);
});

test('a filter behind glass or a metalens does not make one colour of two', () => {
  // The first laser behind a 1035 nm longpass has its light near 1044 nm, but the samples it
  // is traced at have their mean within 1 nm of the second laser.
  const longpass = cutoff => (x, y = 0, rot = 0) => place('filter', x, { ftype: 'longpass', cutoff, length: 40 }, y, rot);
  const sum = (wls, first, second = []) => wattsBehind([...nearLasers(wls, { second }), ...first], crystal(0, 0.3))(0, 700);
  const cut = longpass(1035), before = make => [make(60), cut(120)], after = make => [cut(60), make(120)];
  // Glass keeps the slice of every sample, and so the centre of the light in it.
  close(sum([1030, 1046], after(glass), [glass]), 0.16729, 'filter, then glass', 1e-4);
  close(sum([1030, 1046], before(glass), [glass]), 0.16405, 'glass, then filter', 1e-4);
  // The samples of a metalens have none: then the lasers' own wavelengths decide.
  close(sum([1030, 1051], [cut(120)]), 0.20289, 'filter alone', 1e-4);
  close(sum([1030, 1051], before(lens1030)), 0.18388, 'metalens, then filter', 1e-4);
  // Two equal lasers behind equal filters stay one colour, but for a metalens before one of the
  // filters, which cuts five samples more coarsely than the spectrum itself.
  const equal = longpass(1025), other = (x, y, rot) => equal(x, y + 40, rot);
  for (const [name, first, second] of [['filters alone', [equal(120)], [other]], ['glass before one', [glass(60), equal(120)], [other]], ['metalens behind one', [equal(60), lens1030(120)], [other]],
    ['metalens before both', [lens1030(60), equal(120)], [(x, y, rot) => lens1030(x, y - 10, rot), other]]]) close(sum([1030, 1030], first, second), 0, name);
});
