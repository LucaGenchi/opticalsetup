// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// App bootstrap: palette, toolbar, keyboard shortcuts.

import { copyableSelection, pasteObjects } from './clipboard.js';
import { state, changed, onChange, pushUndo, undo, redo, canUndo, canRedo, findSelected, serialize, parseSketch, replaceScene, loadAutosave, replaceRecoveredAutosave } from './state.js';
import {
  registry, categories, createElement, getElementMeta, dataPortDirection, findFreePlacement, DRAWING_TOOL_ALIASES,
  isRotatable,
} from './elements.js';
// Registers the redesigned detector catalogue, the Etalon, and the VIPA
// element onto `registry`. Imported here, not from pwa.js: service-worker
// registration is unrelated, and every Node entry point that validates
// scenes must install the same catalogues (see tools/build-examples.mjs,
// tools/build-community.mjs and scripts/materialize-example-proposal.mjs)
// so the browser and the tooling never disagree about which element types
// exist.
import './detector-instruments.js';
import './etalon.js';
import './vipa.js';
import {
  initCanvas, renderAll, startPlacing, startBeamTool, cancelTool, isPlacing,
  isPolygonDrawing, rotatePlacing, finishBeam, finishPolygon, undoPolygonPoint,
  getViewportDetail, zoomBy, zoomFit, setSelectionCallback, setMeasurementsCallback,
  getPulsePlayback, setPulsePlaying, setPulseSpeed, setMechanicsMode, setPulseDisplayMode, resetPulseTime, clearVoxelPreview,
} from './canvas.js';
import { initInspector, renderInspector, refreshMeasurements } from './inspector.js';
import { buildSVG, exportSVG, exportPNG, exportGIF } from './export.js';
import { examples } from './examples-data.js';
import { community } from './community-data.js';
import { download, esc, manualBeamSVG } from './util.js';
import { buildShareURL, clearSharedSceneURL, copyText, officialShareBase, pinShareURL, sceneParamsFromURL, shareURLForScene, sharedSceneFromURL } from './share.js';
import { APP_RELEASE, archivedRelease, releasePath } from './release.js';
import { qrSVG } from './qr.js';
import { buildExampleProposalIssueURL } from './proposal.js';
import { recommendedTimeScale, nextAutoScale, TIME_SCALES, elementDriveHz } from './timescale.js';
import { initTheme } from './theme.js';
import { componentSearchDocument, prepareSearchDocument, rankSearch } from './search.js';

const $ = id => document.getElementById(id);

// ---------- wiki embed scenes ----------
// Each demo needs a light source (and sometimes a second one, or a probe)
// so the showcased component's actual optical function is visible, not
// just its icon sitting in empty space. The showcased component keeps its
// registry type unique within its own scene, so it can be found again by
// type after the scene is built (see the boot block below).
function mkDemo(type, x, y, rot = 0, params = {}, extra = {}) {
  const e = createElement(type, x, y);
  e.rot = rot;
  Object.assign(e.params, params);
  // A demo is a picture in the wiki: every visitor, and every reload, should
  // see the same one, so its scatterers do not draw a pattern at random.
  if (e.scatterSeed !== undefined) e.scatterSeed = 1;
  Object.assign(e, extra);
  return e;
}

// The two fiber tools are wiki subjects like any component, but they are
// drawn paths rather than registry types, so the demo/deep-link gates below
// have to admit them by name.
const FIBER_DEMOS = new Set(['fiber', 'barefiber']);
// Demo scenes that are not a single component. The autocorrelator's
// cross-correlation mode only means anything with two sources and two arms, so
// it needs a scene of its own rather than the one-source embed the component
// page carries.
const SCENE_DEMOS = new Set(['crosscorrelator', 'crystal-supercontinuum', 'crystal-thg']);

// Fibers are drawn paths (state.beams), not registry elements, so their demo
// scenes return {elements, beams} instead of a bare element array.
function fiberDemo({ bare }) {
  const y = 190;
  return {
    elements: [
      mkDemo('cwlaser', 40, y, 0, { beamMode: 'beam', beamWidth: 6 }),
      mkDemo('lens', 150, y, 0, { f: 30, dia: 20 }),
    ],
    beams: [{
      kind: 'fiber', bare, propagate: true, color: '#e8a800', width: 4,
      // The entry segment has to line up with the incoming beam: coupling is a
      // real acceptance-cone test, and a fiber whose first leg leaves at 40 deg
      // to the source simply refuses the light.
      pts: [{ x: 180, y }, { x: 250, y }, { x: 330, y: y + 70 }, { x: 420, y: y + 70 }],
      inputNA: 0.22, groupIndex: 1.468, lossDbPerM: 0.2,
      out0: { mode: 'diverge', na: 0.12, focal: 20, dia: 6 },
      out1: { mode: 'diverge', na: 0.12, focal: 20, dia: 6 },
    }],
  };
}

const demoScenes = {
  // A white LED is two bands, and the demo shows it: a long-pass filter takes
  // the blue peak out and the spectrometer reads the phosphor band that is left.
  ledsource: () => {
    const sensor = mkDemo('spectrometer', 400, 170);
    return [mkDemo('ledsource', 60, 170),
      mkDemo('filter', 230, 170, 0, { ftype: 'longpass', cutoff: 500 },
        { label: 'long-pass 500 nm', showLabel: true, labelPos: 'b' }),
      sensor,
      mkDemo('display', 400, 275, 0, { sensorId: sensor.id, displayScale: 0.6, displayView: 'spectrum' })];
  },
  eye: () => {
    const eye = mkDemo('eye', 280, 160, 0, { diameter: 30, pupil: 10, focus: 30 });
    return [mkDemo('cwlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 12 }), eye,
      mkDemo('display', 280, 260, 0, { sensorId: eye.id, displayScale: 0.55 })];
  },
  generaldetector: () => {
    const sensor = mkDemo('generaldetector', 350, 160);
    return [mkDemo('pulsedlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 12 }), sensor,
      mkDemo('display', 350, 265, 0, { sensorId: sensor.id, displayScale: 0.6 })];
  },
  display: () => {
    const sensor = mkDemo('powermeter', 350, 160);
    return [mkDemo('cwlaser', 60, 160, 0, { avgPowerW: 0.2, beamMode: 'beam', beamWidth: 12 }),
      mkDemo('filter', 210, 160, 0, { ftype: 'nd', trans: 0.25 }), sensor,
      mkDemo('display', 350, 265, 0, { sensorId: sensor.id, displayScale: 0.65 })];
  },
  delayline: () => [
    mkDemo('pulsedlaser', 60, 180),
    mkDemo('probe', 150, 180, 0, { prop: 'time', timeSpanNs: 1 }),
    mkDemo('delayline', 265, 180, 0, { delayMm: 100 }),
    mkDemo('probe', 380, 180, 0, { prop: 'time', timeSpanNs: 1 }),
    mkDemo('detector', 470, 180),
  ],
  chopper: () => {
    const sensor = mkDemo('detector', 400, 160);
    return [mkDemo('cwlaser', 60, 160),
      mkDemo('chopper', 230, 160, 0, { frequencyHz: 1000, chopDuty: 0.5 }), sensor,
      mkDemo('display', 400, 265, 0, { sensorId: sensor.id, displayScale: 0.55 })];
  },
  crystal: () => [
    mkDemo('pulsedlaser', 60, 160, 0, { wavelength: 1064 }),
    mkDemo('crystal', 220, 160, 0, { convert: 'shg', efficiency: 0.4, transmitPump: true }),
    mkDemo('dichroic', 350, 160, 135, { cutoff: 700 }),
    mkDemo('probe', 430, 160, 0, { prop: 'wl' }),
    mkDemo('probe', 350, 260, 0, { prop: 'wl' }),
    mkDemo('detector', 520, 160),
    mkDemo('detector', 350, 350, 90),
  ],
  // The integrated OPO in its simplest use: a green picosecond pump in, the
  // signal out of the front and the idler out of the port below it, each read
  // by its own probe.
  opo: () => [
    mkDemo('pulsedlaser', 60, 200, 0, { wavelength: 516, pulseWidthFs: 2000, repRateMHz: 80, beamMode: 'line' },
      { label: '516 nm pump · 2 ps', showLabel: true, labelPos: 't' }),
    mkDemo('opo', 300, 200, 0, { signalWl: 800, tuneMode: 'fixed' },
      { label: 'OPO', showLabel: true, labelPos: 't' }),
    mkDemo('probe', 430, 200, 0, { prop: 'wl' }),
    mkDemo('probe', 520, 214, 0, { prop: 'wl' }),
    mkDemo('detector', 600, 200),
    mkDemo('detector', 600, 214),
  ],
  // A pump and a seed into the two rear ports; the three outputs each end on
  // a detector, so the gain, the idler and what the pump lost can be read.
  // Each output leaves at the height of its input: pump above, signal below,
  // the idler between them.
  // 1 µs/s shows the 0.2 MHz pulses meeting in the OPA (also the automatic
  // scale for this rate, stated so the demo does not depend on it).
  opa: () => ({
    timeScaleNs: 1e3,
    elements: [
      mkDemo('pulsedlaser', 60, 182, 0, { wavelength: 515, avgPowerW: 1, pulseWidthFs: 300, repRateMHz: 0.2, beamMode: 'line' },
        { label: 'Pump 515 nm · 1 W', showLabel: true, labelPos: 't' }),
      mkDemo('pulsedlaser', 60, 218, 0, { wavelength: 780, avgPowerW: 0.000001, pulseWidthFs: 300, repRateMHz: 0.2, beamMode: 'line' },
        { label: 'Seed 780 nm · 1 µW', showLabel: true, labelPos: 'b' }),
      mkDemo('opa', 300, 200, 0, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 40, maxDepletion: 0.5 },
        { label: 'OPA', showLabel: true, labelPos: 't' }),
      mkDemo('probe', 375, 218, 0, { prop: 'wl' }),
      mkDemo('probe', 495, 200, 0, { prop: 'wl' }),
      mkDemo('detector', 560, 182, 0, { aperture: 12 }),
      mkDemo('detector', 560, 200, 0, { aperture: 12 }),
      mkDemo('detector', 560, 218, 0, { aperture: 12 }),
    ],
  }),
  // The crystal's other single-beam modes, as extra embeds on its page. The
  // continuum reads its band from the arriving pump: 1035 nm femtosecond
  // pulses in YAG, the near-infrared case a multiplex CARS bench uses.
  'crystal-supercontinuum': () => {
    const spectrometer = mkDemo('spectrometer', 470, 200, 0, { aperture: 30, labelPeaks: false },
      { label: 'spectrometer', showLabel: true, labelPos: 'b' });
    return [
      mkDemo('pulsedlaser', 60, 200, 0, { wavelength: 1035, pulseWidthFs: 270, repRateMHz: 2, beamMode: 'line' },
        { label: '1035 nm · 270 fs', showLabel: true, labelPos: 't' }),
      // The residual pump is dumped so its narrow line does not dwarf the band.
      mkDemo('crystal', 250, 200, 0, { convert: 'sc', scMedium: 'yag', scRange: 'estimate', efficiency: 0.5, transmitPump: false },
        { label: 'YAG · supercontinuum', showLabel: true, labelPos: 't' }),
      spectrometer,
      mkDemo('display', 470, 60, 0, { sensorId: spectrometer.id, displayScale: 1.2, screenOn: true, displayView: 'main' }),
    ];
  },
  // THG is the app's authored conversion proxy: one crystal emitting λ/3 at a
  // set fraction, not a cascaded SHG-plus-SFG design.
  'crystal-thg': () => [
    mkDemo('pulsedlaser', 60, 160, 0, { wavelength: 1030, beamMode: 'line' }, { label: '1030 nm', showLabel: true, labelPos: 't' }),
    mkDemo('crystal', 220, 160, 0, { convert: 'thg', efficiency: 0.3, transmitPump: true },
      { label: 'THG · authored proxy', showLabel: true, labelPos: 't' }),
    mkDemo('dichroic', 350, 160, 135, { cutoff: 700 }),
    mkDemo('probe', 430, 160, 0, { prop: 'wl' }),
    mkDemo('probe', 350, 260, 0, { prop: 'wl' }),
    mkDemo('detector', 520, 160),
    mkDemo('detector', 350, 350, 90),
  ],
  sample: () => [
    mkDemo('cwlaser', 40, 150, 0, { wavelength: 488, beamMode: 'beam', beamWidth: 12 }),
    mkDemo('lens', 150, 150, 0, { f: 60, dia: 25 }),
    mkDemo('sample', 210, 150, 90, {
      specimenType: 'linear', transmitExc: true, transmission: 0.9, aperture: 44,
      channels: [{ kind: 'fluor', wl: 520, eff: 0.35, epi: false, epiRatio: 0.15,
        autoWl: false, autoColor: true, color: '#22c55e', material: 'lipid',
        fluorophore: 'custom', retardance: 90, axis: 45, transferEff: 0.1, requireOverlap: true }],
    }),
    mkDemo('lens', 285, 150, 0, { f: 55, dia: 50 }),
    mkDemo('filter', 345, 150, 0, { ftype: 'longpass', cutoff: 500, length: 50 }),
    mkDemo('pmt', 440, 150, 0, { aperture: 40, gain: 1e5, saturation: 1e6, darkInput: 1e-6 }),
  ],
  stage: () => [
    mkDemo('cwlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 8 }),
    mkDemo('stage', 240, 160, 90, { pzMode: 'xy', pzTravelXY: 16, pzFreqXY: 0.3,
      specimenType: 'linear', transmitExc: true, transmission: 0.8 }),
    mkDemo('detector', 400, 160),
  ],
  objarrow: () => [
    mkDemo('objarrow', 60, 160, 0, { height: 22, spread: 10, showImage: true }),
    mkDemo('lens', 260, 160, 0, { f: 100, dia: 50.8 }),
    mkDemo('textlabel', 395, 220, 0, { text: 'Image: 1:1, inverted', fontSize: 12 }),
  ],
  probe: () => [
    mkDemo('sclaser', 60, 180),
    mkDemo('probe', 240, 180, 0, { prop: 'spectrum' }),
    mkDemo('detector', 430, 180),
  ],
  figureframe: () => [
    mkDemo('cwlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 12 }),
    mkDemo('lens', 200, 160, 0, { f: 80 }),
    mkDemo('detector', 340, 160, 0, { aperture: 40 }),
    mkDemo('figureframe', 205, 160, 0, { w: 370, h: 180 }),
  ],
  highlight: () => [
    mkDemo('cwlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 12 }),
    mkDemo('lens', 220, 160, 0, { f: 80 }),
    mkDemo('detector', 380, 160, 0, { aperture: 40 }),
    mkDemo('highlight', 220, 160, 0, { w: 110, h: 100 }),
  ],
  // A slowly scanning galvo walks the focus of a lens sideways; the zoom
  // on the focal plane shows the walk, and its scale bar how far it goes.
  zoom: () => [
    mkDemo('cwlaser', 40, 230, 0, { beamMode: 'beam', beamWidth: 6 }),
    mkDemo('galvo', 150, 230, 45, { scanMode: 'sine', scanAmplitude: 2, scanFrequencyHz: 0.3 }),
    mkDemo('lens', 150, 130, 90, { f: 70 }),
    mkDemo('zoom', 150, 60, 0, { w: 14, mag: 5, insetX: 140, insetY: 50 }),
  ],
  // A ruler reads a lens's focal length off the bench, from the lens to
  // where the beam crosses.
  ruler: () => [
    mkDemo('cwlaser', 40, 220, 0, { beamMode: 'beam', beamWidth: 16 }),
    mkDemo('lens', 160, 220, 0, { f: 100, dia: 30 }),
    mkDemo('ruler', 210, 262, 0, { len: 100, text: '$f = {value}$', labelSide: 'below', ticks: true }),
  ],
  // A goniometer reads the fold angle at a mirror, its arms along the
  // incoming and the reflected beam.
  goniometer: () => [
    mkDemo('cwlaser', 40, 220, 0, { beamMode: 'beam', beamWidth: 8 }),
    mkDemo('mirror', 300, 220, 45, { length: 25.4 }),
    mkDemo('goniometer', 300, 220, 180, { angle: -90, armA: 80, armB: 80, text: '$\\theta = {value}$', decimals: 0 }),
  ],
  box: () => [
    mkDemo('cwlaser', 60, 160),
    mkDemo('box', 230, 160, 0, { text: 'Enclosure', behavior: 'block' }),
    mkDemo('detector', 400, 160),
  ],
  gascell: () => [
    mkDemo('cwlaser', 60, 160),
    mkDemo('gascell', 235, 160, 0, { windowLeft: true, windowRight: true }),
    mkDemo('detector', 400, 160),
  ],
  window: () => [
    mkDemo('cwlaser', 60, 160, 0, { beamMode: 'beam', beamWidth: 10 }),
    mkDemo('window', 230, 160),
    mkDemo('detector', 400, 160),
  ],
  fiber: () => fiberDemo({ bare: false }),
  barefiber: () => fiberDemo({ bare: true }),
  mirror: () => [
    mkDemo('cwlaser', 60, 150, 0),
    mkDemo('mirror', 220, 150, 45, { length: 50.8 }),
  ],
  lens: () => [
    mkDemo('cwlaser', 60, 220, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('lens', 220, 220, 0, { f: 100, dia: 40 }),
    mkDemo('box', 320, 220, 0, { text: '', w: 2, h: 60, behavior: 'block', fill: '#c9d4e0' }, { label: 'focus (f = 100 mm)', showLabel: true, labelPos: 't' }),
  ],
  lensc: () => [
    mkDemo('cwlaser', 60, 220, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('lensc', 220, 220, 0, { f: -100, dia: 40 }),
    mkDemo('box', 340, 220, 0, { text: '', w: 2, h: 2, behavior: 'pass', fill: '#c9d4e0' }, { label: 'diverges — virtual image on the source side', showLabel: true, labelPos: 't' }),
  ],
  thicklens: () => [
    mkDemo('cwlaser', 60, 220, 0, { wavelength: 532, beamMode: 'beam', beamWidth: 48 }),
    mkDemo('thicklens', 240, 220, 0, {
      r1: 60, r2: -60, thickness: 12, dia: 50.8, glass: 'nbk7', transmission: 1,
    }, { label: 'f/1.2 spherical singlet', showLabel: true, labelPos: 't' }),
    mkDemo('box', 370, 220, 0, { text: '', w: 4, h: 110, behavior: 'block', fill: '#f2f3f5' }, {
      label: 'screen beyond the caustic', showLabel: true, labelPos: 'r',
    }),
  ],
  telescope: () => [
    mkDemo('cwlaser', 60, 300, 0, { beamMode: 'beam', beamWidth: 10 }),
    mkDemo('telescope', 280, 300, 0, { f1: 50, f2: 150, dia: 50.8 }),
    mkDemo('box', 460, 300, 0, { text: '', w: 2, h: 2, behavior: 'pass', fill: '#c9d4e0' }, { label: 'still parallel — 3× wider', showLabel: true, labelPos: 't' }),
  ],
  objective: () => [
    // The beam is sized to fill the 2fNA back pupil exactly, so the demo shows
    // the objective working at its full rated NA — narrow the laser and the
    // inspector's effective-NA readout drops with it.
    mkDemo('cwlaser', 60, 300, 0, { beamMode: 'beam', beamWidth: 24 }),
    mkDemo('objective', 300, 300, 0, { efl: 10, immersion: 'oil', na: 1.2 }),
    mkDemo('sample', 329, 300, 90, {}, { label: '20× · NA 1.20 · oil', showLabel: true, labelPos: 't' }),
  ],
  bs: () => [
    mkDemo('cwlaser', 60, 200, 0),
    mkDemo('bs', 220, 200, 0, { ratio: 0.5 }),
    mkDemo('detector', 380, 200, 0, {}, { label: 'transmitted', showLabel: true }),
    mkDemo('detector', 220, 60, -90, {}, { label: 'reflected', showLabel: true, labelPos: 'l' }),
  ],
  dichroic: () => [
    mkDemo('cwlaser', 60, 220, 0, { wavelength: 650 }, { label: '650 nm', showLabel: true }),
    mkDemo('cwlaser', 260, 60, 90, { wavelength: 450 }, { label: '450 nm', showLabel: true, labelPos: 'l' }),
    mkDemo('dichroic', 260, 220, -45, { length: 50.8 }, { label: 'Long pass 550 nm', showLabel: true, labelPos: 'r' }),
    mkDemo('textlabel', 90, 330, 0, {
      text: 'Reflects any wavelength below 550 nm, transmits any wavelength above 550 nm.', fontSize: 12,
    }),
  ],
  filter: () => [
    mkDemo('pulsedlaser', 40, 200, 0, { wavelength: 532, transformLimited: false, bandwidth: 10, showPulse: false }, { label: '532 nm laser with 10 nm bandwidth', showLabel: true }),
    mkDemo('probe', 150, 200, 0, { prop: 'spectrum' }),
    mkDemo('filter', 260, 200, 0, { ftype: 'bandpass', center: 532, band: 2 }, { label: '532 - 2 nm bandpass filter', showLabel: true }),
    mkDemo('probe', 370, 200, 0, { prop: 'spectrum' }),
    mkDemo('detector', 460, 200, 0),
  ],
  etalon: () => [
    mkDemo('pulsedlaser', 40, 200, 0, { wavelength: 532, transformLimited: false, bandwidth: 60, showPulse: false }, { label: '532 nm laser with 60 nm bandwidth', showLabel: true }),
    mkDemo('probe', 150, 200, 0, { prop: 'spectrum' }),
    mkDemo('etalon', 260, 200, 0, { fsr: 8 }, { label: '532 nm etalon, 8 nm FSR', showLabel: true }),
    mkDemo('probe', 370, 200, 0, { prop: 'spectrum' }),
    mkDemo('detector', 460, 200, 0),
  ],
  vipa: () => [
    mkDemo('pulsedlaser', 30, 200, 0, { wavelength: 532, transformLimited: false, bandwidth: 60, beamMode: 'line', showPulse: false }, { label: '532 nm laser with 60 nm bandwidth', showLabel: true }),
    mkDemo('probe', 120, 200, 0, { prop: 'spectrum' }),
    mkDemo('vipa', 250, 192.65, 0, {
      fsr: 0.002, bandwidth: 0.00185, tilt: 12, windowSize: 1.5, aperture: 90,
    }, { label: 'VIPA — same spectrum leaks out at different points', showLabel: true, labelPos: 't' }),
    mkDemo('box', 460, 200, 0, { text: '', w: 10, h: 200, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen — one input beam, many spatially fanned-out outputs', showLabel: true, labelPos: 'r' }),
  ],
  prism: () => [
    mkDemo('sclaser', 60, 200, 0, { scMin: 400, scMax: 700, showPulse: false }),
    mkDemo('prism', 220, 206, 0, { apex: 55, psize: 50 }),
    mkDemo('box', 480, 405, 0, { text: '', w: 10, h: 150, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen', showLabel: true, labelPos: 'r' }),
  ],
  grating: () => [
    mkDemo('sclaser', 60, 200, 0, { scMin: 400, scMax: 700, showPulse: false }),
    mkDemo('grating', 220, 200, 0, { orders: '-1,0,1', transmissive: true }),
    mkDemo('box', 340, 200, 0, { text: '', w: 10, h: 260, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen', showLabel: true, labelPos: 'r' }),
  ],
  freeglass: () => [
    mkDemo('cwlaser', 40, 200, 0, { wavelength: 550, beamMode: 'line' }),
    mkDemo('freeglass', 230, 205, 20, { scale: 1.6, ior: 2 }),
    mkDemo('box', 430, 200, 0, { text: '', w: 10, h: 160, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen — beam bends at entry and exit', showLabel: true, labelPos: 'r' }),
  ],
  diffuser: () => [
    mkDemo('cwlaser', 60, 200, 0),
    mkDemo('diffuser', 220, 200, 0, { div: 18 }),
    mkDemo('box', 420, 200, 0, { text: '', w: 10, h: 220, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen — scattered into a cone', showLabel: true, labelPos: 'r' }),
  ],
  glassrod: () => [
    mkDemo('pulsedlaser', 30, 200, 0, {
      repRateMHz: 80, pulseWidthFs: 100,
    }, { label: 'pulsed laser', showLabel: true }),
    mkDemo('glassrod', 220, 200, 0, { rodlen: 100, ior: 2.3 }, { label: 'n = 2.3 — watch the packet lag inside', showLabel: true, labelPos: 't' }),
  ],
  polarizer: () => [
    mkDemo('cwlaser', 60, 200, 0, { pol: 0 }),
    mkDemo('probe', 150, 200, 0, { prop: 'pol' }),
    mkDemo('polarizer', 240, 200, 0, { pangle: 90 }),
    mkDemo('detector', 360, 200, 0, {}, { label: 'transmitted power', showLabel: true }),
  ],
  // A waveplate alone shows nothing: it changes a state, not a path or an
  // intensity. Each of these pairs the element with a probe reading the state
  // before it and something that turns the change into a visible result.
  hwp: () => [
    mkDemo('cwlaser', 40, 200, 0, { pol: 0 }),
    mkDemo('polarizer', 120, 200, 0, { pangle: 0 }),
    mkDemo('hwp', 210, 200, 0, { a: 22.5 }),
    mkDemo('probe', 280, 200, 0, { prop: 'pol' }, { label: 'rotated 45°', showLabel: true, labelPos: 't' }),
    mkDemo('polarizer', 350, 200, 0, { pangle: 45 }, { label: 'analyzer at 45°', showLabel: true, labelPos: 'b' }),
    mkDemo('detector', 460, 200, 0, {}, { label: 'full power through', showLabel: true }),
  ],
  qwp: () => [
    mkDemo('cwlaser', 40, 200, 0, { pol: 0 }),
    mkDemo('polarizer', 130, 200, 0, { pangle: 0 }),
    mkDemo('qwp', 230, 200, 0, { a: 45 }),
    mkDemo('probe', 310, 200, 0, { prop: 'pol' }, { label: 'now circular', showLabel: true, labelPos: 't' }),
    mkDemo('polarimeter', 430, 200, 0, {}, { label: 'Stokes readout', showLabel: true }),
  ],
  // A Faraday rotator turns the state like a half-wave plate would, so the
  // same pairing shows it: 20.94 mm of TGG at 1 T turns 1064 nm light by −45°.
  faraday: () => [
    mkDemo('cwlaser', 40, 200, 0, { pol: 0, wavelength: 1064 }),
    mkDemo('polarizer', 120, 200, 0, { pangle: 0 }),
    mkDemo('faraday', 210, 200, 0, { lengthMm: 20.94, fieldT: 1 }),
    mkDemo('probe', 290, 200, 0, { prop: 'pol' }, { label: 'turned −45°', showLabel: true, labelPos: 't' }),
    mkDemo('polarizer', 360, 200, 0, { pangle: 135 }, { label: 'analyzer at 135°', showLabel: true, labelPos: 'b' }),
    mkDemo('detector', 470, 200, 0, {}, { label: 'full power through', showLabel: true }),
  ],
  // A beam displacer splits diagonal light into two beams side by side:
  // 30 mm of calcite cut at 45° walks the p beam off by 3.3 mm at 633 nm.
  beamdisplacer: () => [
    mkDemo('cwlaser', 40, 200, 0, { pol: 45, wavelength: 632.8, beamMode: 'line' }),
    mkDemo('beamdisplacer', 220, 200, 0, { lengthMm: 30, axisDeg: 45 }),
    mkDemo('probe', 330, 200, 0, { prop: 'pol' }, { label: 'ordinary: s', showLabel: true, labelPos: 'b' }),
    mkDemo('probe', 330, 196.75, 0, { prop: 'pol' }, { label: 'extraordinary: p', showLabel: true, labelPos: 't' }),
  ],
  pbs: () => [
    mkDemo('cwlaser', 40, 200, 0, { pol: 0 }),
    mkDemo('polarizer', 120, 200, 0, { pangle: 0 }),
    mkDemo('hwp', 200, 200, 0, { a: 22.5 }, { label: 'rotate to split', showLabel: true, labelPos: 't' }),
    mkDemo('pbs', 320, 200, 0, { size: 25.4 }),
    mkDemo('detector', 450, 200, 0, {}, { label: 'transmitted (horizontal)', showLabel: true }),
    mkDemo('detector', 320, 90, 270, {}, { label: 'reflected (vertical)', showLabel: true, labelPos: 't' }),
  ],
  isolator: () => [
    mkDemo('cwlaser', 40, 200, 0, {}),
    mkDemo('isolator', 190, 200, 0, {}, { label: 'passes forward', showLabel: true, labelPos: 't' }),
    mkDemo('detector', 300, 200, 0, {}, { label: 'forward beam arrives', showLabel: true }),
    mkDemo('cwlaser', 560, 300, 180, {}, { label: 'a return beam', showLabel: true, labelPos: 't' }),
    mkDemo('isolator', 330, 300, 0, {}, { label: 'blocks the reverse', showLabel: true, labelPos: 'b' }),
    mkDemo('detector', 150, 300, 180, {}, { label: 'nothing gets back', showLabel: true, labelPos: 'l' }),
  ],
  // Beam blocks only show what they do when there is a beam to stop and
  // something on the far side that stops receiving it.
  beamdump: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 10 }),
    mkDemo('bs', 200, 200, 90, { ratio: 0.5 }),
    mkDemo('detector', 380, 200, 0, {}, { label: 'kept port', showLabel: true }),
    mkDemo('beamdump', 200, 330, 90, { aperture: 22 }, { label: 'unused port ends here', showLabel: true, labelPos: 'b' }),
  ],
  slit: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 30 }),
    mkDemo('slit', 220, 200, 0, { gap: 8, length: 50.8 }, { label: 'passes 8 mm of a 30 mm beam', showLabel: true, labelPos: 't' }),
    mkDemo('camera', 400, 200, 0, { ch: 40, pixels: 40 }, { label: 'trimmed beam', showLabel: true }),
  ],
  blocker: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 10 }),
    mkDemo('bs', 220, 200, 90, { ratio: 0.5 }),
    mkDemo('detector', 400, 200, 0, {}, { label: 'the branch you want', showLabel: true }),
    mkDemo('blocker', 220, 320, 0, { w: 40, h: 16 }, { label: 'absorbs, but never drawn in an export', showLabel: true, labelPos: 'b' }),
  ],
  // The SLM's point is that the pattern and the leftover specular beam leave
  // in different directions, so the demo needs a pattern AND the 0th order on.
  slm: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 8 }),
    mkDemo('slm', 300, 200, 45, {
      length: 40, zeroOrder: true, zeroFrac: 0.15,
      layers: [{ type: 'grating', lines: 600, orders: '1' }],
    }, { label: 'grating pattern, 15% left undiffracted', showLabel: true, labelPos: 'b' }),
    // The 45 deg SLM reflects at x=287, not at its element origin, so the dump
    // sits there rather than under the element's centre.
    mkDemo('beamdump', 287, 70, 90, { aperture: 30 }, { label: '0th order, dumped', showLabel: true, labelPos: 'r' }),
  ],
  // The DMD's whole point is that ON and OFF leave in different directions, so
  // the demo shows the OFF order and terminates it the way a real setup must.
  dmd: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 16 }),
    mkDemo('dmd', 300, 200, 45, { length: 40, tilt: 12, pitch: 8, duty: 0.5, routeOff: true },
      { label: '±12° mirrors — ON and OFF leave 48° apart', showLabel: true, labelPos: 'b' }),
    // At 12 deg tilt the ON beam leaves at -66 deg and the OFF at -114 deg, so
    // they cross y=70 at x=345 and x=232 respectively.
    mkDemo('detector', 345, 70, 294, { aperture: 40 }, { label: 'ON beam', showLabel: true, labelPos: 'r' }),
    mkDemo('beamdump', 232, 70, 0, { aperture: 34 }, { label: 'OFF beam, dumped', showLabel: true, labelPos: 'l' }),
  ],
  // Defocus only reads as a correction if something measures it, so the demo
  // folds the beam off a curved DM straight into a wavefront sensor.
  dm: () => [
    mkDemo('cwlaser', 60, 200, 0, { beamMode: 'beam', beamWidth: 24 }),
    mkDemo('dm', 350, 200, 45, { length: 50, f: 180, steer: 0 },
      { label: 'concave, f = 180 mm', showLabel: true, labelPos: 'b' }),
    mkDemo('wavefrontdetector', 345, 100, 267, { aperture: 40 },
      { label: 'reads the corrected wavefront', showLabel: true, labelPos: 'r' }),
  ],
  // The AOTF's real job is selecting several lines out of a broad source, so
  // the demo takes three from a supercontinuum and dumps the remainder.
  aotf: () => [
    mkDemo('sclaser', 60, 250, 0, { scMin: 420, scMax: 700, beamMode: 'beam', beamWidth: 10, showPulse: true },
      { label: 'supercontinuum', showLabel: true, labelPos: 't' }),
    mkDemo('aotf', 400, 250, 0, {
      aperture: 26, deflect: 14, showDepleted: true, modMode: 'static', modFreqHz: 1000,
      passband: 4,
      channels: [{ wl: 488, eff: 0.9 }, { wl: 532, eff: 0.9 }, { wl: 633, eff: 0.9 }],
    }, { label: '488 · 532 · 633 nm selected', showLabel: true, labelPos: 't' }),
    mkDemo('spectrometer', 760, 250, 0, { aperture: 40 }, { label: 'the selected lines', showLabel: true, labelPos: 'r' }),
    // The 14 deg depleted branch crosses x=700 at y=325, not at the 345 a
    // quick reading of the geometry suggests.
    mkDemo('beamdump', 700, 325, 14, { aperture: 44 }, { label: 'depleted beam, dumped', showLabel: true, labelPos: 'b' }),
  ],
  // Transmissive by default, so the demo reads left to right: a wide beam in,
  // a blazed deflection out, and the undiffracted leakage terminated.
  textlabel: () => [
    mkDemo('textlabel', 40, 60, 0, {
      text: '# Beam path notes\n'
        + 'Annotations are **diagram only** and never touch the traced rays.\n'
        + '\n'
        + '- pump *1030 nm*, 200 fs\n'
        + '- signal *515 nm* after the crystal\n'
        + '- residual GDD `+1200 fs^2`\n'
        + '- phase $\\Delta\\phi = \\frac{2\\pi}{\\lambda}\\,n L$\n'
        + '\n'
        + 'LaTeX formulas go between dollar signs; on a line of their own, between two:\n'
        + '$$n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2$$\n'
        + '\n'
        + '> Double-click any label to edit its Markdown on the canvas.\n'
        + '\n'
        + 'Plain addresses stay clickable: https://doi.org/10.1007/BF01019693',
      fontSize: 13,
    }),
  ],
  // A real fluorescence detection chain, because that is what the tube is
  // for: focus the excitation into a slide, block it after the specimen, and
  // let the PMT amplify what little fluorescence the collection lens picked
  // up. The signal reaching the photocathode is ~2e-3 of relative weight --
  // faint enough that a plain photodetector would report it as 0.00.
  pmt: () => {
    const tube = mkDemo('pmt', 440, 150, 0, { aperture: 40, gain: 1e5, saturation: 1e6, darkInput: 1e-6 });
    return [
      mkDemo('cwlaser', 40, 150, 0, { wavelength: 488, beamMode: 'beam', beamWidth: 12 },
        { label: '488 nm excitation', showLabel: true, labelPos: 't' }),
      mkDemo('lens', 150, 150, 0, { f: 60, dia: 25 }, { label: 'focus into the slide', showLabel: true, labelPos: 'b' }),
      mkDemo('sample', 210, 150, 90, {
        specimenType: 'linear', transmitExc: true, transmission: 0.9, aperture: 44,
        channels: [{
          kind: 'fluor', wl: 520, eff: 0.35, epi: false, epiRatio: 0.15, autoWl: false,
          autoColor: true, color: '#22c55e', material: 'lipid', fluorophore: 'custom',
          retardance: 90, axis: 45, transferEff: 0.1, requireOverlap: true,
        }],
      }, { label: 'fluorescent slide', showLabel: true, labelPos: 't' }),
      mkDemo('lens', 285, 150, 0, { f: 55, dia: 50 }, { label: 'collect emission', showLabel: true, labelPos: 'b' }),
      mkDemo('filter', 345, 150, 0, { ftype: 'longpass', cutoff: 500, length: 50 },
        { label: 'blocks the excitation', showLabel: true, labelPos: 't' }),
      tube,
      mkDemo('display', 440, 272, 0, { sensorId: tube.id, displayScale: 0.55 }),
    ];
  },
  // A calibrated Watts reading, and where it actually comes from: the linked
  // screen converts relative weight using the laser's own Average power
  // field (200 mW here), so the 25% ND filter's real attenuation shows up as
  // a real 50 mW on the display -- not just a smaller relative number.
  powermeter: () => {
    const meter = mkDemo('powermeter', 350, 150, 0, { aperture: 30 });
    return [
      mkDemo('cwlaser', 40, 150, 0, { beamMode: 'beam', beamWidth: 14, avgPowerW: 0.2 },
        { label: '200 mW source', showLabel: true, labelPos: 't' }),
      mkDemo('filter', 200, 150, 0, { ftype: 'nd', trans: 0.25 },
        { label: '25% ND filter', showLabel: true, labelPos: 't' }),
      meter,
      mkDemo('display', 350, 260, 0, { sensorId: meter.id, displayScale: 0.55 }),
    ];
  },
  // The same instrument on three benches, because its whole job is telling
  // these three apart. One collimated beam, and one lens read twice -- once
  // before its focus and once after -- which also shows that the reported
  // cone angle is the same on both sides: the beam narrows and re-expands,
  // but the cone it belongs to does not change.
  wavefrontdetector: () => {
    const flat = mkDemo('wavefrontdetector', 430, 70, 0, { aperture: 46 });
    const converging = mkDemo('wavefrontdetector', 306, 190, 0, { aperture: 46 });
    const diverging = mkDemo('wavefrontdetector', 386, 310, 0, { aperture: 46 });
    return [
      mkDemo('cwlaser', 40, 70, 0, { beamMode: 'beam', beamWidth: 22 },
        { label: 'collimated — flat wavefront', showLabel: true, labelPos: 't' }),
      flat,
      mkDemo('display', 540, 70, 0, { sensorId: flat.id, displayScale: 0.45 }),

      mkDemo('cwlaser', 40, 190, 0, { beamMode: 'beam', beamWidth: 22 }),
      mkDemo('lens', 220, 190, 0, { f: 100, dia: 34 },
        { label: '40 mm before focus', showLabel: true, labelPos: 'b' }),
      converging,
      mkDemo('display', 540, 190, 0, { sensorId: converging.id, displayScale: 0.45 }),

      mkDemo('cwlaser', 40, 310, 0, { beamMode: 'beam', beamWidth: 22 }),
      mkDemo('lens', 220, 310, 0, { f: 100, dia: 34 },
        { label: '40 mm past the same focus — same cone angle', showLabel: true, labelPos: 'b' }),
      diverging,
      mkDemo('display', 540, 310, 0, { sensorId: diverging.id, displayScale: 0.45 }),
    ];
  },
  // The same elliptical state read two ways: straight off the instrument on
  // top, and on the bottom the measurement it stands in for -- an analyzer at
  // 45 deg onto a plain photodetector, which is one of the four intensities
  // the classical method needs. I(45 deg) = 0.75 here, and 2I - S0 gives back
  // the S2 = 0.5 the polarimeter reports directly.
  polarimeter: () => {
    const meter = mkDemo('polarimeter', 330, 80, 0, { aperture: 34 });
    const photodiode = mkDemo('detector', 390, 250, 0, { aperture: 34 });
    return [
      mkDemo('cwlaser', 40, 80, 0, { beamMode: 'beam', beamWidth: 12, pol: 0 },
        { label: 'linear 0°', showLabel: true, labelPos: 'b' }),
      mkDemo('qwp', 200, 80, 0, { a: 22.5 },
        { label: 'quarter-wave plate at 22.5° — now elliptical', showLabel: true, labelPos: 't' }),
      meter,
      mkDemo('display', 520, 80, 0, { sensorId: meter.id, displayScale: 0.5 }),

      mkDemo('cwlaser', 40, 250, 0, { beamMode: 'beam', beamWidth: 12, pol: 0 }),
      mkDemo('qwp', 200, 250, 0, { a: 22.5 }),
      mkDemo('polarizer', 295, 250, 0, { pangle: 45 },
        { label: 'analyzer at 45° — one of the four classical intensities', showLabel: true, labelPos: 'b' }),
      photodiode,
      mkDemo('display', 520, 250, 0, { sensorId: photodiode.id, displayScale: 0.5 }),
    ];
  },
  // A phase object is invisible on its own -- it changes no intensity
  // anywhere. Put one in a single arm of an interferometer and the phase it
  // wrote becomes a pattern the camera can actually see, which is the whole
  // idea behind phase-contrast imaging.
  phaseplate: () => {
    const bright = mkDemo('camera', 780, 400, 0, { ch: 30, pixels: 32 },
      { label: 'output camera 1', showLabel: true, labelPos: 'b' });
    const dark = mkDemo('camera', 600, 560, 90, { ch: 30, pixels: 32 },
      { label: 'output camera 2', showLabel: true, labelPos: 'b' });
    return [
      mkDemo('cwlaser', 100, 200, 0, { beamMode: 'beam', beamWidth: 6 },
        { label: 'laser', showLabel: true, labelPos: 'b' }),
      mkDemo('bs', 300, 200, 90, { ratio: 0.5 }, { label: 'BS1', showLabel: true, labelPos: 't' }),
      mkDemo('phaseplate', 460, 200, 0, { profile: 'bar', opdUm: 0.27, aperture: 6 },
        { label: 'phase object — half a wave over the middle third', showLabel: true, labelPos: 't' }),
      mkDemo('mirror', 600, 200, 135, {}, { label: 'M1', showLabel: true, labelPos: 'r' }),
      mkDemo('mirror', 300, 400, 135, {}, { label: 'M2', showLabel: true, labelPos: 'b' }),
      mkDemo('bs', 600, 400, 90, { ratio: 0.5 }, { label: 'BS2', showLabel: true, labelPos: 'b' }),
      bright,
      mkDemo('display', 850, 300, 0, { sensorId: bright.id, displayScale: 0.5 }),
      dark,
      mkDemo('display', 760, 560, 0, { sensorId: dark.id, displayScale: 0.5 }),
    ];
  },
  // The Mach-Zehnder modulator: phase driven in one arm, read out as
  // intensity at the output. Alone the modulator does nothing at all, which
  // is why it needs the second arm to be seen.
  // The Mach-Zehnder modulator, as refined on the bench: phase driven in one
  // arm, read out as intensity at both ports. Alone the modulator does
  // nothing at all, which is why it needs the second arm to be seen.
  phasemodulator: () => {
    const laser = { wavelength: 532, avgPowerW: 0.1, beamMode: 'beam', beamWidth: 3, pol: 0, coherenceLengthMm: 0, autoColor: true, color: '#e02020', temporalMode: 'cw' };
    const splitter = { ratio: 0.5, size: 25.4 };
    const flat = { length: 25.4, refl: 100, showTransmitted: false };
    const sensor = { ch: 30, pixels: 24, interference: true, profileScale: 'absolute' };
    const portOne = mkDemo('camera', 472, 625, 0, sensor);
    const portTwo = mkDemo('camera', 400, 697, 90, sensor);
    return [
      mkDemo('textlabel', 75, 450, 0, {
        text: '**Mach\u2013Zehnder modulator**: phase in one arm is controlled by an electro-optic phase modulator.\nIt is transferred to an intensity modulation through interference.',
        fontSize: 14, fill: '#333333',
      }),
      mkDemo('cwlaser', 123, 525, 0, laser),
      mkDemo('bs', 250, 525, 90, splitter),
      mkDemo('phasemodulator', 325, 525, 0,
        { aperture: 12, designWavelength: 532, depthDeg: 180, driveMode: 'sine', freqMHz: 10, phaseDeg: 0 },
        { label: 'Phase modulator', showLabel: true, labelPos: 'b' }),
      mkDemo('mirror', 400, 525, 135, flat),
      mkDemo('mirror', 250, 625, 315, flat),
      mkDemo('bs', 400, 625, 90, splitter),
      portOne,
      mkDemo('display', 625, 575, 0, { sensorId: portOne.id, displayScale: 1, screenOn: true, displayView: 'main' }),
      portTwo,
      mkDemo('display', 625, 725, 0, { sensorId: portTwo.id, displayScale: 1, screenOn: true, displayView: 'main' }),
    ];
  },

  // Without a source this fell back to a bare element with nothing to read.
  // A 150 fs pulse is wide enough in wavelength to be worth measuring: its
  // transform-limited bandwidth is about 8.3 nm at 920 nm.
  spectrometer: () => {
    const meter = mkDemo('spectrometer', 560, 200, 0, { aperture: 30 },
      { label: 'spectrometer', showLabel: true, labelPos: 't' });
    return [
      mkDemo('pulsedlaser', 140, 200, 0,
        { wavelength: 920, pulseWidthFs: 150, beamMode: 'beam', beamWidth: 6 },
        { label: '920 nm, 150 fs', showLabel: true, labelPos: 'b' }),
      meter,
      mkDemo('display', 420, 380, 0, { sensorId: meter.id, displayScale: 1.1 }),
    ];
  },

  // A transform-limited 150 fs Gaussian straight into the instrument, wired to
  // a screen so the trace is visible rather than just the number. The trace
  // reads 212 fs -- 150 x sqrt(2) -- and the instrument divides that back down
  // by the shape it is told to assume. Switching Assumed pulse shape to sech2
  // divides by 1.543 instead and the reading moves to 137 fs: the 9% error is
  // the whole point of the component, and it is one click away here.
  autocorrelator: () => {
    const meter = mkDemo('autocorrelator', 470, 200, 0, { aperture: 30, assumedShape: 'gauss' },
      { label: 'autocorrelator', showLabel: true, labelPos: 't' });
    return [
      mkDemo('pulsedlaser', 120, 200, 0,
        { wavelength: 800, pulseWidthFs: 150, repRateMHz: 80, pulseShape: 'gauss',
          transformLimited: true, beamMode: 'beam', beamWidth: 6 },
        { label: '800 nm, 150 fs, transform-limited', showLabel: true, labelPos: 'b' }),
      meter,
      mkDemo('display', 350, 380, 0, { sensorId: meter.id, displayScale: 1.1 }),
    ];
  },

  // Cross-correlation, and the reason anyone builds one: two synchronized
  // sources combined onto one path, with arms that are not the same length.
  // A shortpass dichroic passes the 790 nm arm straight through and folds the
  // 1030 nm arm in from above, so both land on one face -- which is what the
  // instrument needs, since its two "arms" are two sources sharing a detector
  // rather than two ports it scans internally.
  //
  // Time zero is at exactly 100.000 mm, and the delay line sweeps 99.8 to
  // 100.2 either side of it: +/-667 fs, so the two pulses walk through each
  // other and back every ten seconds while the sum-frequency peak flares up
  // between them at the crossing. That crossing is what finding time zero
  // looks like, and here it happens on its own.
  crosscorrelator: () => {
    const meter = mkDemo('autocorrelator', 428, 275, 0,
      { aperture: 30, measurementMode: 'cross', timeSpanPs: 1 },
      { label: 'cross-correlator', showLabel: true, labelPos: 'b' });
    return [
      mkDemo('pulsedlaser', 198, 275, 0,
        { wavelength: 790, pulseWidthFs: 150, repRateMHz: 80, bandwidth: 5,
          beamMode: 'beam', beamWidth: 3 },
        { label: '790 nm', showLabel: true, labelPos: 't' }),
      mkDemo('pulsedlaser', 198, 175, 0,
        { wavelength: 1030, pulseWidthFs: 150, repRateMHz: 80, bandwidth: 5,
          beamMode: 'beam', beamWidth: 3 },
        { label: '1030 nm', showLabel: true, labelPos: 't' }),
      mkDemo('delayline', 300, 275, 0,
        { moveMode: 'linear', delayMm: 99, delayMinMm: 99.8, delayMaxMm: 100.2, freqHz: 0.1, aperture: 24 },
        { label: 'Delay line', showLabel: true, labelPos: 'b' }),
      mkDemo('mirror', 350, 175, 135, { length: 25.4 }),
      mkDemo('dichroic', 350, 275, 135, { dtype: 'shortpass', cutoff: 1000, length: 25.4 }),
      meter,
      mkDemo('display', 650, 200, 0, { sensorId: meter.id, displayScale: 1.5 }),
    ];
  },

  // The point source's defining behaviour is that its light fades in the near
  // field unless something collects it -- so the embed shows it being
  // collected. A parabolic mirror with the source exactly at its focus
  // (f = 25 mm, so 25 mm in front of the vertex) turns isotropic emission
  // into a parallel beam, which is how a lamp or an arc is collimated on a
  // real bench and the one arrangement that makes the near-field model
  // visible rather than puzzling. Switch Source to Gas discharge lamp and the
  // same geometry collimates a line spectrum instead.
  pointsource: () => [
    mkDemo('oap', 150, 200, 180, { length: 110, f: 25 },
      { label: 'parabola, f = 25 mm', showLabel: true, labelPos: 'l' }),
    mkDemo('pointsource', 175, 200, 0, { spread: 360, nrays: 16, displayScale: 1.1 },
      { label: 'source at the focus', showLabel: true, labelPos: 'b' }),
  ],

  metasurface: () => [
    mkDemo('cwlaser', 40, 200, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('metasurface', 300, 200, 0, {
      transmissive: true, length: 30, zeroOrder: true, zeroFrac: 0.15,
      layers: [{ type: 'grating', lines: 600, orders: '1' }],
    }, { label: 'blazed grating profile, 15% leaks undiffracted', showLabel: true, labelPos: 'b' }),
    // 600 lines/mm sends the first order to 18.6 deg, so over the 260 mm to the
    // detector the beam drops 87 mm -- centre it there, not on the axis.
    mkDemo('detector', 560, 288, 19, { aperture: 70 }, { label: 'first order', showLabel: true, labelPos: 'r' }),
    mkDemo('beamdump', 520, 200, 0, { aperture: 30 }, { label: '0th order, dumped', showLabel: true, labelPos: 't' }),
  ],
  aom: () => [
    mkDemo('pulsedlaser', 60, 200, 0, {
      repRateMHz: 80, pulseWidthFs: 100,
    }),
    mkDemo('aom', 220, 200, 0, {
      deflect: 15, zero: true, eff: 1,
      modulate: true, modShape: 'square', modFreqMHz: 40,
    }),
    mkDemo('box', 370, 200, 0, { text: '', w: 10, h: 90, behavior: 'block', fill: '#f2f3f5' }, { label: '1st order (deflected) + 0th order', showLabel: true, labelPos: 'r' }),
  ],
  // Two benches at once, because the interesting thing about this detector
  // is that the SAME instrument reports a steady beam and a pulse train
  // differently: a CW arrival is one relative-intensity number, while a
  // pulsed arrival has real temporal structure and the linked screen becomes
  // an oscilloscope instead.
  detector: () => {
    const cwDetector = mkDemo('detector', 250, 95, 0, { aperture: 30 });
    const pulsedDetector = mkDemo('detector', 250, 330, 0, { aperture: 30 });
    return [
      mkDemo('cwlaser', 60, 95, 0, { wavelength: 532, beamMode: 'beam', beamWidth: 14 },
        { label: 'CW source — steady beam', showLabel: true, labelPos: 't' }),
      cwDetector,
      mkDemo('display', 430, 95, 0, { sensorId: cwDetector.id, displayScale: 0.55 }),

      mkDemo('pulsedlaser', 60, 330, 0,
        { wavelength: 532, beamMode: 'beam', beamWidth: 14, repRateMHz: 80, pulseWidthFs: 150, showPulse: true },
        { label: 'Pulsed source — same detector', showLabel: true, labelPos: 't' }),
      pulsedDetector,
      mkDemo('display', 430, 330, 0, { sensorId: pulsedDetector.id, displayScale: 0.55 }),
    ];
  },
  cmirror: () => [
    mkDemo('cwlaser', 60, 150, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('cmirror', 220, 150, 45, { f: 100, length: 50.8 }),
    mkDemo('box', 220, 50, 0, { text: '', w: 70, h: 2, behavior: 'pass', fill: '#c9d4e0' }, { label: 'focus (f = 100 mm)', showLabel: true, labelPos: 't' }),
  ],
  cmirrorx: () => [
    mkDemo('cwlaser', 60, 150, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('cmirrorx', 220, 150, 45, { f: -100, length: 50.8 }),
    mkDemo('box', 220, 50, 0, { text: '', w: 70, h: 2, behavior: 'pass', fill: '#c9d4e0' }, { label: 'diverges — virtual focus behind mirror', showLabel: true, labelPos: 't' }),
  ],
  oap: () => [
    mkDemo('cwlaser', 60, 300, 0, { beamMode: 'beam', beamWidth: 20 }),
    mkDemo('oap', 300, 300, 0, { f: 50, length: 80 }),
  ],
  galvo: () => [
    mkDemo('cwlaser', 60, 200, 0),
    mkDemo('galvo', 220, 200, 45, { scanMode: 'sine', scanAmplitude: 8, scanFrequencyHz: 0.4 }),
    mkDemo('box', 220, 60, 0, { text: '', w: 200, h: 2, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen — the reflected beam sweeps back and forth', showLabel: true, labelPos: 't' }),
  ],
  // The beam enters at the facet midpoint (one apothem from the hub along the
  // 315 degree normal), and the window is the widest one this 25.9 mm facet can
  // scan before the 6 mm beam starts to straddle two facets at a transition.
  polygonscanner: () => [
    mkDemo('cwlaser', 50, 194.150635, 0, { wavelength: 532, beamMode: 'beam', beamWidth: 6 }),
    mkDemo('polygonscanner', 240, 160, 315, { diameter: 100, dutyCycle: 56 }),
    mkDemo('lens', 205.849365, 260, 90, { f: 100, dia: 100 }),
    mkDemo('box', 205.849365, 360, 0, { text: '', w: 110, h: 10, behavior: 'block', fill: '#f2f3f5' },
      { label: 'successive line sweeps; blanked between facets', showLabel: true, labelPos: 'b' }),
    mkDemo('textlabel', 330, 120, 0, {
      text: '### Inspect the scan\n'
        + '12 facets x 1,000 RPM / 60 = **200 lines/s**\n'
        + '\n'
        + '**Green hub:** the scan window is open\n'
        + '**Amber hub:** ideal synchronized blanking\n'
        + '\n'
        + 'Motion is slowed for inspection; the facet\n'
        + 'rate readout always gives the physical rate.', fontSize: 11,
    }),
    mkDemo('textlabel', 330, 290, 0, {
      text: 'The window is **56%**, not the 71% a datasheet might quote: that belongs to a head\n'
        + 'with its own wheel geometry. Here a 6 mm beam on a 25.9 mm facet stays on one facet\n'
        + 'for 56% of each period. Widen it past that and the beam straddles two facets at a\n'
        + 'transition, leaving in two directions at once -- real behaviour, and what the\n'
        + 'blanking exists to hide.', fontSize: 10,
    }),
  ],
  // On-axis: a tilt of even five degrees costs this parabola a 5.9 mm caustic,
  // so the demo keeps the beam on the axis, where an exact conic earns its
  // keep -- k = -1 puts every ray through one point, k = 0 does not.
  conicmirror: () => [
    mkDemo('cwlaser', 60, 200, 0, { wavelength: 532, beamMode: 'beam', beamWidth: 50 }),
    mkDemo('conicmirror', 320, 200, 0,
      { dia: 70, hole: 0, radius: -200, conic: -1, facing: 'left', refl: 98 },
      { label: 'parabola, k = -1', showLabel: true, labelPos: 'r' }),
    // Marked with an annotation, not an object: anything solid on the axis
    // here would be in the beam, and a drawn optic that light passes through
    // reads as a bug rather than as a label.
    mkDemo('arrowann', 220, 262, 90, { len: 44, width: 1.5, fill: '#8a8f98' },
      { label: 'focus (f = R/2 = 100 mm)', showLabel: true, labelPos: 'b' }),
    mkDemo('textlabel', 60, 332, 0, {
      text: 'The collimated beam comes back to a **single point**: a parabola images infinity\n'
        + 'onto its focus exactly. Set the conic constant to **k = 0** and the same mirror\n'
        + 'becomes a sphere, whose outer rays cross about 2 mm early -- spherical aberration,\n'
        + 'computed from the surface rather than assumed.', fontSize: 11,
    }),
  ],
  aod: () => [
    mkDemo('cwlaser', 40, 200, 0, { wavelength: 532, beamMode: 'line' }),
    mkDemo('aod', 220, 200, 0, {
      designWavelength: 532, centerDeflect: 8, scanRange: 10,
      scanMode: 'triangle', scanFreqKHz: 10, zero: false,
    }, { label: '10 kHz scan — angles exaggerated to be visible', showLabel: true, labelPos: 'b' }),
    mkDemo('box', 420, 230, 0, { text: '', w: 3, h: 100, behavior: 'block', fill: '#f2f3f5' }, { label: 'screen — no moving mirror', showLabel: true, labelPos: 'r' }),
  ],
  // The double-pass pickoff: the beam goes by on the way out (just above the
  // sharp edge, in the lab), comes back from the end mirror along the same
  // line, and is reflected off the coating to a detector on its second pass.
  dmirror: () => [
    mkDemo('cwlaser', 40, 180, 0, { wavelength: 633, beamMode: 'line' }),
    mkDemo('dmirror', 230, 180, 45, { length: 12.7, sharpEdge: 'top', reflectsOn: 'second' }, { label: 'D-shaped pickoff — goes by on the first pass, reflects the return', showLabel: true, labelPos: 't' }),
    mkDemo('mirror', 460, 180, 0, { length: 25.4 }, { label: 'end mirror — in the lab, the return comes back a few mm lower', showLabel: true, labelPos: 'b' }),
    mkDemo('detector', 230, 320, 90, { aperture: 26 }),
  ],
  retroreflector: () => [
    mkDemo('cwlaser', 60, 145, 0),
    mkDemo('retroreflector', 260, 160, 0, {
      length: 50.8, moveMode: 'linear', travel: 50, freqHz: 0.15,
    }, { label: 'slides only away from the laser — round-trip path only ever gets longer', showLabel: true, labelPos: 'b' }),
  ],
};

// ---------- palette ----------
const FIBER_TOOLS = [
  { tool: 'fiber', label: 'Fiber', desc: 'Draw an optical fiber patch cable: click waypoints, double-click to finish.', bare: false },
  { tool: 'barefiber', label: 'Bare fiber', desc: 'Draw a bare optical fiber, without connectors: click waypoints, double-click to finish.', bare: true },
];
const FIBER_ICON_PTS = [{ x: -15, y: 7 }, { x: 0, y: -7 }, { x: 15, y: 7 }];
const FIBER_ICON_VB = 44;

function buildPalette() {
  const pal = $('paletteContent');
  let h = `<div class="library-head">
    <div class="library-title-row"><span class="library-title">Component library</span><span id="libraryCount" class="library-count"></span></div>
    <div class="palette-search-wrap"><input id="paletteSearch" type="search" placeholder="Search components…" autocomplete="off" aria-label="Search components"><span class="search-shortcut">/</span></div>
    <div class="capability-legend" aria-label="Component capability legend">
      <span><i class="cap-dot simulated"></i>Simulated</span>
      <span><i class="cap-dot configurable"></i>Setup</span>
      <span><i class="cap-dot diagram"></i>Diagram</span>
    </div>
  </div><div id="paletteGroups">`;
  let total = 0;
  const renderRegistryItem = (type, def, cat) => {
    const el = createElement(type);
    const sz = typeof def.size === 'function' ? def.size(el) : (def.size_ ? def.size_(el) : def.size);
    const vb = Math.max(sz.w, sz.h) + 12;
    const meta = getElementMeta(type, el.params);
    total++;
    return `<button type="button" class="palitem" data-type="${type}" title="${esc(meta.description)}">
      <svg viewBox="${-vb / 2} ${-vb / 2} ${vb} ${vb}">${def.iconSVG ? def.iconSVG(el) : def.svg(el)}</svg>
      <span class="pal-copy"><span class="pal-label">${esc(def.label)}</span><span class="pal-desc">${esc(meta.description)}</span></span>
      <i class="cap-dot ${meta.tier}" title="${esc(meta.status)}" aria-label="${esc(meta.status)}"></i></button>`;
  };
  // Every group starts closed. The library is long enough that three open
  // categories pushed the rest below the fold, so the first thing a new
  // sketch showed was a scroll bar rather than the shape of the library.
  const initiallyOpen = new Set();
  for (const cat of categories) {
    const entries = Object.entries(registry).filter(([, def]) => def.category === cat && !def.hidden)
      .sort((a, b) => (a[1].paletteOrder ?? 100) - (b[1].paletteOrder ?? 100));
    const drawArrowHere = cat === 'Annotations';
    const drawFiberHere = cat === 'Fibers';
    if (!entries.length && !drawArrowHere && !drawFiberHere) continue;
    h += `<details class="palette-group" data-category="${esc(cat)}" ${initiallyOpen.has(cat) ? 'open' : ''}>
      <summary>${esc(cat)}<span class="group-count">${entries.length + (drawArrowHere ? 1 : 0) + (drawFiberHere ? FIBER_TOOLS.length : 0)}</span></summary><div class="catlist">`;
    if (drawArrowHere) {
      // freehand "draw arrow" tool lives here too — it's the same concept as
      // the fixed-length Arrow annotation, just drawn point-by-point
      const arrowEl = createElement('arrowann');
      const arrowDef = registry.arrowann;
      const asz = typeof arrowDef.size === 'function' ? arrowDef.size(arrowEl) : arrowDef.size;
      const avb = Math.max(asz.w, asz.h) + 12;
      const ameta = getElementMeta('arrowann', arrowEl.params);
      const adesc = 'Draw a straight or multi-point arrow: click waypoints, double-click to finish.';
      h += `<button type="button" class="palitem" data-tool="drawarrow" data-type="arrowann" title="${esc(adesc)}">
        <svg viewBox="${-avb / 2} ${-avb / 2} ${avb} ${avb}">${arrowDef.svg(arrowEl)}</svg>
        <span class="pal-copy"><span class="pal-label">Arrow</span><span class="pal-desc">${esc(adesc)}</span></span>
        <i class="cap-dot ${ameta.tier}" title="${esc(ameta.status)}" aria-label="${esc(ameta.status)}"></i></button>`;
      total++;
    }
    if (drawFiberHere) {
      // Both are draw-point tools, not placeable registry elements — same
      // pattern as the Arrow tool above. Bare fiber shares every physics
      // param with the connectorized one; only the drawn graphic differs
      // (see manualBeamSVG's `bare` branch), so both icons are rendered by
      // that same function for a real preview, not a hand-drawn stand-in.
      for (const ft of FIBER_TOOLS) {
        const iconBeam = { kind: 'fiber', pts: FIBER_ICON_PTS, color: '#e8a800', width: 4, bare: ft.bare };
        h += `<button type="button" class="palitem" data-tool="${ft.tool}" title="${esc(ft.desc)}">
          <svg viewBox="${-FIBER_ICON_VB / 2} ${-FIBER_ICON_VB / 2} ${FIBER_ICON_VB} ${FIBER_ICON_VB}">${manualBeamSVG(iconBeam)}</svg>
          <span class="pal-copy"><span class="pal-label">${esc(ft.label)}</span><span class="pal-desc">${esc(ft.desc)}</span></span>
          <i class="cap-dot simulated" title="Simulated" aria-label="Simulated"></i></button>`;
        total++;
      }
    }
    if (entries.some(([, def]) => def.paletteGroup)) {
      // A subsection names a family that belongs together -- the acousto-optic
      // trio, say. Everything else in the category is just the category, and
      // is listed plainly: labelling the remainder "Other" would file the EOM
      // and the chopper under a heading that describes neither. The sequence
      // itself comes from paletteOrderedTypes, which the wiki index shares.
      const sections = new Map();
      const ungrouped = [];
      for (const entry of entries) {
        const section = entry[1].paletteGroup;
        if (!section) { ungrouped.push(entry); continue; }
        if (!sections.has(section)) sections.set(section, []);
        sections.get(section).push(entry);
      }
      for (const [type, def] of ungrouped) h += renderRegistryItem(type, def, cat);
      for (const [section, sectionEntries] of sections) {
        h += `<div class="palette-subgroup" data-subgroup="${esc(section)}">
          <div class="palette-subgroup-label">${esc(section)}</div>`;
        for (const [type, def] of sectionEntries) h += renderRegistryItem(type, def, cat);
        h += `</div>`;
      }
    } else {
      for (const [type, def] of entries) h += renderRegistryItem(type, def, cat);
    }
    h += `</div></details>`;
  }
  h += `</div><div id="paletteResults" class="catlist palette-results" aria-label="Search results" hidden></div><div id="paletteEmpty" class="palette-empty">No matching component.<br>Try a device, behavior, or category.</div>`;
  pal.innerHTML = h;
  $('libraryCount').textContent = `${total} components`;
  const activate = item => {
    if (item.dataset.tool === 'drawarrow') startBeamTool('beam');
    else if (item.dataset.tool === 'fiber' || item.dataset.tool === 'barefiber') startBeamTool(item.dataset.tool);
    else startPlacing(item.dataset.type);
    closeMobileSheet('palette');
  };
  pal.querySelectorAll('.palitem').forEach(item => item.addEventListener('click', () => activate(item)));

  // A search lists its matches as one ranked list instead of filtering the
  // groups in place: the best match for "lens" or "power meter" belongs at
  // the top, not wherever its category happens to sit. Each item's document
  // is read from what the palette shows (the detector instruments rewrite
  // their group after load), so it is made on first search, not here.
  const groups = $('paletteGroups');
  const results = $('paletteResults');
  const documents = new WeakMap();
  const documentFor = item => {
    if (!documents.has(item)) {
      const shown = {
        label: item.querySelector('.pal-label')?.textContent || '',
        description: item.querySelector('.pal-desc')?.textContent || '',
        status: item.querySelector('.cap-dot')?.getAttribute('title') || '',
      };
      const category = item.closest('.palette-group')?.dataset.category || '';
      const tool = item.dataset.tool;
      const doc = tool
        ? { id: tool, label: shown.label, aliases: DRAWING_TOOL_ALIASES[tool] || [], group: category, description: shown.description, extra: shown.status }
        : { ...componentSearchDocument(item.dataset.type, registry[item.dataset.type], shown), label: shown.label };
      documents.set(item, prepareSearchDocument({ ...doc, item }));
    }
    return documents.get(item);
  };
  results.addEventListener('click', event => {
    const item = event.target.closest('.palitem');
    if (item) activate(item);
  });

  const search = $('paletteSearch');
  search.addEventListener('input', () => {
    const items = [...groups.querySelectorAll('.palitem')];
    const q = search.value.trim();
    const ranked = q ? rankSearch(items.map(documentFor), q) : [];
    results.replaceChildren(...ranked.map(({ doc }) => doc.item.cloneNode(true)));
    groups.hidden = Boolean(q);
    results.hidden = !q;
    $('libraryCount').textContent = q ? `${ranked.length} of ${items.length}` : `${items.length} components`;
    $('paletteEmpty').classList.toggle('is-visible', Boolean(q) && ranked.length === 0);
  });
  // Enter takes the best match, so "/ pbs Enter" places a polarizing BS.
  // Focus then moves to the canvas: left in the search box, R and Escape
  // would edit the query instead of rotating or cancelling the placement,
  // since the canvas shortcuts ignore keys typed into a field.
  search.addEventListener('keydown', event => {
    const first = results.hidden ? null : results.querySelector('.palitem');
    if (event.key !== 'Enter' || !first) return;
    event.preventDefault();
    activate(first);
    $('canvas').focus({ preventScroll: true });
  });
}

function syncToolMode(detail = { mode: 'select' }) {
  const active = detail.mode !== 'select';
  const construction = detail.type ? registry[detail.type]?.construction : null;
  const mode = $('toolMode');
  const mobileActions = $('mobileToolActions');
  const canvas = $('canvas');
  canvas.classList.toggle('tool-active', active);
  mode.classList.toggle('is-visible', active);
  mobileActions.classList.toggle('is-visible', active);
  $('mobileToolLabel').textContent = active ? `Adding ${detail.label}` : '';
  const canFinishMobileTool = detail.mode === 'beam' || detail.mode === 'fiber' || detail.mode === 'barefiber' || detail.mode === 'polygon';
  $('btnMobileToolDone').hidden = !canFinishMobileTool;
  document.querySelectorAll('.palitem').forEach(item => item.classList.toggle('is-active',
    ((detail.mode === 'place' || detail.mode === 'polygon') && !item.dataset.tool && item.dataset.type === detail.type) ||
    (detail.mode === 'beam' && item.dataset.tool === 'drawarrow') ||
    (detail.mode === 'fiber' && item.dataset.tool === 'fiber') ||
    (detail.mode === 'barefiber' && item.dataset.tool === 'barefiber')));
  if (!active) { mode.textContent = ''; return; }
  mode.textContent = detail.mode === 'place'
    ? `Place ${detail.label} · click to drop · R rotate · Shift keeps placing · Esc cancels`
    : detail.mode === 'polygon'
      ? construction?.circularArcs
        ? `${detail.label} · click straight anchors · press-drag curves · click first point, double-click, or Enter closes · Option bypasses snap`
        : `${detail.label} · click corners · click first point, double-click, or Enter closes · Shift constrains · Option bypasses snap`
      : `${detail.label} · click waypoints · double-click or Enter finishes · Esc cancels`;
}

const mobileQuery = window.matchMedia('(max-width: 899px)');

function isMobileLayout() { return mobileQuery.matches; }

function syncMobileSheets() {
  const mobile = isMobileLayout();
  const paletteOpen = $('palette').classList.contains('mobile-open');
  const inspectorOpen = $('inspector').classList.contains('mobile-open');
  $('palette').inert = mobile && !paletteOpen;
  $('inspector').inert = mobile && !inspectorOpen;
  $('mobileBackdrop').hidden = !mobile || (!paletteOpen && !inspectorOpen);
}

function setMobileSheet(id, open) {
  const sheet = $(id);
  if (!isMobileLayout()) { sheet.classList.remove('mobile-open'); syncMobileSheets(); return; }
  if (open) {
    const other = id === 'palette' ? $('inspector') : $('palette');
    other.classList.remove('mobile-open');
  }
  sheet.classList.toggle('mobile-open', open);
  syncMobileSheets();
}

function closeMobileSheet(id) { setMobileSheet(id, false); }

function syncMobileSelection() {
  const properties = $('btnProperties');
  if (!properties) return;
  properties.hidden = !state.selection;
  // no keyboard on touch devices: a floating trash button stands in for
  // the Delete/Backspace shortcut whenever something is selected
  $('btnTrash').hidden = !state.selection;
}

function renderSelection(detail = {}) {
  renderInspector();
  syncToolbar();
  syncMobileSelection();
  if (isMobileLayout() && detail.openMobile === true && state.selection && state.tool === 'select') {
    setMobileSheet('inspector', true);
  }
}

// ---------- selection / deletion ----------
function deleteSelected() {
  if (state.embedMode) return;
  const s = state.selection;
  if (s?.kind === 'multi') {
    pushUndo();
    state.elements = state.elements.filter(e => !s.els.includes(e.id));
    state.beams = state.beams.filter(b => !s.beams.includes(b.id));
    state.selection = null;
    changed();
    renderInspector();
    return;
  }
  const sel = findSelected();
  if (!sel) return;
  pushUndo();
  if (state.selection.kind === 'element') state.elements = state.elements.filter(e => e.id !== sel.id);
  else state.beams = state.beams.filter(b => b.id !== sel.id);
  state.selection = null;
  changed();
  renderInspector();
}

const newId = pre => pre + Math.random().toString(36).slice(2, 9);

function duplicateSelected() {
  if (state.embedMode) return;
  const copied = copyableSelection(selectionContents(), isSingleton);
  const duplicated = pasteObjects(copied, { offset: 30, newId });
  if (!duplicated) return;
  pushUndo();
  state.elements.push(...duplicated.els);
  state.beams.push(...duplicated.beams);
  const els = duplicated.els.map(el => el.id), beams = duplicated.beams.map(beam => beam.id);
  state.selection = state.selection?.kind === 'multi'
    ? { kind: 'multi', els, beams }
    : els.length ? { kind: 'element', id: els[0] } : { kind: 'beam', id: beams[0] };
  changed();
  renderInspector();
}

// ---------- clipboard ----------
// An in-app clipboard rather than the system one: the selection is a graph of
// elements and beams that reference each other by id, and round-tripping that
// through text would either lose the links or invite arbitrary JSON in. The
// rules live in clipboard.js so they can be tested without a DOM.
let clipboard = null;
// Successive pastes cascade instead of stacking exactly on top of one another,
// the way duplicate already steps by 30.
let pasteStep = 0;

function selectionContents() {
  const s = state.selection;
  if (!s) return { els: [], beams: [] };
  if (s.kind === 'multi') {
    return {
      els: s.els.map(id => state.elements.find(e => e.id === id)).filter(Boolean),
      beams: s.beams.map(id => state.beams.find(b => b.id === id)).filter(Boolean),
    };
  }
  const one = findSelected();
  if (!one) return { els: [], beams: [] };
  return s.kind === 'beam' ? { els: [], beams: [one] } : { els: [one], beams: [] };
}

const isSingleton = type => Boolean(registry[type]?.singleton);

function copySelection() {
  if (state.embedMode) return false;
  const copied = copyableSelection(selectionContents(), isSingleton);
  if (!copied) return false;
  clipboard = copied;
  pasteStep = 0;
  return true;
}

function pasteClipboard() {
  if (state.embedMode) return;
  pasteStep += 1;
  const pasted = pasteObjects(clipboard, {
    offset: 30 * pasteStep,
    newId,
    isSingleton,
    hasType: type => state.elements.some(el => el.type === type),
  });
  if (!pasted) { pasteStep = Math.max(0, pasteStep - 1); return; }

  pushUndo();
  state.elements.push(...pasted.els);
  state.beams.push(...pasted.beams);
  const ids = pasted.els.map(el => el.id), beamIds = pasted.beams.map(b => b.id);
  state.selection = ids.length + beamIds.length === 1
    ? (ids.length ? { kind: 'element', id: ids[0] } : { kind: 'beam', id: beamIds[0] })
    : { kind: 'multi', els: ids, beams: beamIds };
  changed();
  renderInspector();
}

function rotateSelected(deg) {
  if (state.embedMode) return;
  if (isPlacing()) { rotatePlacing(deg); return; }
  const sel = findSelected();
  if (!sel || state.selection.kind !== 'element') return;
  if (!isRotatable(sel)) return;
  pushUndo();
  sel.rot = (((sel.rot || 0) + deg) % 360 + 360) % 360;
  changed();
  renderInspector();
}

function nudgeSelected(dx, dy) {
  if (state.embedMode) return;
  const s = state.selection;
  if (s?.kind === 'multi') {
    pushUndo();
    for (const id of s.els) {
      const el = state.elements.find(e => e.id === id);
      if (el) { el.x += dx; el.y += dy; }
    }
    for (const id of s.beams) {
      const b = state.beams.find(q => q.id === id);
      if (b) for (const p of b.pts) { p.x += dx; p.y += dy; }
    }
    changed();
    renderInspector();
    return;
  }
  const sel = findSelected();
  if (!sel) return;
  pushUndo();
  if (state.selection.kind === 'element') { sel.x += dx; sel.y += dy; }
  else for (const p of sel.pts) { p.x += dx; p.y += dy; }
  changed();
  // Geometry-derived inspector hints (notably objective immersion coupling)
  // must follow keyboard movement as closely as the canvas itself does.
  renderInspector();
}

// ---------- keyboard ----------
function bindKeys() {
  window.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    const meta = e.metaKey || e.ctrlKey;

    if (e.key === '/') { e.preventDefault(); $('paletteSearch')?.focus(); return; }

    if (meta && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (isPolygonDrawing() && !e.shiftKey) undoPolygonPoint();
      else e.shiftKey ? redo() : undo();
      renderInspector();
      return;
    }
    if (meta && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
    // Only swallow the copy if something was actually taken, so the shortcut
    // still falls through to the browser when there is no selection.
    if (meta && e.key.toLowerCase() === 'c') { if (copySelection()) e.preventDefault(); return; }
    if (meta && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClipboard(); return; }
    if (e.key === 'Escape') {
      cancelTool();
      if (state.selection) { state.selection = null; renderAll(); renderInspector(); }
      return;
    }
    if (e.key === 'Enter' && state.tool === 'beam') { finishBeam(); renderInspector(); return; }
    if (e.key === 'Enter' && isPolygonDrawing()) { e.preventDefault(); finishPolygon(); renderInspector(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      if (isPolygonDrawing()) undoPolygonPoint(); else deleteSelected();
      return;
    }
    if (e.key === 'r' || e.key === 'R') { rotateSelected(e.shiftKey ? -45 : 45); return; }
    if (e.key.toLowerCase() === 'q') { rotateSelected(-5); return; }
    if (e.key.toLowerCase() === 'e') { rotateSelected(5); return; }
    const step = e.shiftKey ? 25 : 1;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeSelected(-step, 0); }
    if (e.key === 'ArrowRight') { e.preventDefault(); nudgeSelected(step, 0); }
    if (e.key === 'ArrowUp') { e.preventDefault(); nudgeSelected(0, -step); }
    if (e.key === 'ArrowDown') { e.preventDefault(); nudgeSelected(0, step); }
  });
}

// ---------- examples dropdown ----------
// Examples are plain sketch .json files under Examples/<Category>/ (the
// same format the "Save" button writes) — see tools/build-examples.mjs,
// which turns that folder into ./examples-data.js. Loading one is just a
// fetch + the same parseSketch() the "Open" button uses.
async function loadExample(index) {
  if (index === '') return;
  const ex = examples[+index];
  if (!ex) return;
  if (hasScene() && !confirm(`Load example “${ex.name}”? This replaces the current sketch (Undo brings it back).`)) return;
  try {
    const res = await fetch(ex.path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const scene = parseSketch(await res.text(), registry);
    pushUndo();
    cancelTool();
    replaceScene(scene);
    renderSelection();
    zoomFit();
  } catch (err) {
    alert('Could not load example: ' + err.message);
  }
}

function bindExamples() {
  const selects = [$('exampleSel'), $('mobileExampleSel')].filter(Boolean);
  const groups = new Map(); // group label -> <optgroup>
  examples.forEach((ex, i) => {
    for (const sel of selects) {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = ex.name;
      // No group: a plain top-level option, not nested in any optgroup —
      // it stays outside every category, including ones added later.
      if (!ex.group) { sel.appendChild(o); continue; }
      const key = `${sel.id}:${ex.group}`;
      let og = groups.get(key);
      if (!og) {
        og = document.createElement('optgroup');
        og.label = ex.group;
        sel.appendChild(og);
        groups.set(key, og);
      }
      og.appendChild(o);
    }
  });
  selects.forEach(sel => sel.addEventListener('change', () => {
    const i = sel.value;
    sel.value = ''; // reset so the same example can be re-chosen later
    loadExample(i);
    if (sel.id === 'mobileExampleSel') $('mobileMenu').close();
  }));
}

// ---------- community dropdown ----------
// Setups shared by other users, approved by a maintainer and published under
// community-submissions/issue-<N>.json — same fetch + parseSketch() pattern as Examples,
// just a separate, unmoderated-for-pedagogy, flat list (see wiki/community/
// for the write-up per entry, with an embedded read-only preview of each).
async function loadCommunity(index) {
  if (index === '') return;
  const entry = community[+index];
  if (!entry) return;
  if (hasScene() && !confirm(`Load “${entry.name}” from the community? This replaces the current sketch (Undo brings it back).`)) return;
  try {
    const res = await fetch(entry.path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const scene = parseSketch(JSON.stringify(data.scene), registry);
    pushUndo();
    cancelTool();
    replaceScene(scene);
    renderSelection();
    zoomFit();
  } catch (err) {
    alert('Could not load this community setup: ' + err.message);
  }
}

function bindCommunity() {
  const selects = [$('communitySel'), $('mobileCommunitySel')].filter(Boolean);
  community.forEach((entry, i) => {
    for (const sel of selects) {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = entry.name;
      sel.appendChild(o);
    }
  });
  selects.forEach(sel => sel.addEventListener('change', () => {
    const i = sel.value;
    sel.value = '';
    loadCommunity(i);
    if (sel.id === 'mobileCommunitySel') $('mobileMenu').close();
  }));
}

// ---------- toolbar ----------
const hasScene = () => state.elements.length > 0 || state.beams.length > 0;

function syncToolbar() {
  $('btnUndo').disabled = !canUndo();
  $('btnRedo').disabled = !canRedo();
  $('btnPropose').disabled = !hasScene();
  if ($('btnMobilePropose')) $('btnMobilePropose').disabled = !hasScene();
  for (const [id, pressed] of [['btnGrid', state.showGrid], ['btnSnap', state.snap], ['btnFocal', state.showFocal]]) {
    const button = $(id);
    button.classList.toggle('active', pressed);
    button.setAttribute('aria-pressed', String(pressed));
  }
  syncViewControls();
  syncMobileSelection();
}

function syncViewControls(detail = getViewportDetail()) {
  const readout = $('zoomReadout');
  if (readout) {
    readout.textContent = `${Math.round(detail.zoom * 100)}% · ${detail.step} mm grid`;
    readout.title = `Zoom ${Math.round(detail.zoom * 100)}% — ${detail.step} mm grid. Scroll or two-finger swipe to pan (Shift+wheel: sideways); pinch or Ctrl/⌘+wheel to zoom at the pointer; you can also pan by dragging empty space, middle-dragging or Space+dragging.`;
  }
  const scaleBarMm = detail.step * 2;
  const scaleBarLine = $('scaleBarLine');
  const scaleBarLabel = $('scaleBarLabel');
  if (scaleBarLine && scaleBarLabel) {
    scaleBarLine.style.width = `${Math.max(1, scaleBarMm * detail.zoom)}px`;
    scaleBarLabel.textContent = `${scaleBarMm} mm`;
  }
  const snap = $('btnSnap');
  if (!snap) return;
  const description = detail.snap
    ? `Snap to ${detail.step} mm ${detail.level === 'table' ? 'table-hole' : 'fine'} grid; Option bypasses snapping`
    : 'Snapping is off';
  snap.title = description;
  snap.setAttribute('aria-label', description);
}

function syncPulseControls(detail = getPulsePlayback()) {
  const controls = $('pulseControls');
  if (!controls) return;
  const hasAnimation = detail.hasPulses || detail.hasMotion;
  controls.classList.toggle('is-idle', !hasAnimation);
  const play = $('btnPulsePlay');
  play.textContent = detail.playing ? 'Ⅱ' : '▶';
  play.title = detail.playing ? 'Pause animation' : 'Play animation';
  play.setAttribute('aria-label', play.title);
  play.setAttribute('aria-pressed', String(detail.playing && hasAnimation));
  play.classList.toggle('active', detail.playing && hasAnimation);
  $('pulseDisplay').value = detail.mode;
  $('pulseSpeed').value = detail.mechanicsMode ? 'mechanics' : String(detail.speedNsPerSecond);
  $('pulseScaleNote').textContent = detail.mechanicsMode
    ? 'mechanics illustrative · pulses not synced'
    : detail.cwFallback
      ? 'shown as CW · pulse rate far from time scale'
      : detail.mode === 'physical'
        ? 'spacing physical · packets enlarged'
        : 'packets schematic · timing physical';
}

// Re-pick the canvas time scale when the scene's slowest animated element
// changes tier, so a kHz source or a piezo stage is watchable without the
// user hunting through the dropdown. Only ever fires when the scale would
// actually change. A scale the user set by hand holds until the scene or the
// display mode calls for a different one (nextAutoScale).
let lastAutoScale = null; // a number (ns/s), the string 'mechanics', or null (never adjusted)
let manualScaleFor = null; // the recommendation in force when a scale was picked by hand
function currentScaleRecommendation() {
  const recommended = recommendedTimeScale(state.elements, { mode: getPulsePlayback().mode });
  return { recommended, key: recommended.mechanics ? 'mechanics' : recommended.scaleNsPerSecond };
}
function autoAdjustTimeScale() {
  const { recommended, key } = currentScaleRecommendation();
  const next = nextAutoScale(key, { lastAuto: lastAutoScale, manualFor: manualScaleFor });
  lastAutoScale = next.lastAuto;
  manualScaleFor = next.manualFor;
  if (!next.apply) return;
  const label = recommended.mechanics ? 'Mechanics' : (TIME_SCALES.find(s => s.ns === key) || {}).label || '';
  if (recommended.mechanics) setMechanicsMode(true);
  else setPulseSpeed(recommended.scaleNsPerSecond);
  showToast(`Time scale automatically adjusted to ${label} to show the animation${recommended.driver ? ` of ${recommended.driver}` : ''}.`);
}

// Small popup anchored above a specific element (screen coordinates) — used
// both for the pulse-representation switch and the illustrative-motion
// notice below.
let anchoredPopupTimer = null;
function showAnchoredPopup({ message, x, y } = {}) {
  const popup = $('pulseModePopup');
  if (!popup || !message) return;
  popup.textContent = message;
  popup.style.left = `${Math.round(x)}px`;
  popup.style.top = `${Math.round(y - 26)}px`;
  popup.hidden = false;
  popup.classList.add('is-visible');
  clearTimeout(anchoredPopupTimer);
  anchoredPopupTimer = setTimeout(() => {
    popup.classList.remove('is-visible');
    anchoredPopupTimer = setTimeout(() => { popup.hidden = true; }, 250);
  }, 3000);
}

// The piezo stage and the retroreflector's delay-line motion are excluded
// from every time-scale sync — they always run on an illustrative wall
// clock (see canvas.js). Warn once per element, the moment it actually
// starts moving, so that isn't mistaken for a real timing bug.
const warnedIllustrativeIds = new Set();
function announceIllustrativeMotion() {
  for (const el of state.elements) {
    if (el.type !== 'stage' && el.type !== 'retroreflector') continue;
    if (warnedIllustrativeIds.has(el.id)) continue;
    if (elementDriveHz(el) === null) continue; // not actually moving yet
    warnedIllustrativeIds.add(el.id);
    const v = state.view;
    showAnchoredPopup({
      message: 'Animation timescale is illustrative only, not physically accurate.',
      x: el.x * v.z + v.x,
      y: el.y * v.z + v.y,
    });
  }
}

// Shared top-center toast — originally built for the auto time-scale
// notice, now a general-purpose transient message slot (e.g. the inspector's
// transform-limited-pulse recompute notice).
let timeScaleToastTimer = null;
function showToast(message) {
  const toast = $('timeScaleToast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  toast.classList.add('is-visible');
  clearTimeout(timeScaleToastTimer);
  timeScaleToastTimer = setTimeout(() => {
    toast.classList.remove('is-visible');
    timeScaleToastTimer = setTimeout(() => { toast.hidden = true; }, 300);
  }, 4200);
}

// Which release this copy is, and -- for a kept copy at /v1.2/sketch/ that a
// newer release has since replaced -- a way to the current app. The kept copy
// cannot know what came after it, so it asks the site's release list; with no
// network it simply says nothing.
async function renderRelease() {
  $('aboutVersion').textContent = APP_RELEASE ? `Version ${APP_RELEASE}.` : 'Development build, not a published release.';
  const kept = archivedRelease(location.pathname);
  if (!kept || state.embedMode) return;
  try {
    const res = await fetch('../../releases.json', { cache: 'no-store' });
    if (!res.ok) return;
    const latest = releasePath((await res.json()).releases?.at(-1)?.version);
    if (!latest || latest === kept) return;
    $('releaseNoticeMessage').textContent = `This is OpticalSetup ${kept}, kept so that setups shared from it keep opening as they were made. The current version is ${latest}.`;
    // Set here, not in the page: an embed must hold no link that could
    // navigate its frame, and an embed never reaches this line.
    $('releaseNoticeLink').href = '../../sketch/';
    $('releaseNotice').hidden = false;
  } catch (_) { /* offline: nothing to report */ }
}

function renderAutosaveRecovery() {
  const recovery = state.autosaveRecovery;
  $('autosaveRecovery').hidden = state.embedMode || !recovery;
  if (!recovery) return;
  $('autosaveRecoveryMessage').textContent = `${recovery.message} Autosave is paused to protect the saved data. You can keep editing and use Save to download your current canvas.`;
  $('btnDownloadRecovery').disabled = typeof recovery.text !== 'string';
}

function bindToolbar() {
  let shareUrl = '', shareQrSvg = '', shareSceneText = '';
  const about = $('aboutDialog');
  const openAbout = () => { $('mobileMenu').close(); about.showModal(); };
  $('btnAbout').addEventListener('click', openAbout);
  $('btnMobileAbout').addEventListener('click', openAbout);
  $('aboutClose').addEventListener('click', () => about.close());
  about.addEventListener('click', event => { if (event.target === about) about.close(); });
  const closeShare = () => $('shareDialog').close();
  $('shareClose').addEventListener('click', closeShare);
  $('shareDialog').addEventListener('click', event => { if (event.target === $('shareDialog')) closeShare(); });
  $('shareCopy').addEventListener('click', async () => {
    await copyText(shareUrl);
    $('shareCopy').textContent = 'Copied!';
    setTimeout(() => { $('shareCopy').textContent = 'Copy link'; }, 1600);
  });
  $('shareDownloadQR').addEventListener('click', () => download(
    'opticalsetup-qr.svg',
    shareQrSvg,
    'image/svg+xml',
  ));
  $('shareDownloadSetup').addEventListener('click', () => download(
    'optical-setup.json',
    shareSceneText,
    'application/json',
  ));
  const proposalDialog = $('proposalDialog');
  const proposalForm = $('proposalForm');
  const closeProposal = () => proposalDialog.close();
  $('proposalClose').addEventListener('click', closeProposal);
  $('proposalCancel').addEventListener('click', closeProposal);
  proposalDialog.addEventListener('click', event => { if (event.target === proposalDialog) closeProposal(); });
  $('btnPropose').addEventListener('click', () => {
    if (!hasScene()) return;
    proposalForm.reset();
    $('proposalError').hidden = true;
    proposalDialog.showModal();
    $('proposalName').focus();
  });
  proposalForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!proposalForm.reportValidity()) return;
    const submit = $('proposalSubmit');
    const error = $('proposalError');
    submit.disabled = true;
    submit.textContent = 'Preparing setup…';
    error.hidden = true;
    try {
      const sketch = serialize();
      parseSketch(sketch, registry);
      const svg = buildSVG();
      if (/\b(?:NaN|Infinity)\b/.test(svg)) throw new Error('The setup contains invalid geometry');
      const setupURL = await buildShareURL(sketch, officialShareBase(location.pathname));
      const issueURL = buildExampleProposalIssueURL({
        name: $('proposalName').value,
        description: $('proposalDescription').value,
        reference: $('proposalReference').value,
        shareURL: setupURL,
      });
      window.location.assign(issueURL);
    } catch (err) {
      error.textContent = err.message || 'Could not prepare the GitHub proposal.';
      error.hidden = false;
      submit.disabled = false;
      submit.innerHTML = 'Continue on GitHub <span aria-hidden="true">↗</span>';
    }
  });
  $('btnNew').addEventListener('click', () => {
    if (!hasScene()) { cancelTool(); return; }
    if (!confirm('Clear the current sketch? (Undo brings it back.)')) return;
    pushUndo();
    cancelTool();
    state.elements = []; state.beams = []; state.selection = null;
    changed(); renderInspector();
  });
  $('btnOpen').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const scene = parseSketch(await f.text(), registry);
      if (hasScene() && !confirm(`Open “${f.name}”? This replaces the current sketch (Undo brings it back).`)) return;
      pushUndo();
      cancelTool();
      replaceScene(scene);
      renderInspector(); zoomFit();
    } catch (err) {
      alert('Could not open file: ' + err.message);
    } finally {
      e.target.value = '';
    }
  });
  $('btnSave').addEventListener('click', () => download('optical-setup.json', serialize(), 'application/json'));
  $('btnDownloadRecovery').addEventListener('click', () => {
    const text = state.autosaveRecovery?.text;
    if (typeof text === 'string') download('optical-setup-recovery.json', text, 'application/json');
  });
  $('btnReplaceRecovery').addEventListener('click', () => {
    if (!confirm('Replace the unreadable saved setup with the current canvas? Download the saved data first if you need to keep a copy.')) return;
    if (!replaceRecoveredAutosave()) alert('The current canvas could not be saved. The previous saved data is still protected.');
    renderAutosaveRecovery();
  });
  $('btnShare').addEventListener('click', async () => {
    const button = $('btnShare');
    button.disabled = true;
    try {
      // The scene can change while the payload is being compressed, so build
      // against a settled scene and only put the snapshot in the address bar
      // if it still matches what is on the canvas. Parking a stale one there
      // would survive to the next reload and undo the edit that raced it.
      const { scene: sketch, url, settled } = await shareURLForScene(
        serialize, text => buildShareURL(text));
      if (!settled) {
        // Still moving after a rebuild: the visitor is mid-edit. Publishing
        // now would hand them a link to a scene they are not looking at --
        // through the dialog and QR as much as the address bar -- so stop
        // rather than share something stale.
        showToast('The canvas changed while the link was building — press Share again.');
        return;
      }
      history.replaceState(null, '', url);
      // The auto-copy is best-effort: restrictive clipboard permissions must
      // not block the dialog, which offers its own Copy button and a
      // selectable URL field as the fallback.
      let copied = true;
      // What leaves the page is the pinned link; see pinShareURL().
      const link = pinShareURL(url);
      try { await copyText(link); } catch (_) { copied = false; }
      // The clipboard is the longest await in this handler -- it can sit on a
      // permission prompt for seconds -- and the canvas stays live underneath
      // it. An edit landing there has already retired the fragment through the
      // change listener, so the address bar is consistent; what is left is the
      // dialog and its QR, which would still describe the pre-edit scene.
      // Nothing is published unless the scene still matches what was built.
      if (serialize() !== sketch) {
        showToast('The canvas changed while the link was building — press Share again.');
        return;
      }
      shareUrl = link;
      shareSceneText = sketch;
      $('shareURL').value = link;
      try {
        shareQrSvg = qrSVG(link);
        $('shareQR').innerHTML = shareQrSvg;
        $('shareQRNote').textContent = 'Scan to open this exact optical setup.';
        $('shareDownloadQR').disabled = false;
      } catch (err) {
        shareQrSvg = '';
        $('shareQR').innerHTML = '<div class="share-qr-unavailable"><strong>QR unavailable</strong><br>This self-contained link contains more data than one QR code can hold.</div>';
        $('shareQRNote').textContent = 'Copy the complete link or download the setup file instead.';
        $('shareDownloadQR').disabled = true;
      }
      $('shareDialog').showModal();
      if (copied) {
        button.textContent = 'Copied!';
        setTimeout(() => { button.textContent = 'Share'; }, 1600);
      }
    } catch (err) {
      alert('Could not create share link: ' + err.message);
    } finally {
      button.disabled = false;
    }
  });
  $('btnSVG').addEventListener('click', exportSVG);
  $('btnPNG').addEventListener('click', () => exportPNG(3));
  const gifDialog = $('gifDialog');
  const closeGIF = () => gifDialog.close();
  $('btnGIF').addEventListener('click', () => {
    $('gifStatus').classList.remove('is-error');
    $('gifStatus').textContent = 'Figure frame sets the crop; otherwise the whole animation is fitted.';
    gifDialog.showModal();
  });
  $('gifClose').addEventListener('click', closeGIF);
  $('gifCancel').addEventListener('click', closeGIF);
  gifDialog.addEventListener('click', event => { if (event.target === gifDialog) closeGIF(); });
  $('gifForm').addEventListener('submit', async event => {
    event.preventDefault();
    const submit = $('gifSubmit');
    const status = $('gifStatus');
    const durationSeconds = Number($('gifDuration').value);
    const fps = Number($('gifFPS').value);
    if (durationSeconds * fps > 240) {
      status.classList.add('is-error');
      status.textContent = 'This capture exceeds 240 frames. Shorten the acquisition or lower the frame rate.';
      return;
    }
    submit.disabled = true;
    status.classList.remove('is-error');
    status.textContent = 'Rendering frames 0%…';
    try {
      await exportGIF({
        durationSeconds,
        fps,
        maxDimension: Number($('gifSize').value),
        playback: getPulsePlayback(),
        onProgress: value => { status.textContent = `Rendering frames ${Math.round(value * 100)}%…`; },
      });
      status.textContent = 'GIF downloaded. It loops continuously.';
    } catch (err) {
      status.classList.add('is-error');
      status.textContent = err.message || 'Could not export the GIF.';
    } finally {
      submit.disabled = false;
    }
  });
  $('btnUndo').addEventListener('click', () => { undo(); renderInspector(); });
  $('btnRedo').addEventListener('click', () => { redo(); renderInspector(); });
  $('btnGrid').addEventListener('click', () => { state.showGrid = !state.showGrid; syncToolbar(); renderAll(); });
  $('btnSnap').addEventListener('click', () => { state.snap = !state.snap; syncToolbar(); });
  $('btnFocal').addEventListener('click', () => { state.showFocal = !state.showFocal; syncToolbar(); renderAll(); });
  $('btnZoomIn').addEventListener('click', () => zoomBy(1.25));
  $('btnZoomOut').addEventListener('click', () => zoomBy(0.8));
  $('btnZoomFit').addEventListener('click', zoomFit);
  $('btnPulsePlay').addEventListener('click', () => setPulsePlaying(!getPulsePlayback().playing));
  $('btnPulseReset').addEventListener('click', resetPulseTime);
  // Physical packets move at c x scale, schematic ones one spacing per
  // period: the watchable scale depends on which is shown.
  $('pulseDisplay').addEventListener('change', e => { setPulseDisplayMode(e.target.value); autoAdjustTimeScale(); });
  $('pulseSpeed').addEventListener('change', e => {
    manualScaleFor = currentScaleRecommendation().key; // an explicit pick wins until the scene changes tier again
    if (e.target.value === 'mechanics') setMechanicsMode(true);
    else setPulseSpeed(parseFloat(e.target.value)); // also clears mechanics mode
  });

  const mobileMenu = $('mobileMenu');
  $('btnMobileMenu').addEventListener('click', () => mobileMenu.showModal());
  $('mobileMenuClose').addEventListener('click', () => mobileMenu.close());
  mobileMenu.addEventListener('click', event => { if (event.target === mobileMenu) mobileMenu.close(); });
  mobileMenu.querySelectorAll('[data-mobile-action]').forEach(button => {
    button.addEventListener('click', () => {
      const target = {
        new: 'btnNew', open: 'btnOpen', save: 'btnSave', share: 'btnShare', propose: 'btnPropose', svg: 'btnSVG', png: 'btnPNG', gif: 'btnGIF',
      }[button.dataset.mobileAction];
      $(target)?.click();
      mobileMenu.close();
    });
  });

  $('btnAdd').addEventListener('click', () => setMobileSheet('palette', true));
  $('btnProperties').addEventListener('click', () => setMobileSheet('inspector', true));
  $('btnTrash').addEventListener('click', () => { deleteSelected(); renderSelection(); });
  $('closePalette').addEventListener('click', () => closeMobileSheet('palette'));
  $('closeInspector').addEventListener('click', () => closeMobileSheet('inspector'));
  $('mobileBackdrop').addEventListener('click', () => {
    closeMobileSheet('palette');
    closeMobileSheet('inspector');
  });
  $('btnMobileToolCancel').addEventListener('click', cancelTool);
  $('btnMobileToolDone').addEventListener('click', () => {
    if (state.tool === 'beam') finishBeam();
    else if (isPolygonDrawing()) finishPolygon();
    renderSelection();
  });
}

function bindContextMenu() {
  const menu = $('contextMenu');
  const wrap = $('canvasWrap');
  const hide = () => { menu.hidden = true; };
  document.addEventListener('optics:contextmenu', event => {
    const detail = event.detail;
    if (!detail || state.embedMode) { hide(); return; }
    const rect = wrap.getBoundingClientRect();
    const rotate = menu.querySelector('[data-action="rotate"]');
    const duplicate = menu.querySelector('[data-action="duplicate"]');
    if (rotate) rotate.hidden = detail.kind !== 'element' || !detail.rotatable;
    if (duplicate) duplicate.hidden = detail.duplicable === false;
    menu.hidden = false;
    const width = menu.offsetWidth || 178, height = menu.offsetHeight || 116;
    menu.style.left = `${Math.max(6, Math.min(rect.width - width - 6, detail.clientX - rect.left))}px`;
    menu.style.top = `${Math.max(6, Math.min(rect.height - height - 6, detail.clientY - rect.top))}px`;
    menu.querySelector('[data-action="duplicate"]')?.focus({ preventScroll: true });
  });
  menu.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    hide();
    if (action === 'duplicate') duplicateSelected();
    else if (action === 'rotate') rotateSelected(45);
    else if (action === 'delete') deleteSelected();
  });
  window.addEventListener('pointerdown', event => { if (!menu.hidden && !menu.contains(event.target)) hide(); }, true);
  window.addEventListener('blur', hide);
  menu.addEventListener('keydown', event => {
    const buttons = [...menu.querySelectorAll('[data-action]:not([hidden])')];
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); hide();
      document.querySelector('#opticsCanvas')?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      buttons[(index + delta + buttons.length) % buttons.length]?.focus();
    }
  });
}

// Create a detector screen already wired to `sensorId` and drop it in the
// first clear spot on the side its cable leaves from, so connecting a readout
// is one click instead of place-then-find-the-sensor-in-a-dropdown.
function connectDetectorScreen(sensorId) {
  if (state.embedMode) return;
  const sensor = state.elements.find(el => el.id === sensorId);
  if (!sensor || !registry[sensor.type]?.readoutKind) return;
  pushUndo();
  const screen = createElement('display', sensor.x, sensor.y);
  screen.params.sensorId = sensor.id;
  const spot = findFreePlacement(screen, state.elements, sensor, dataPortDirection(sensor));
  screen.x = spot.x;
  screen.y = spot.y;
  state.elements.push(screen);
  state.selection = { kind: 'element', id: screen.id };
  changed();
  renderInspector();
  showToast(`Detector screen connected to ${sensor.label || registry[sensor.type].label}`);
}

// inspector panel buttons dispatch these
document.addEventListener('optics:delete', deleteSelected);
document.addEventListener('optics:duplicate', duplicateSelected);
document.addEventListener('optics:connectscreen', e => connectDetectorScreen(e.detail?.sensorId));
document.addEventListener('optics:clearvoxels', e => clearVoxelPreview(e.detail?.stageId));
document.addEventListener('optics:toolchange', e => syncToolMode(e.detail));
document.addEventListener('optics:pulsestate', e => syncPulseControls(e.detail));
document.addEventListener('optics:pulserepresentation', e => showAnchoredPopup(e.detail));
document.addEventListener('optics:viewchange', e => syncViewControls(e.detail));
document.addEventListener('optics:toast', e => { if (e.detail?.message) showToast(e.detail.message); });

// Opening a linked scene as a workbench replaces whatever the visitor already
// had on the bench, and that bench may hold unsaved work. There are now ~73
// pages whose "Open in the canvas" does this, so it cannot be silent: ask
// first, and push the displaced scene onto the undo stack so a visitor who
// says yes and regrets it can step straight back.
//
// The undo stack alone was not enough, which is why the confirm is here: the
// first edit to the linked scene overwrites the autosave and pushes another
// entry above the snapshot, so after any editing the old bench is neither one
// undo away nor on disk. Consent is what makes that acceptable.
//
// Returns false if the visitor declined, in which case the caller leaves the
// bench alone -- already reloaded into state here -- and does not load the
// linked scene.
function preserveWorkbenchInUndo() {
  if (!loadAutosave(registry)) return true;
  if (!state.elements.length && !state.beams.length) return true;
  const count = state.elements.length;
  const ok = confirm(
    `Opening this setup will replace the ${count} item${count === 1 ? '' : 's'} on your canvas.\n\n`
    + 'Undo brings your current setup back if you change your mind.\n\nOpen it?');
  if (!ok) return false;
  pushUndo();
  state.elements.length = 0;
  state.beams.length = 0;
  state.selection = null;
  return true;
}

const sceneKey = scene => JSON.stringify({ elements: scene.elements, beams: scene.beams });

function openSharedScene(scene) {
  // Share parks its link in the address bar, so a reload before the next
  // edit arrives here carrying the visitor's own saved scene. There is
  // nothing to replace then: open it with no question, and no undo entry
  // that would only restore the same scene.
  if (loadAutosave(registry) && sceneKey(state) === sceneKey(scene)) {
    replaceScene(scene, { resetHistory: true });
    zoomFit();
    return;
  }
  if (!preserveWorkbenchInUndo()) {
    // The visitor chose the already-saved workbench. Retire the declined
    // snapshot so a reload does not ask to replace that work again.
    clearSharedSceneURL();
    return;
  }
  // preserveWorkbenchInUndo() saved the old bench before clearing it.
  // Keep that history when the incoming scene writes its first autosave.
  replaceScene(scene);
  zoomFit();
}

// ---------- boot ----------
window.addEventListener('DOMContentLoaded', async () => {
  const params = sceneParamsFromURL();
  const demoType = params.get('demo');
  const communitySlug = params.get('community');
  const exampleSlug = params.get('example');
  const isTypeDemo = Boolean(demoType && (FIBER_DEMOS.has(demoType) || SCENE_DEMOS.has(demoType)
    || (registry[demoType] && !registry[demoType].hidden)));
  const isCommunityScene = Boolean(!isTypeDemo && communitySlug);
  const isExampleScene = Boolean(!isTypeDemo && !isCommunityScene && exampleSlug);
  // Which scene to load, and how to present it, are two separate questions.
  // Any of the three scene params can be opened either way: bare, the scene
  // becomes the visitor's own workbench with the full toolbar behind it;
  // with ?embed=1 it is a flat, non-interactive picture for a page to frame.
  const hasLinkedScene = isTypeDemo || isCommunityScene || isExampleScene;
  const isEmbed = hasLinkedScene && params.get('embed') === '1';

  // The mode has to be set before initCanvas(), which synchronously registers
  // the pointer, wheel and key handlers: deciding afterwards would leave them
  // bound and the embed guards dead. SVG descendants that set their own
  // pointer-events: all -- markdown links, display controls -- would then
  // still deliver events through them, whatever the canvas CSS says.
  if (isEmbed) {
    state.embedMode = true;
    document.body.classList.add('embed-mode');
    // The brand is a link to the homepage with no target, so inside an iframe
    // it navigates the frame rather than the tab: the whole site loads into
    // the preview, and a wiki page opened from there embeds another preview
    // inside that one, nesting as far as the visitor keeps clicking. An embed
    // has no navigation of its own, so drop the href and keep the mark --
    // an <a> without href is not a link and is not focusable.
    const brand = document.querySelector('.brand');
    if (brand) brand.removeAttribute('href');
  }
  initTheme($('btnTheme'));
  initCanvas($('canvas'), $('status'));
  initInspector($('inspectorContent'));
  if (!isEmbed) buildPalette();
  syncToolMode();
    bindToolbar();
    bindContextMenu();
  if (!isEmbed) { bindExamples(); bindCommunity(); }
  bindKeys();
  setSelectionCallback(renderSelection);
  setMeasurementsCallback(refreshMeasurements);
  // [scene-change-listener] test/shared-scene-reload.test.js pulls this block
  // out and runs it, so it exercises the real listener rather than a copy that
  // could drift from it. Keep the marker; the test finds the call by it rather
  // than by matching the source formatting.
  onChange(() => {
    // Retire the snapshot only once the scene is safely in the autosave.
    // changed() swallows a failed write, and loading a shared link calls
    // replaceScene() and so changed() before any edit -- so without the
    // autosaved check, a visitor with storage disabled or full would lose
    // the fragment too and reload into an empty canvas.
    if (!state.embedMode && state.autosaved) clearSharedSceneURL();
    renderAll(); syncToolbar(); refreshMeasurements(); autoAdjustTimeScale(); announceIllustrativeMotion();
  });

  // A visitor who declines the replacement keeps the bench that
  // preserveWorkbenchInUndo() has already loaded back into state, and the
  // linked scene is simply not loaded.
  const loadLinked = !hasLinkedScene || isEmbed || preserveWorkbenchInUndo();

  if (isTypeDemo && loadLinked) {
    // The showcased component plus a source, so its optical function is
    // visible. Framed with ?embed=1 this is the flat preview a wiki page
    // shows; without it, the same scene opens as the visitor's workbench.
    const build = demoScenes[demoType];
    const built = build ? build() : [createElement(demoType, 0, 0)];
    const sceneElements = Array.isArray(built) ? built : (built.elements || []);
    const sceneBeams = Array.isArray(built) ? [] : (built.beams || []);
    state.elements.push(...sceneElements);
    // A demo can fix its animation's time scale when the automatic pick
    // (from the repetition rate) runs too fast to follow; it counts as a
    // chosen scale, so the automatic adjustment leaves it alone.
    if (!Array.isArray(built) && Number.isFinite(built.timeScaleNs)) {
      manualScaleFor = currentScaleRecommendation().key;
      setPulseSpeed(built.timeScaleNs);
    }
    if (sceneBeams.length) {
      const parsed = parseSketch(JSON.stringify({ elements: [], beams: sceneBeams }), registry);
      state.beams.push(...parsed.beams);
    }
    // A fiber demo's subject is the drawn path, not one of the elements that
    // feed it, so select the beam instead.
    // Nothing is selected either way. An embed has no inspector to explain a
    // selection any more, so selecting the subject would do nothing but draw a
    // dashed box and rotate/resize/tune handles over a picture that cannot be
    // edited. Opened as a workbench, the scene is the visitor's and starts
    // clean like any other file they load.
  } else if (isCommunityScene && loadLinked) {
    // The actual submitted scene, with no single "hero" element.
    try {
      const entry = community.find(e => e.slug === communitySlug);
      if (!entry) throw new Error('Unknown community setup');
      const res = await fetch(entry.path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const scene = parseSketch(JSON.stringify(data.scene), registry);
      state.elements.push(...scene.elements);
      state.beams.push(...scene.beams);
    } catch (err) {
      console.error('Could not load community setup:', err);
    }
  } else if (isExampleScene && loadLinked) {
    // Example embed: same locked treatment as the community embed above —
    // the whole curated setup is there to click through. Examples/*.json is
    // the plain native save format (no {scene: ...} wrapper), same as
    // loadExample() above.
    try {
      const entry = examples.find(e => e.slug === exampleSlug);
      if (!entry) throw new Error('Unknown example');
      const res = await fetch(entry.path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const scene = parseSketch(await res.text(), registry);
      state.elements.push(...scene.elements);
      state.beams.push(...scene.beams);
    } catch (err) {
      console.error('Could not load example:', err);
    }
  } else if (!hasLinkedScene) {
    let sharedScene = null;
    try {
      const sharedText = await sharedSceneFromURL();
      if (sharedText) sharedScene = parseSketch(sharedText, registry);
    } catch (err) {
      alert('Could not open shared sketch: ' + err.message);
    }

    if (sharedScene) {
      openSharedScene(sharedScene);
    } else if (!loadAutosave(registry)) {
      // Starter scene: the three sources, nothing else. A worked setup here
      // reads as "this is the thing to study" rather than "this is yours to
      // build", and it has to be cleared before anyone can start. Three lit
      // beams show the tracer working and leave the bench empty.
      const mk = (t, x, y, rot = 0, params = {}, label = '') => {
        const e = createElement(t, x, y); e.rot = rot; Object.assign(e.params, params);
        if (label) { e.label = label; e.showLabel = true; }
        return e;
      };
      state.elements.push(
        // Two lines, not one: at 18 pt a single line of this runs 329 mm wide
        // against a 315 mm canvas on a 375 px phone, so it clipped. The break
        // is explicit in the text rather than split across two labels, since
        // markdownLayout already lays out on newlines; wrapped, the widest
        // line is 251 mm and fits any width without shrinking the type.
        mk('textlabel', 50, 100, 0, {
          text: 'Choose a source and add\ncomponents from the library.',
          fontSize: 18, fill: '#333333',
        }),
        mk('cwlaser', 98, 150, 0, {}),
        // 920 nm: the Ti:sapphire-ish line most of the pulsed examples use, and
        // far enough into the infrared that its beam reads differently from the
        // 532 nm one above it.
        mk('pulsedlaser', 98, 200, 0, { wavelength: 920 }),
        mk('sclaser', 98, 250, 0, {}),
      );
    }
  }
  renderAll();
  renderSelection();
  syncToolbar();
  // A scene loaded straight from the URL -- a wiki embed, an example page, a
  // shared link -- never went through onChange, so it never picked a time
  // scale for whatever is moving in it. Without this a setup whose whole
  // point is an animation opens frozen at the default scale.
  autoAdjustTimeScale();
  syncPulseControls();
  syncMobileSheets();

  renderAutosaveRecovery();
  renderRelease();

  if (hasLinkedScene && loadLinked) {
    zoomFit();
  }
  if (!isEmbed) {
    // Deep link from the wiki ("Open in the canvas" on a component page):
    // ?place=<type> arms the placement tool for that component on load.
    const placeType = params.get('place');
    if (placeType && FIBER_DEMOS.has(placeType)) {
      startBeamTool(placeType);
    } else if (placeType && registry[placeType] && !registry[placeType].hidden) {
      startPlacing(placeType);
    }
  }
  window.addEventListener('resize', () => {
    renderAll();
    if (!isMobileLayout()) {
      $('palette').classList.remove('mobile-open');
      $('inspector').classList.remove('mobile-open');
    }
    syncMobileSheets();
  });
});
