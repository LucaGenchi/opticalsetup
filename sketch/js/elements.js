// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { scopeTag } from './readout-scope.js';
import { conicMirrorGeometry, conicMirrorSize, conicMirrorSVG, conicMirrorSurfaces } from './conic-mirror.js';
// Registry of optical elements.
// Local coordinates: element centered at (0,0); default optical propagation is along +x.
// def = { label, category, size:{w,h}|fn(el), params:[...], svg(el)->string,
//         surfaces(el)->[{x1,y1,x2,y2,kind,data}], source(el)->[rays],
//         immersionSource(el)->{x,y}, immersionContact(el)->segment|segments }
// Surface kinds handled by the tracer include mirror, lens, metalens, cmirror,
// refract, dichroic, filter, split, grating, AOM/AOD, absorb, and transmit.

import { distToSegment, esc, formatSignal, rotPt, smoothPath, toWorld, wavelengthToColor, newScatterSeed } from './util.js';
import { uid } from './util.js';
import { emissionRayCount, ISOTROPIC_KINDS } from './emission.js';
import { aimedFanSpan, objectAimScene } from './object-aim.js';
import { polygonScannerState, polygonScannerVertices, polygonScannerSurfaces, polygonScannerFacetWidth } from './polygon-scanner.js';
import { markdownLayout, markdownTextSVG } from './markdown.js';
import {
  ZOOM_OFFSET_LIMIT, ZOOM_REGION_MAX, ZOOM_REGION_MIN, ZOOM_SHAPES,
  zoomFrameSVG, zoomGeometry, zoomHitTest, zoomMaxMagnification, zoomScaleBarMaxMm, zoomViewBox,
} from './zoom.js';
import {
  RULER_LENGTH_MAX, RULER_LENGTH_MIN, rulerEditCandidate, rulerHandleDrag,
  rulerHitTest, rulerLocalBounds, rulerModeParams, rulerPoints, rulerSVG, rulerValueText,
} from './ruler.js';
import { LAMP_PRESETS, lampColor, lampLineSummary } from './lamps.js';
import { meetInTime, spaceBetween, wholeBeams, ramanDonors, pairWorkedWith, beamAtPoint, compressorGddReading, detectorReading, displacerReading, faradayReading, matchingReading, CRYSTAL_POWER_NOTE, CRYSTAL_POLARIZATION_NOTE, metalensReading, mixReading, objectImageReading, objectivePupilFill, opaReading, opoReading, phasePlateIllumination, probeAt, probeBeamsAt, probePowerAt, specimenFocusReading, specimenRamanReading, specimenSrsNote, specimenTimingReading, supercontinuumReading, twoBeamPartner, MIN_OVERLAP } from './raytrace.js';
import { NONLINEAR_ORDER } from './sectioning.js';
import { opaSettings, opaGainAt, MAX_OPA_STAGES, MAX_GATE_BANDWIDTH_RATIO, MIN_PHASE_KEPT_GAIN } from './opa.js';
import { idlerWavelength, MAX_CONVERSION, MAX_OPO_DEPLETION, mixOverlap, opoSignalAt, parseWavelengthList, SC_MEDIA } from './parametric.js';
import {
  probeAveragePowerW, formatPowerMw, probeDurationLabel, probeTimeWindowNs, probeSpectrumRange,
  probeBeamWeights, probeSpectrumRangeAll, combinedSpectrumSamples, probeTimingSummary, probeTimingLabel, syncedTimeWindowNs,
  formatPathMm, formatDelayPs, upstreamProbePath, probePathDifference,
  formatTimeAxisNs,
} from './probe.js';
import {
  LED_MAX_BANDWIDTH_NM, LED_MIN_BANDWIDTH_NM, LED_PRESETS, ledBands,
  linewidthForCoherenceLengthNm, resolveSourceSpectrum, spectrumSamples, supercontinuumTransformLimitFs, transformLimitedBandwidthNm,
} from './spectrum.js';
import { coherencePathMm } from './spectral-coherence.js';
import { sourceBeamParameter, noBeamReason } from './beam-propagation.js';
import { FARADAY_MATERIAL_OPTIONS, isolatorFieldLength, isolatorFigures, rotationForCrossingDeg, verdetAt } from './faraday.js';
import { CUSTOM_INDEX_RANGE, DISPLACER_MATERIAL_OPTIONS, plateWalkoff, principalIndices } from './uniaxial.js';
import { CRYSTAL_LENGTH_RANGE, PHASE_MATCHING_OPTIONS, crystalLengthMm, hasPhaseMatching, phaseMatchingAcceptance, phaseMatchingAngle, walkoffAt } from './phase-matching.js';
import { beamFromQ } from './gaussian-beam.js';
import {
  boundaryBounds, boundaryPathData, boundarySegments, isSimpleBoundary,
  pointInBoundary, sampleBoundary,
} from './polygon.js';
import { polarizationDescription, stokesAngleDeg, degreeOfPolarization } from './polarization.js';
import {
  authoredPulseTiming, glassIndex, isDispersiveGlass, GLASS_OPTIONS, MAX_BANDWIDTH_NM, MAX_SOURCE_GDD_FS2, MIN_BANDWIDTH_NM,
} from './glass.js';
import {
  MIN_CEMENT_GAP, MAX_SURFACE_ROWS, PRESET_OPTIONS, normalizeSurfaceTable, surfaceRowsOf, surfaceTableAxialColour,
  surfaceTableCardinals, surfaceTableSummary, surfaceTableToBodies, realizedSurfaces, AIR as LENSGROUP_AIR,
} from './lensgroup.js';

export { MIN_CEMENT_GAP, MAX_SURFACE_ROWS };
import {
  OBJECTIVE_DEFAULT_PRESET, OBJECTIVE_FRONT_X, OBJECTIVE_MEDIA, OBJECTIVE_NA_DEFAULT,
  OBJECTIVE_PRESETS, OBJECTIVE_PRESET_GROUPS, OBJECTIVE_SHOULDER_X, OBJECTIVE_WD_MIN,
  OBJECTIVE_WD_MAX,
  applyObjectivePreset,
  objectiveAcceptanceHalfAngleDeg, objectiveBackX, objectiveBarrelHalfHeight,
  objectiveBarrelHalfHeightAt, objectiveStopX,
  objectiveEffectiveFocalLength, objectiveFrontAperture, objectiveLensPlaneX, objectiveMagnification,
  objectiveMaximumNA, objectiveMaximumWorkingDistance, objectiveMediumIndex, objectiveMediumKey,
  objectiveNumericalAperture, objectivePresetKey, objectivePupilDiameter, objectivePupilRadius,
  objectiveWorkingDistance,
} from './objective.js';
import { scopeTrace } from './pulses.js';
import {
  normalizeAotfChannels, aotfOpenChannels, aotfSummary, legacyAotfPassband,
  normalizeAotfPassband, AOTF_BAND_MIN, AOTF_BAND_MAX, AOTF_BAND_DEFAULT,
} from './aotf.js';
import { aodScanPosition, aodAccessTimeUs, aodMaxScanRateKHz } from './acousto-optic.js';
import { phaseModulatorOpdMm, phaseModulatorPeakOpdMm } from './electro-optic.js';
import {
  ASPHERE_LIMITS, asphereSag, asphereSlope, asphericLensAdjustment, asphericLensCardinals,
  asphericLensGeometry, asphericSurfaceSummary,
} from './asphere.js';

export {
  ASPHERE_LIMITS, asphereSag, asphereSlope, asphericLensAdjustment, asphericLensCardinals,
  asphericLensGeometry, asphericSurfaceSummary,
};

// true when the element's rotation would render baked-in text upside down
function isFlipped(el) {
  const r = ((el.rot || 0) % 360 + 360) % 360;
  return r > 90 && r < 270;
}
// rotation for side-mounted (vertical) text that keeps it readable
function sideTextRot(el) {
  const r = (((el.rot || 0) + 90) % 360 + 360) % 360;
  return (r > 90 && r < 270) ? -90 : 90;
}

const GLASS = '#c9e4f5', GLASS_S = '#4a90c4';
const FREEGLASS_DEFAULT = [
  { x: -36, y: -24 }, { x: 30, y: -24 }, { x: 38, y: 20 }, { x: -26, y: 26 },
];

// ---- thick spherical lens -----------------------------------------------
// A surface of signed radius R with its vertex at xv has its centre of
// curvature at xv + R, so R > 0 bulges toward −x (front-convex) and R < 0
// toward +x. R = 0 is the flat case, drawn and traced as a plain line.
const surfaceSag = (y, xv, R) => (xv + R) - Math.sign(R) * Math.sqrt(Math.max(0, R * R - y * y));

// Radii below the semi-diameter would need a sphere smaller than the lens
// itself; clamping keeps the boundary constructible rather than producing NaN
// geometry at parameter extremes (enforced by test/geometry.test.js).
function thickLensRadii(params) {
  const h = Math.max(0.5, (params.dia ?? 25.4) / 2);
  const clampR = R => {
    const r = Number(R) || 0;
    if (Math.abs(r) < 1e-6) return 0;                       // flat
    return Math.sign(r) * Math.max(Math.abs(r), h * 1.02);
  };
  return { h, R1: clampR(params.r1), R2: clampR(params.r2) };
}

// Glass bodies expose per-surface transmission as a percentage, like every
// other optic's Transmission efficiency; the tracer works in fractions.
export function surfaceTransmission(params = {}) {
  const pct = Number.isFinite(Number(params.transEff)) ? Number(params.transEff) : 98;
  return Math.min(1, Math.max(0, pct / 100));
}

// How a glass body's faces treat light: the per-surface transmission it has
// always had (the default, so saved setups read as before), or bare glass,
// where each face transmits by Fresnel at its real angle of incidence, s and
// p separately, as a prism's faces do, and total internal reflection carries
// its s-p retardance (docs/physics/prism-fresnel.md).
const SURFACE_MODEL_OPTIONS = [['transmission', 'Per-surface transmission'], ['fresnel', 'Bare glass (Fresnel)']];
const surfaceModelParam = (transmissionLabel = 'Per-surface transmission') => ({
  key: 'surfaceModel', label: 'Surfaces', type: 'select', def: 'transmission',
  options: [['transmission', transmissionLabel], SURFACE_MODEL_OPTIONS[1]],
});
const usesTransmission = p => p.surfaceModel !== 'fresnel';
// The tracer's data for one face: a Fresnel face, or a fixed transmission.
export function glassSurfaceData(params = {}, transmission = surfaceTransmission(params)) {
  return params.surfaceModel === 'fresnel' ? { fresnel: true } : { transmission };
}

// Closed boundary for the glass body, plus the centre thickness actually used:
// a strongly biconvex lens with too little centre thickness would have its two
// faces cross at the rim, so the thickness is raised until a real edge remains.
export function thickLensGeometry(params = {}) {
  const { h, R1, R2 } = thickLensRadii(params);
  const MIN_EDGE = 0.4;
  const sag1 = R1 ? surfaceSag(h, 0, R1) : 0;               // sag measured from the vertex
  const sag2 = R2 ? surfaceSag(h, 0, R2) : 0;
  const d = Math.max(Number(params.thickness) || 0.5, MIN_EDGE + sag1 - sag2);
  const xv1 = -d / 2, xv2 = d / 2;
  const xEdge1 = R1 ? surfaceSag(h, xv1, R1) : xv1;
  const xEdge2 = R2 ? surfaceSag(h, xv2, R2) : xv2;

  const points = [{ x: xEdge1, y: h }];
  if (R1) points.push({ x: xv1, y: 0, arc: true });
  points.push({ x: xEdge1, y: -h }, { x: xEdge2, y: -h });
  if (R2) points.push({ x: xv2, y: 0, arc: true });
  points.push({ x: xEdge2, y: h });

  const xs = points.map(p => p.x);
  return { points, h, R1, R2, d, xv1, xv2, span: Math.max(...xs) - Math.min(...xs) };
}

// Some requested combinations cannot describe a closed spherical singlet: a
// radius smaller than the semi-aperture has no real circular edge, while too
// little centre thickness makes the two faces cross. The geometry stays safe
// by realizing the nearest constructible shape; expose that adjustment so the
// inspector never lets the requested numbers silently disagree with the trace.
export function thickLensAdjustment(params = {}) {
  const g = thickLensGeometry(params);
  const requested = {
    r1: Number(params.r1) || 0,
    r2: Number(params.r2) || 0,
    thickness: Number(params.thickness) || 0.5,
  };
  const differs = Math.abs(g.R1 - requested.r1) > 1e-9
    || Math.abs(g.R2 - requested.r2) > 1e-9
    || Math.abs(g.d - requested.thickness) > 1e-9;
  return differs ? { r1: g.R1, r2: g.R2, thickness: g.d } : null;
}

// Paraxial summary of what the surfaces add up to: effective focal length by
// the lensmaker's equation with the thickness term, and the back focal
// distance measured from the rear vertex. Reported to the user rather than
// configured — the trace never consults these.
export function thickLensCardinals(params = {}, wavelength = 587.6) {
  const { R1, R2, d } = thickLensGeometry(params);
  const n = glassIndex(params.glass, wavelength) ?? 1.5;
  const c1 = R1 ? 1 / R1 : 0, c2 = R2 ? 1 / R2 : 0;
  const power = (n - 1) * (c1 - c2 + (n - 1) * d * c1 * c2 / n);
  if (Math.abs(power) < 1e-9) return { f: Infinity, bfd: Infinity, n };
  const f = 1 / power;
  return { f, bfd: f * (1 - (n - 1) * d * c1 / n), n };
}

const formatFocal = v => (Number.isFinite(v) ? `${Number(v.toPrecision(4))}` : '∞ (afocal)');
const formatGeometryValue = v => Number(v.toPrecision(4)).toString().replace('-', '−');
const formatRealizedGeometry = params => {
  const g = thickLensGeometry(params);
  return `R₁ ${formatGeometryValue(g.R1)} · R₂ ${formatGeometryValue(g.R2)} · t ${formatGeometryValue(g.d)} mm`;
};

const formatAsphericGeometry = params => {
  const geometry = asphericLensGeometry(params);
  const adjustment = asphericLensAdjustment(params);
  const values = [
    `R₁ ${formatGeometryValue(geometry.front.R)}`,
    `R₂ ${formatGeometryValue(geometry.rear.R)}`,
    `t ${formatGeometryValue(geometry.d)} mm`,
  ];
  if (adjustment?.frontScale < 1) values.push(`front A terms ×${Number(adjustment.frontScale.toPrecision(3))}`);
  if (adjustment?.rearScale < 1) values.push(`rear A terms ×${Number(adjustment.rearScale.toPrecision(3))}`);
  return values.join(' · ');
};

// Names the shape the two radii actually describe. Worth showing, because the
// standard Cartesian convention the lensmaker's equation needs is famously
// counter-intuitive on the REAR surface: R is positive when the centre of
// curvature lies further along the ray, so a biconvex lens is R1 > 0 with
// R2 < 0 — the rear surface bulges outward at NEGATIVE radius. Reporting the
// resulting shape means nobody has to hold that in their head.
export function thickLensShapeName(params = {}) {
  const { R1, R2 } = thickLensGeometry(params);
  const face = (R, rear) => (R === 0 ? 'plano' : (rear ? R < 0 : R > 0) ? 'convex' : 'concave');
  const front = face(R1, false), back = face(R2, true);
  if (front === 'plano' && back === 'plano') return 'Plane slab';
  if (front === 'plano' || back === 'plano') {
    const curved = front === 'plano' ? back : front;
    return front === 'plano' ? `Plano-${curved}` : `${curved[0].toUpperCase()}${curved.slice(1)}-plano`;
  }
  // Both faces bulging the same way is a bi- lens; one of each is a meniscus.
  if (front !== back) {
    const power = thickLensCardinals(params).f;
    return `Meniscus (${power > 0 ? 'positive' : 'negative'})`;
  }
  return front === 'convex' ? 'Biconvex' : 'Biconcave';
}

// Two glass bodies in true optical contact do not trace correctly: the tracer
// ignores any intersection closer than 0.05 units along a ray, so a pair of
// coincident interfaces loses one of them and the ray wrongly exits into air.
// A hand-built cemented doublet therefore comes out silently wrong rather than
// visibly broken, which is the worst way for a model to fail — so say so.
// The gap itself is defined in lensgroup.js, the module that has to insert it.
export const GLASS_BODY_TYPES = new Set(['thicklens', 'asphericlens', 'freeglass']);

function glassBodyWorldPoints(el) {
  const local = el?.type === 'thicklens' ? thickLensGeometry(el.params).points
    : el?.type === 'asphericlens' ? asphericLensGeometry(el.params).points
    : el?.type === 'freeglass' ? freeglassPoints(el)
      : null;
  if (!local) return null;
  return sampleBoundary(local, { maxAngle: Math.PI / 24 }).map(pt => toWorld(el, pt.x, pt.y));
}

const pointsBounds = pts => ({
  x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)),
  y0: Math.min(...pts.map(p => p.y)), y1: Math.max(...pts.map(p => p.y)),
});

// Closest approach between two sampled boundaries. Bounding boxes alone would
// cry wolf on a cemented pair whose rims interlock while their surfaces are
// millimetres apart, so measure the boundaries themselves — but use the boxes
// first to skip anything obviously far away.
function boundaryGap(a, b) {
  const ba = pointsBounds(a), bb = pointsBounds(b);
  const coarse = Math.max(Math.max(ba.x0 - bb.x1, bb.x0 - ba.x1), Math.max(ba.y0 - bb.y1, bb.y0 - ba.y1));
  if (coarse >= MIN_CEMENT_GAP) return coarse;   // cheap reject
  let best = Infinity;
  const scan = (pts, poly) => {
    for (const pt of pts) {
      for (let i = 0; i < poly.length; i++) {
        best = Math.min(best, distToSegment(pt, poly[i], poly[(i + 1) % poly.length]));
        if (best === 0) return;
      }
    }
  };
  scan(a, b);
  if (best > 0) scan(b, a);
  return best;
}

// The nearest other glass body sitting closer than the tracer can resolve.
// Nested or fully overlapping bodies are a different (also unsupported) case
// and are left to the existing "not surface-merged" note: their boundaries are
// nowhere near each other, so nothing here fires.
const CEMENT_WARN_BELOW = MIN_CEMENT_GAP * 0.99;   // so the recommended gap itself is clean
export function touchingGlassBody(el, elements = []) {
  const mine = glassBodyWorldPoints(el);
  if (!mine || !mine.length) return null;
  for (const other of elements) {
    if (!other || other === el || other.id === el.id || !GLASS_BODY_TYPES.has(other.type)) continue;
    const pts = glassBodyWorldPoints(other);
    if (!pts || !pts.length) continue;
    const gap = boundaryGap(mine, pts);
    if (gap < CEMENT_WARN_BELOW) return { id: other.id, type: other.type, gap: Math.max(0, gap) };
  }
  return null;
}

function freeglassPoints(el) {
  const scale = Math.min(10, Math.max(0.1, el.params.scale || 1));
  const points = Array.isArray(el.params.vertices) && el.params.vertices.length >= 3
    ? el.params.vertices : FREEGLASS_DEFAULT;
  return points.map(p => ({
    x: p.x * scale, y: p.y * scale, ...(p.arc === true ? { arc: true } : {}),
  }));
}

function freeglassEditCandidate(el, index, localPoint) {
  if (!Number.isInteger(index) || !Number.isFinite(localPoint?.x) || !Number.isFinite(localPoint?.y)) return null;
  const scale = Math.min(10, Math.max(0.1, el.params.scale || 1));
  const limit = 5000 * scale;
  const points = freeglassPoints(el);
  if (!points[index]) return null;
  points[index] = {
    x: Math.min(limit, Math.max(-limit, localPoint.x)),
    y: Math.min(limit, Math.max(-limit, localPoint.y)),
    ...(points[index].arc === true ? { arc: true } : {}),
  };
  if (!isSimpleBoundary(points)) return null;
  const b = boundaryBounds(points), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const shift = rotPt(cx, cy, el.rot || 0);
  return {
    x: el.x + shift.x,
    y: el.y + shift.y,
    vertices: points.map(p => ({
      x: (p.x - cx) / scale, y: (p.y - cy) / scale,
      ...(p.arc === true ? { arc: true } : {}),
    })),
  };
}

function rectAbsorb(w, h) {
  const x = w / 2, y = h / 2;
  return [
    { x1: -x, y1: -y, x2: x, y2: -y, kind: 'absorb' },
    { x1: x, y1: -y, x2: x, y2: y, kind: 'absorb' },
    { x1: x, y1: y, x2: -x, y2: y, kind: 'absorb' },
    { x1: -x, y1: y, x2: -x, y2: -y, kind: 'absorb' },
  ];
}

// ---- PMT gain and dark floor --------------------------------------------
// Both are stored as plain multipliers and edited as base-10 exponents. A
// sketch saved before the dark floor existed simply has no `darkInput`, so
// every reader goes through these and gets the default instead of NaN.
export const PMT_MAX_GAIN = 1e7;
const PMT_DARK_MIN_LOG = -8, PMT_DARK_MAX_LOG = -2;

export function pmtGain(params = {}) {
  const stored = Number(params.gain);
  if (!Number.isFinite(stored) || stored < 1) return 1e4;
  return Math.min(PMT_MAX_GAIN, stored);
}

export function pmtGainFromLog(value) {
  const exponent = Math.min(7, Math.max(0, Number(value) || 0));
  // Round to three significant figures so the slider lands on 1e4 and 3.16e4
  // rather than 10000.000000000002.
  const raw = 10 ** exponent;
  const decade = 10 ** Math.floor(Math.log10(raw));
  return Math.min(PMT_MAX_GAIN, Math.max(1, Math.round(raw / decade * 100) / 100 * decade));
}

export function pmtDarkInput(params = {}) {
  const stored = Number(params.darkInput);
  if (!Number.isFinite(stored) || stored <= 0) return 1e-5;
  return Math.min(1, stored);
}

export function pmtDarkFromLog(value) {
  const exponent = Math.min(PMT_DARK_MAX_LOG, Math.max(PMT_DARK_MIN_LOG, Number(value) || PMT_DARK_MIN_LOG));
  const raw = 10 ** exponent;
  const decade = 10 ** Math.floor(Math.log10(raw));
  return Math.round(raw / decade * 100) / 100 * decade;
}

// One-sided detector housing: light is measured at the front face and the
// remaining enclosure simply absorbs it. This lets detectors provide a useful
// readout without pretending the qualitative tracer reports calibrated power.
function detectorSurfaces(w, h, detectorType, detectorData = {}) {
  const x = w / 2, y = h / 2;
  return [
    { x1: -x, y1: -y, x2: -x, y2: y, kind: 'detector', data: { aperture: h, detectorType, ...detectorData } },
    { x1: -x, y1: -y, x2: x, y2: -y, kind: 'absorb' },
    { x1: x, y1: -y, x2: x, y2: y, kind: 'absorb' },
    { x1: x, y1: y, x2: -x, y2: y, kind: 'absorb' },
  ];
}

function signalLamp(el, x, y) {
  const rd = detectorReading(el.id);
  const on = rd && rd.signal > 0.001;
  return `<circle cx="${x}" cy="${y}" r="3.1" fill="${on ? rd.color : '#88919b'}" opacity="${on ? 1 : 0.45}" ` +
    `stroke="#fff" stroke-width="0.8"/>`;
}

export function resolveDisplaySensor(display, elements = []) {
  const sensorId = typeof display?.params?.sensorId === 'string' ? display.params.sensorId : '';
  if (!sensorId || !Array.isArray(elements)) return null;
  return elements.find(candidate => candidate?.id === sensorId
    && candidate.id !== display.id
    && registry[candidate.type]?.readoutKind) || null;
}

export function displayDensity(displayScale = 1) {
  const scale = Math.min(3, Math.max(0.5, Number.isFinite(displayScale) ? displayScale : 1));
  return scale < 0.85 ? 'compact' : scale < 1.45 ? 'standard' : 'expanded';
}

// Detector screens and the beam probe's readout card both expose a "Display
// scale" number, but the range users actually pick from (0.25–1.5) is
// deliberately an octave below the 0.5–3 range the drawing/sizing code was
// tuned against — every use doubles it back out, so the default (1) renders
// at what used to require manually dialing the old control up to 2.
export function displayRenderScale(rawScale = 1, min = 0.25, max = 1.5, factor = 2) {
  return Math.min(max, Math.max(min, Number.isFinite(rawScale) ? rawScale : 1)) * factor;
}

// The beam probe's card reads better a little smaller than the detector
// screen's, so its own "1" is 1.5x the original baseline rather than 2x,
// and the dial runs 0.5x-2x around that.
export const probeScale = el => displayRenderScale(el?.params?.displayScale, 0.5, 2, 1.5);

function availableDisplaySensors(display, elements = []) {
  return Array.isArray(elements) ? elements.filter(candidate => candidate?.id !== display?.id
    && registry[candidate?.type]?.readoutKind) : [];
}

// Which screen views a linked sensor actually has data for. Only the camera
// and the general detector carry more than one readout; a photodiode has a
// single channel of information, so offering it a "wavelength samples" view
// drew a spectrum it never measured underneath its own oscilloscope.
const DISPLAY_VIEWS = {
  camera: ['main', 'spectrum', 'detail'],
  generaldetector: ['main', 'spectrum', 'detail'],
};

export function displayViewsFor(sensorType) {
  return DISPLAY_VIEWS[sensorType] || ['main'];
}

// The view actually rendered: the stored one when the linked sensor supports
// it, else its primary readout. A display keeps its stored view when it is
// re-pointed at a sensor that cannot show it, rather than being rewritten.
export function resolvedDisplayView(display, sensor) {
  const views = displayViewsFor(sensor?.type);
  const stored = display?.params?.displayView;
  return views.includes(stored) ? stored : 'main';
}

export function displayActionUpdate(display, action, elements = []) {
  if (!display || display.type !== 'display') return null;
  if (action === 'power') {
    const screenOn = display.params.screenOn === false;
    return { updates: { screenOn }, message: screenOn ? 'Sensor display on' : 'Sensor display standby' };
  }
  if (action === 'view') {
    const sensor = resolveDisplaySensor(display, elements);
    const views = displayViewsFor(sensor?.type);
    if (views.length < 2) {
      return { updates: {}, message: sensor ? `${displaySensorName(sensor)} has one readout` : 'No sensor connected' };
    }
    const current = views.includes(display.params.displayView) ? display.params.displayView : 'main';
    const displayView = views[(views.indexOf(current) + 1) % views.length];
    return { updates: { displayView }, message: `Display view: ${displayView}` };
  }
  if (action === 'input') {
    const sensors = availableDisplaySensors(display, elements);
    if (!sensors.length) return { updates: { sensorId: '' }, message: 'No sensors available' };
    const ids = ['', ...sensors.map(sensor => sensor.id)];
    const current = ids.includes(display.params.sensorId) ? display.params.sensorId : '';
    const sensorId = ids[(ids.indexOf(current) + 1) % ids.length];
    const sensor = sensors.find(candidate => candidate.id === sensorId);
    return {
      updates: { sensorId },
      message: sensor ? `Display input: ${displaySensorName(sensor)}` : 'Display input disconnected',
    };
  }
  return null;
}

function displaySensorName(sensor) {
  const name = sensor?.label || registry[sensor?.type]?.label || 'Sensor';
  return String(name).trim().slice(0, 18) || 'Sensor';
}

function displaySpectrum(rd) {
  if (!Number.isFinite(rd?.wavelength) || !Number.isFinite(rd?.bandMin) || !Number.isFinite(rd?.bandMax)) return '—';
  return rd.bandMax - rd.bandMin > 2
    ? `${Math.round(rd.bandMin)}–${Math.round(rd.bandMax)} nm`
    : `${Math.round(rd.wavelength)} nm`;
}

function shortSpectrum(rd) {
  if (!Number.isFinite(rd?.wavelength) || !Number.isFinite(rd?.bandMin) || !Number.isFinite(rd?.bandMax)) return '—';
  return rd.bandMax - rd.bandMin > 2
    ? `λ${Math.round(rd.bandMin)}–${Math.round(rd.bandMax)}`
    : `λ${Math.round(rd.wavelength)} nm`;
}

// The display panels share the detector formatter rather than keeping a
// second, coarser one: a coherently near-cancelled port carries a real
// 1.4e-4, and printing that as "0.00" beside a beam that is still drawn is
// exactly the contradiction the interference work set out to remove.
const compactNumber = formatSignal;

function shortPolarization(polarization = '') {
  return String(polarization)
    .replace(/^Linear /, 'LIN ')
    .replace(/^Elliptical /, 'ELLIP ')
    .replace(/^Circular$/, 'CIRC')
    .replace(/^Unpolarized$/, 'UNPOL')
    .replace(/^Mixed linear$/, 'MIX LIN')
    .slice(0, 12);
}

// The mode line names the view and, as issue #313 (A5) asks, the scope: a
// detailed view always states it, a summary only when it is not "in the
// drawing plane".
function displayViewName(view, rd) {
  const name = view === 'spectrum' ? 'λ SAMPLES' : view === 'detail' ? 'DETAIL'
    : rd?.readoutKind === 'camera' ? 'INTENSITY PROFILE'
      : rd?.readoutKind === 'pmt' ? 'PMT OUTPUT' : 'REL SIGNAL';
  const tag = scopeTag(rd, view);
  return tag ? `${name} · ${tag}` : name;
}

function cameraCoherentPathCount(reading) {
  const direct = Number(reading?.coherentPaths);
  if (Number.isInteger(direct) && direct > 0) return direct;
  const nested = Number(reading?.interference?.pathCount);
  return Number.isInteger(nested) && nested > 0 ? nested : 0;
}

function cameraPhaseReason(reading) {
  const interference = reading?.interference;
  if (!interference || interference.reason === 'disabled') return '';
  const phaseIssue = Array.isArray(interference.phaseIssues)
    ? interference.phaseIssues.find(issue => typeof issue === 'string' && issue.trim())
    : '';
  const raw = typeof interference.fallbackReason === 'string' && interference.fallbackReason.trim()
    ? interference.fallbackReason.trim()
    : String(phaseIssue || '').trim();
  if (!raw) return '';
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/[.]+$/, '') + '.';
}

// Keep the camera's semantic state in one place so the linked display and
// inspector cannot disagree. A plain deposited one-path profile is the normal
// state and intentionally has no badge. Warnings only appear when the tracer
// explicitly reports missing phase information or a partial coherent result.
export function cameraReadingState(reading) {
  const paths = cameraCoherentPathCount(reading);
  const phaseReason = cameraPhaseReason(reading);
  const applied = reading?.interference?.applied === true || reading?.profileMode === 'coherent';
  const partial = reading?.interference?.partial === true;
  if (reading?.dark === true) return {
    kind: 'cancellation', paths, warning: false, reason: '',
    label: 'Coherent cancellation', badge: 'CANCELLED', displayStatus: 'COHERENT CANCELLATION',
  };
  if (phaseReason) {
    const isPartial = applied && partial;
    return {
      kind: isPartial ? 'partial' : 'phase-unavailable', paths, warning: true, reason: phaseReason,
      label: isPartial ? 'Partial · phase unavailable' : 'Deposited · phase unavailable',
      badge: isPartial ? 'PARTIAL' : 'PHASE',
      // The linked screen pairs this with the PHASE/PARTIAL badge. Keeping the
      // footer itself short prevents it colliding with the numeric signal.
      displayStatus: 'PHASE UNAVAILABLE',
    };
  }
  if (applied && partial) return {
    kind: 'partial', paths, warning: true, reason: '',
    label: 'Partial coherent result', badge: 'PARTIAL', displayStatus: 'PARTIAL COHERENCE',
  };
  if (applied) return {
    kind: 'coherent', paths, warning: false, reason: '',
    label: `Coherent${paths ? ` · ${paths} paths` : ''}`,
    badge: `COH${paths ? ` · ${paths}` : ''}`, displayStatus: '',
  };
  return { kind: 'deposited', paths: 0, warning: false, reason: '', label: '', badge: '', displayStatus: '' };
}

// A camera profile is pixel-integrated data, not a row of isolated ray-hit
// markers. Draw one bounded, piecewise-linear trace through the pixel centres
// and fill down to the baseline. Linear interpolation is deliberate here:
// spline smoothing can overshoot between dark and bright interference pixels
// and invent extrema the sensor never measured.
// Extra optical path a phase object adds at a given height across its
// aperture, as a fraction of the configured peak. `u` is the normalized
// crossing point the tracer already computes for every surface hit.
// How far the recombined port total can swing as the reference arm is moved,
// for a beam covering `fringes` of this profile.
//
// Averaging cos^2((phi(u) + d)/2) over the beam gives 1/2 + (1/2)(C cos d -
// S sin d), where C and S are the mean cosine and sine of the written phase.
// That is one sinusoid in the reference phase d, so its full peak-to-peak
// range is just the length of the mean phasor -- no search over d needed, and
// no chance of sampling only the reference phases where a given profile
// happens to be flat.
function portSwing(profile, fringes) {
  const SAMPLES = 256;
  let meanCos = 0, meanSin = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const phase = 2 * Math.PI * fringes * phasePlateOpdFraction(profile, (i + 0.5) / SAMPLES);
    meanCos += Math.cos(phase);
    meanSin += Math.sin(phase);
  }
  return Math.hypot(meanCos, meanSin) / SAMPLES;
}

export function phasePlateOpdFraction(profile, u) {
  const position = Math.min(1, Math.max(0, Number(u)));
  const centred = 2 * position - 1;          // -1 at one edge, +1 at the other
  if (profile === 'step') return position < 0.5 ? 0 : 1;
  if (profile === 'bar') return Math.abs(centred) < 1 / 3 ? 1 : 0;
  if (profile === 'bump') return 1 - centred * centred;
  return position;                            // 'ramp'
}

export function cameraProfileSVG(rd, { x = -35, width = 70, baseline = 5, height = 15, scale = null } = {}) {
  if (!Array.isArray(rd?.profile) || !rd.profile.length) return '';
  const values = rd.profile.map(value => Number.isFinite(value) ? Math.max(0, value) : 0);
  const maximum = Math.max(...values, 1e-9);
  // Auto-fit always fills the box, so shape is readable but magnitude is
  // invisible. Absolute keeps the same shape and scales the whole curve by
  // the total reading, so half the light really does draw half as tall.
  // A reading above one full source's worth clamps rather than overflowing.
  // A genuinely zero reading must draw flat, but a reading with no signal
  // field at all has no absolute reference to scale against -- fall back to
  // auto-fit there rather than silently collapsing the curve to the axis.
  const hasTotal = Number.isFinite(rd.signal);
  const requested = (scale || rd.profileScale) === 'fit' ? 'fit' : 'absolute';
  const mode = requested === 'absolute' && hasTotal ? 'absolute' : 'fit';
  const heightScale = mode === 'fit' ? 1 : Math.min(1, Math.max(0, rd.signal));
  const safeX = Number.isFinite(x) ? x : -35;
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 70;
  const safeBaseline = Number.isFinite(baseline) ? baseline : 5;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 15;
  const binWidth = safeWidth / values.length;
  const points = values.map((value, index) => ({
    x: safeX + (index + 0.5) * binWidth,
    y: safeBaseline - safeHeight * heightScale * value / maximum,
  }));
  const curve = [
    { x: safeX, y: points[0].y },
    ...points,
    { x: safeX + safeWidth, y: points[points.length - 1].y },
  ];
  const curvePoints = curve.map(point => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' L ');
  const curvePath = `M ${curvePoints}`;
  const fillPath = `M ${safeX.toFixed(2)},${safeBaseline.toFixed(2)} L ${curvePoints} ` +
    `L ${(safeX + safeWidth).toFixed(2)},${safeBaseline.toFixed(2)} Z`;
  const color = /^#[0-9a-f]{6}$/i.test(rd.color || '') ? rd.color : '#d8e7ee';
  const profileKind = rd.profileMode === 'coherent' ? 'coherent' : 'intensity';
  return `<g data-camera-profile="${profileKind}" data-camera-profile-pixels="${values.length}" data-camera-profile-scale="${mode}">` +
    `<path data-camera-profile-fill="1" d="${fillPath}" fill="${color}" opacity="0.22"/>` +
    `<path data-camera-profile-curve="1" d="${curvePath}" fill="none" stroke="${color}" stroke-width="1.35" stroke-linejoin="round"/>` +
    `<line x1="${safeX.toFixed(2)}" y1="${safeBaseline.toFixed(2)}" x2="${(safeX + safeWidth).toFixed(2)}" y2="${safeBaseline.toFixed(2)}" stroke="#294453" stroke-width="0.8"/>` +
    `</g>`;
}

function displaySpectrumPlot(rd, { baseline = 5, height = 15 } = {}) {
  const candidates = Array.isArray(rd.spectrum) && rd.spectrum.length
    ? rd.spectrum : [{ wavelength: rd.wavelength, power: rd.signal, color: rd.color }];
  // Coherent cancellation can leave numerically tiny residuals. Those are not
  // detected wavelength samples and must not grow a minimum-height spectrum
  // stem merely because SVG needs something visible to draw.
  const samples = rd.dark ? [] : candidates.filter(sample =>
    Number.isFinite(sample?.wavelength) && Number.isFinite(sample?.power) && sample.power > 1e-12);
  const axis = `<line data-spectrum-baseline="1" x1="-35" y1="${baseline}" x2="35" y2="${baseline}" stroke="#294453" stroke-width="0.8"/>`;
  if (!samples.length) return `<g data-spectrum-points="0">${axis}</g>`;
  const lo = Number.isFinite(rd.bandMin) ? rd.bandMin : Math.min(...samples.map(sample => sample.wavelength));
  const hi = Number.isFinite(rd.bandMax) ? rd.bandMax : Math.max(...samples.map(sample => sample.wavelength));
  const span = Math.max(1, hi - lo);
  const max = Math.max(...samples.map(sample => sample.power || 0), 1e-9);
  const marks = samples.map((sample, index) => {
    const x = hi - lo < 1e-9 ? 0 : -34 + 68 * (sample.wavelength - lo) / span;
    const y = baseline - Math.max(1.2, height * Math.max(0, sample.power || 0) / max);
    return `<line data-spectrum-sample="${index}" x1="${x.toFixed(2)}" y1="${baseline}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" ` +
      `stroke="${sample.color || wavelengthToColor(sample.wavelength)}" stroke-width="${samples.length > 12 ? 1.4 : 2.2}" stroke-linecap="round"/>`;
  }).join('');
  return axis + marks;
}

// Two lines rather than sharing one row: a long sensor name (e.g.
// "PHOTODETECTOR") and the current readout mode used to compete for the
// same baseline and could overlap. Stacking them costs a little vertical
// room, which the rest of standardDisplayReading()'s layout below (all at
// y >= -9) already clears.
function displayHeader(sensorName, mode, pulse) {
  const headerName = sensorName.toUpperCase();
  const nameSize = Math.max(3.9, Math.min(6, 46 / Math.max(1, headerName.length * 0.62)));
  return `<text x="-36" y="-23.5" font-size="${nameSize.toFixed(2)}" font-weight="760" letter-spacing="0.35" fill="#9eb5c3">${esc(headerName)}</text>` +
    `<text x="-36" y="-16.5" font-size="4.5" font-weight="700" letter-spacing="0.35" fill="${pulse ? '#67e8f9' : '#648092'}">${esc(mode)}${pulse ? ' · PULSE' : ''}</text>`;
}

function displayDetail(rd) {
  const cameraState = cameraReadingState(rd);
  const cameraProfileLabel = cameraState.kind === 'cancellation' ? 'CANCELLATION'
    : cameraState.kind === 'phase-unavailable' ? 'PHASE UNAVAILABLE'
      : cameraState.kind === 'partial' ? (cameraState.reason ? 'PHASE UNAVAILABLE' : 'PARTIAL')
        : cameraState.kind === 'coherent' ? (cameraState.paths ? `${cameraState.paths} COHERENT PATHS` : 'COHERENT')
          : 'INTENSITY';
  const entries = rd.readoutKind === 'camera'
    ? [['SIGNAL', `Σw ${compactNumber(rd.signal)}`], ['CENTROID', rd.centroid == null ? '—' : `${rd.centroid.toFixed(2)} mm`],
      ['PIXELS', String(rd.profile?.length || 0)], ['PROFILE', cameraProfileLabel]]
    : rd.readoutKind === 'pmt'
      ? [['INPUT', `Σw ${compactNumber(rd.signal)}`], ['OUTPUT', `${compactNumber(rd.outputSignal)} a.u.`],
        ['STATE', rd.saturated ? 'SATURATED' : 'LINEAR'], ['λ SPAN', displaySpectrum(rd)]]
      : [['SIGNAL', `Σw ${compactNumber(rd.signal)}`], ['SPOT', rd.samples > 1 ? `${rd.spotSpan.toFixed(1)} mm` : 'POINT'],
        ['POL', shortPolarization(rd.polarization)], ['λ SPAN', displaySpectrum(rd)]];
  return entries.map(([label, value], index) => {
    const x = index % 2 ? 4 : -35;
    const y = index < 2 ? -8 : 5;
    return `<text x="${x}" y="${y}" font-size="4.2" font-weight="700" letter-spacing="0.35" fill="#5f7d8e">${label}</text>` +
      `<text x="${x}" y="${y + 6}" font-size="5.2" font-weight="680" fill="#d9e8ee">${esc(value)}</text>`;
  }).join('');
}

// A compact screen states its scope (issue #313, A5) on a small line under
// the sensor's name, by the same rule as the full-size screens.
function compactDisplayReading(sensorName, rd, view) {
  const tag = scopeTag(rd, view);
  const line = tag
    ? `<text x="-35" y="-10.5" font-size="3.6" font-weight="700" letter-spacing="0.3" fill="#648092" data-readout-scope="${esc(tag)}">${esc(tag)}</text>`
    : '';
  return compactDisplayBody(sensorName, rd, view) + line;
}

function compactDisplayBody(sensorName, rd, view) {
  const header = `<text x="-35" y="-17" font-size="6" font-weight="760" letter-spacing="0.4" fill="#8fa9b8">${esc(sensorName.toUpperCase().slice(0, 11))}</text>`;
  const cameraState = rd.readoutKind === 'camera' ? cameraReadingState(rd) : null;
  const cameraBadge = cameraState?.badge
    ? `<text x="35" y="-17" text-anchor="end" font-size="${cameraState.warning ? 3.5 : 4.1}" font-weight="760" letter-spacing="0.25" fill="${cameraState.warning ? '#fbbf24' : cameraState.kind === 'cancellation' ? '#94a3b8' : '#6ee7b7'}">${esc(cameraState.badge)}</text>`
    : '';
  if (cameraState?.kind === 'cancellation') {
    return header + cameraBadge + cameraProfileSVG(rd, { x: -35, width: 70, baseline: 6, height: 13 }) +
      `<text x="0" y="15" text-anchor="middle" font-size="4.5" font-weight="760" letter-spacing="0.2" fill="#94a3b8">COHERENT CANCELLATION</text>`;
  }
  if (view === 'spectrum') {
    const spectral = rd.bandMax - rd.bandMin > 2
      ? `${Math.round(rd.bandMin)}–${Math.round(rd.bandMax)}`
      : `${Math.round(rd.wavelength)}`;
    const stateLine = cameraState?.warning
      ? `<text x="0" y="14" text-anchor="middle" font-size="4.1" font-weight="760" letter-spacing="0.15" fill="#fbbf24">${esc(cameraState.displayStatus)}</text>`
      : `<text x="0" y="13" text-anchor="middle" font-size="5" font-weight="700" fill="#7792a2">nm · DETECTED λ</text>`;
    return header + cameraBadge + `<text x="0" y="5" text-anchor="middle" font-size="${spectral.length > 6 ? 10 : 13}" font-weight="780" fill="${rd.color}">${spectral}</text>` + stateLine;
  }
  if (view === 'detail') {
    if (cameraState?.warning) {
      return header + cameraBadge + `<text x="0" y="4" text-anchor="middle" font-size="4.2" font-weight="760" letter-spacing="0.12" fill="#fbbf24">${esc(cameraState.displayStatus)}</text>` +
        `<text x="0" y="14" text-anchor="middle" font-size="5" fill="#7892a1">Σw ${compactNumber(rd.signal)}</text>`;
    }
    return header + cameraBadge + `<text x="0" y="4" text-anchor="middle" font-size="8" font-weight="750" fill="#d9e8ee">${esc(shortPolarization(rd.polarization))}</text>` +
      `<text x="0" y="13" text-anchor="middle" font-size="5" fill="#7792a2">${esc(shortSpectrum(rd))}</text>`;
  }
  if (rd.readoutKind === 'camera' && rd.profile) {
    if (cameraState.warning) {
      return header + cameraBadge + cameraProfileSVG(rd, { x: -35, width: 70, baseline: 7, height: 14 }) +
        `<text x="0" y="15" text-anchor="middle" font-size="4.1" font-weight="760" letter-spacing="0.1" fill="#fbbf24">${esc(cameraState.displayStatus)}</text>`;
    }
    return header + cameraBadge + cameraProfileSVG(rd, { x: -35, width: 70, baseline: 12, height: 20 });
  }
  const value = rd.readoutKind === 'pmt' ? rd.outputSignal : rd.signal;
  const unit = rd.readoutKind === 'pmt' ? 'a.u.' : 'Σw';
  return header + `<circle cx="-29" cy="2" r="2.3" fill="${rd.color}"/>` +
    `<text x="30" y="7" text-anchor="end" font-size="15" font-weight="780" fill="#ecf7fa">${compactNumber(value)}</text>` +
    `<text x="34" y="13" text-anchor="end" font-size="5" font-weight="700" fill="#7792a2">${unit}</text>`;
}

function standardDisplayReading(sensorName, rd, view, density) {
  const cameraState = rd.readoutKind === 'camera' ? cameraReadingState(rd) : null;
  const cameraBadge = cameraState?.badge
    ? `<text x="35" y="-23.5" text-anchor="end" font-size="${cameraState.warning ? 3.35 : 3.7}" font-weight="760" letter-spacing="0.2" fill="${cameraState.warning ? '#fbbf24' : cameraState.kind === 'cancellation' ? '#94a3b8' : '#6ee7b7'}">${esc(cameraState.badge)}</text>`
    : '';
  const header = displayHeader(sensorName, displayViewName(view, rd), rd.pulse) + cameraBadge;
  if (view === 'detail' && cameraState?.kind === 'cancellation') {
    return header + `<text x="0" y="-1" text-anchor="middle" font-size="6" font-weight="760" letter-spacing="0.25" fill="#94a3b8">COHERENT CANCELLATION</text>` +
      `<text x="0" y="10" text-anchor="middle" font-size="5" fill="#718695">Σw ${compactNumber(rd.signal)} · ${rd.profile?.length || 0} PIXELS</text>`;
  }
  if (view === 'detail') return header + displayDetail(rd);
  if (view === 'spectrum') {
    const footer = cameraState?.displayStatus || shortSpectrum(rd);
    const footerColor = cameraState?.warning ? '#fbbf24' : cameraState?.kind === 'cancellation' ? '#94a3b8' : '#8fa7b5';
    return header + displaySpectrumPlot(rd, { baseline: density === 'expanded' ? 4 : 6, height: 16 }) +
      `<text x="-35" y="14" font-size="${cameraState?.kind === 'cancellation' ? 4 : cameraState?.displayStatus ? 4.4 : 5.2}" font-weight="${cameraState?.displayStatus ? 760 : 400}" fill="${footerColor}">${esc(footer)}</text>` +
      `<text x="35" y="14" text-anchor="end" font-size="5.2" font-weight="700" fill="#d9e8ee">Σw ${compactNumber(rd.signal)}</text>`;
  }
  if (rd.readoutKind === 'camera' && rd.profile) {
    const expanded = density === 'expanded';
    const baseline = expanded ? 1 : 5;
    const spot = cameraState.displayStatus || (rd.samples > 1 ? `BEAM Ø ${rd.spotSpan.toFixed(1)} mm` : 'POINT HIT');
    const spotColor = cameraState.warning ? '#fbbf24' : cameraState.kind === 'cancellation' ? '#94a3b8' : '#8fa7b5';
    return header + cameraProfileSVG(rd, { x: -35, width: 70, baseline, height: expanded ? 14 : 16 }) +
      (expanded
        ? `<text x="-35" y="7" font-size="4" fill="#557181">−½</text><text x="0" y="7" text-anchor="middle" font-size="4" fill="#557181">0</text><text x="35" y="7" text-anchor="end" font-size="4" fill="#557181">+½ sensor</text>`
        : '') +
      `<text x="-35" y="14" font-size="${cameraState.kind === 'cancellation' ? 4 : cameraState.displayStatus ? 4.4 : 5.2}" font-weight="${cameraState.displayStatus ? 760 : 400}" fill="${spotColor}">${esc(spot)}</text>` +
      `<text x="35" y="14" text-anchor="end" font-size="5.2" font-weight="700" fill="#d9e8ee">Σw ${compactNumber(rd.signal)}</text>`;
  }
  const value = rd.readoutKind === 'pmt' ? rd.outputSignal : rd.signal;
  const unit = rd.readoutKind === 'pmt' ? 'a.u.' : 'Σw';
  const stateText = rd.saturated ? 'SATURATED' : shortPolarization(rd.polarization);
  return header + `<circle cx="-31" cy="-2" r="2.3" fill="${rd.color}"/>` +
    `<text x="35" y="6" text-anchor="end" font-size="14" font-weight="780" fill="#ecf7fa">${compactNumber(value)}</text>` +
    `<text x="35" y="-6" text-anchor="end" font-size="4.7" font-weight="700" fill="#7892a1">${unit}</text>` +
    `<text x="-35" y="14" font-size="5.2" fill="#8fa7b5">${esc(shortSpectrum(rd))}</text>` +
    `<text x="35" y="14" text-anchor="end" font-size="5.2" font-weight="700" fill="${rd.saturated ? '#fb7185' : '#6ee7b7'}">${esc(stateText)}</text>`;
}

function displayControls(screenOn, density, hasReading) {
  const compact = density === 'compact';
  const labelSize = compact ? 4.1 : 4.5;
  return `<g class="display-control" data-display-action="power" role="button" aria-label="Toggle display power">` +
    `<title>Power</title><circle class="display-control-face" cx="-40" cy="27" r="4.4" fill="#14232c" stroke="${screenOn ? '#6ee7b7' : '#60727e'}" stroke-width="1.1"/>` +
    `<path d="M -40,23.8 L -40,27.1 M -42.2,25.2 A 3,3 0 1 0 -37.8,25.2" fill="none" stroke="${screenOn ? '#6ee7b7' : '#80909a'}" stroke-width="0.9" stroke-linecap="round"/></g>` +
    `<g class="display-control" data-display-action="input" role="button" aria-label="Cycle sensor input">` +
    `<title>Cycle sensor input</title><rect class="display-control-face" x="-30" y="22.5" width="23" height="9" rx="2" fill="#1b2b35" stroke="#536a78" stroke-width="0.9"/>` +
    `<text x="-18.5" y="28.6" text-anchor="middle" font-size="${labelSize}" font-weight="760" letter-spacing="0.35" fill="#b7c7d0">${compact ? 'IN' : 'INPUT'}</text></g>` +
    `<g class="display-control" data-display-action="view" role="button" aria-label="Cycle display view">` +
    `<title>Cycle display view</title><rect class="display-control-face" x="-3.5" y="22.5" width="23" height="9" rx="2" fill="#1b2b35" stroke="#536a78" stroke-width="0.9"/>` +
    `<text x="8" y="28.6" text-anchor="middle" font-size="${labelSize}" font-weight="760" letter-spacing="0.35" fill="#b7c7d0">${compact ? 'V' : 'VIEW'}</text></g>` +
    `<circle cx="41" cy="27" r="2.3" fill="${screenOn && hasReading ? '#34d399' : '#596b76'}"/>` +
    `<text x="33" y="29" text-anchor="end" font-size="3.6" font-weight="700" letter-spacing="0.35" fill="#708692">QUAL</text>`;
}

function displayScreenSVG(el, elements = []) {
  const scale = displayRenderScale(el.params.displayScale);
  const density = displayDensity(scale);
  const screenOn = el.params.screenOn !== false;
  const sensor = resolveDisplaySensor(el, elements);
  const view = resolvedDisplayView(el, sensor);
  const hasConfiguredLink = Boolean(el.params.sensorId);
  const rd = sensor ? detectorReading(sensor.id) : null;
  const sensorName = sensor ? displaySensorName(sensor) : '';
  let screen;

  if (!screenOn) {
    screen = `<text x="0" y="-1" text-anchor="middle" font-size="9" font-weight="760" letter-spacing="1" fill="#415661">STANDBY</text>` +
      `<text x="0" y="10" text-anchor="middle" font-size="5" fill="#31454f">${sensor ? esc(sensorName) : 'input retained'}</text>`;
  } else if (!sensor) {
    screen = `<text x="0" y="-2" text-anchor="middle" font-size="9" font-weight="760" letter-spacing="0.8" fill="${hasConfiguredLink ? '#f59e0b' : '#94a3b8'}">${hasConfiguredLink ? 'LINK LOST' : 'SELECT INPUT'}</text>` +
      `<text x="0" y="10" text-anchor="middle" font-size="5.4" fill="#607887">${hasConfiguredLink ? 'Press INPUT to relink' : 'Press INPUT to connect'}</text>`;
  } else if (!rd) {
    screen = `<text x="-35" y="-20" font-size="5.7" font-weight="760" letter-spacing="0.45" fill="#8fa9b8">${esc(sensorName.toUpperCase())}</text>` +
      `<circle cx="-29" cy="1" r="2.2" fill="#64748b"/>` +
      `<text x="-23" y="3" font-size="8.5" font-weight="760" letter-spacing="0.7" fill="#a7b8c5">NO SIGNAL</text>` +
      `<text x="-35" y="14" font-size="5.2" fill="#607887">Σw 0.00 · aim at sensor face</text>`;
  } else {
    screen = density === 'compact'
      ? compactDisplayReading(sensorName, rd, view)
      : standardDisplayReading(sensorName, rd, view, density);
  }

  return `<g transform="scale(${scale})" data-display-density="${density}"><rect x="-49" y="-36" width="98" height="72" rx="6" fill="#24313b" stroke="#111b22" stroke-width="1.7"/>` +
    `<path d="M -43,-32 H 43" stroke="#40515d" stroke-width="0.8" opacity="0.7"/>` +
    `<rect x="-43" y="-29" width="86" height="47" rx="3" fill="${screenOn ? '#061822' : '#071219'}" stroke="#45606f" stroke-width="1.2"/>` +
    `<g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${screen}</g>` +
    `<circle cx="-49" cy="19" r="3.6" fill="#13212a" stroke="#89a2b2" stroke-width="1"/>` +
    `<circle cx="-49" cy="19" r="1.3" fill="${sensor ? '#60a5fa' : '#52636f'}"/>` +
    displayControls(screenOn, density, Boolean(rd)) +
    `</g>`;
}

export function displayCableSVG(display, elements = []) {
  const sensor = resolveDisplaySensor(display, elements);
  if (!sensor) return '';
  const rawPort = registry[sensor.type]?.dataPort;
  const localPort = typeof rawPort === 'function' ? rawPort(sensor) : rawPort;
  if (!Number.isFinite(localPort?.x) || !Number.isFinite(localPort?.y)) return '';
  const from = toWorld(sensor, localPort.x, localPort.y);
  const scale = displayRenderScale(display.params.displayScale);
  const to = toWorld(display, -49 * scale, 19 * scale);
  if (![from.x, from.y, to.x, to.y].every(Number.isFinite)) return '';
  const direction = to.x >= from.x ? 1 : -1;
  const bend = Math.min(90, Math.max(24, Math.abs(to.x - from.x) * 0.42 + Math.abs(to.y - from.y) * 0.12));
  const path = `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} C ${(from.x + direction * bend).toFixed(2)} ${from.y.toFixed(2)}, ${(to.x - direction * bend).toFixed(2)} ${to.y.toFixed(2)}, ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
  return `<g data-sensor-link="${esc(sensor.id)}" pointer-events="none">` +
    `<path d="${path}" fill="none" stroke="#f8fafc" stroke-width="5.2" stroke-linecap="round" opacity="0.9" vector-effect="non-scaling-stroke"/>` +
    `<path d="${path}" fill="none" stroke="#40586a" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` +
    `<circle cx="${from.x.toFixed(2)}" cy="${from.y.toFixed(2)}" r="3.2" fill="#1f3340" stroke="#9eb3c0" stroke-width="1" vector-effect="non-scaling-stroke"/>` +
    `</g>`;
}

function boxSVG(w, h, fill, stroke, text, textFill, flip) {
  return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
    (text ? `<text x="0" y="0" ${flip ? 'transform="rotate(180)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="${Math.min(11, w / (text.length * 0.62))}" font-weight="600" fill="${textFill || '#fff'}">${esc(text)}</text>` : '');
}

// A real spherical mirror surface. Radius R = 2f, vertex at the element
// origin, centre of curvature in front for a concave mirror and behind for a
// convex one. Handed to the tracer as a true circular arc -- endpoints plus a
// point it passes through -- so both the intersection and the normal are
// analytic. Spherical aberration then comes out of the geometry rather than
// having to be modelled: a sphere simply does not bring marginal rays to the
// paraxial focus, which is the entire reason parabolic mirrors exist.
function sphericalMirrorGeometry(el, concave) {
  const f = Math.max(5, Math.abs(Number(el.params.f) || 100));
  const R = 2 * f;
  // A mirror cannot be wider than its own sphere.
  const L = Math.min(el.params.length / 2, R * 0.98);
  const sgn = concave ? -1 : 1;
  return { R, L, sgn, x: y => sgn * (R - Math.sqrt(Math.max(0, R * R - y * y))) };
}

function sphericalMirrorSurfaces(el, concave) {
  const g = sphericalMirrorGeometry(el, concave);
  return [{
    x1: g.x(-g.L), y1: -g.L, x2: g.x(g.L), y2: g.L, kind: 'cmirror',
    data: {
      f: concave ? Math.abs(el.params.f) : -Math.abs(el.params.f),
      refl: el.params.refl,
      showTransmitted: el.params.showTransmitted,
      // the vertex: the third point that fixes the circle
      arcPoint: { x: 0, y: 0 },
    },
  }];
}

// Bounds that cover the real curve. A short focal length with a wide aperture
// gives a sag of tens or hundreds of millimetres, and a box 18 mm wide would
// leave most of the drawn mirror outside hit testing, selection handles and
// the export crop.
function sphericalMirrorSize(el, concave) {
  const g = sphericalMirrorGeometry(el, concave);
  const sag = Math.abs(g.x(g.L));
  return { w: Math.max(18, sag + 12), h: 2 * g.L + 6 };
}

// A mirror cannot be wider than its own sphere, so a wide aperture on a short
// focal length is silently reduced. Saying so beats letting the panel claim a
// size the optic does not have.
const SPHERICAL_APERTURE_READOUT = {
  key: 'realizedAperture', label: 'Actual aperture', type: 'readout',
  readout: p => {
    const f = Math.max(5, Math.abs(Number(p.f) || 100));
    const R = 2 * f;
    const full = Number(p.length) || 0;
    const used = Math.min(full / 2, R * 0.98) * 2;
    return used < full - 1e-9
      ? `${used.toFixed(1)} mm — limited by the ${R.toFixed(0)} mm radius`
      : `${full.toFixed(1)} mm · radius ${R.toFixed(0)} mm`;
  },
};

// The drawn profile, matching the surface the tracer actually uses.
function sphericalMirrorPath(el, concave) {
  const g = sphericalMirrorGeometry(el, concave);
  let d = '';
  for (let i = 0; i <= 24; i++) {
    const y = -g.L + (2 * g.L * i) / 24;
    d += (i ? ' L ' : 'M ') + g.x(y).toFixed(2) + ',' + y.toFixed(2);
  }
  return d;
}

function hatch(x, y1, y2, side, n) {
  // decorative hatching behind mirror-like surfaces
  if (!Number.isFinite(n) || n < 1 || y2 <= y1) return '';
  let s = '';
  const step = (y2 - y1) / n;
  for (let i = 0; i <= n; i++) {
    const y = y1 + i * step;
    s += `<line x1="${x}" y1="${y}" x2="${x + 6 * side}" y2="${y + 6}" stroke="#888" stroke-width="1"/>`;
  }
  return s;
}

// Wavefront shapers (SLM / DMD / deformable mirror) compose their optical
// function from up to 4 overlaid layers, applied in order to the reflected ray.
export const MAX_SHAPER_LAYERS = 4;
export function newShaperLayer() {
  return { type: 'lensarray', n: 3, f: 50, lines: 600, orders: '1', angle: 5, div: 8 };
}
const layersParam = { key: 'layers', label: 'Optical function', type: 'layers', def: [] };

// object shapes for image-formation diagrams, in unit coords:
// base at (0,0), tip at (0,-1); the traced image redraws the same shape
// scaled by the magnification (negative m = inverted)
// Normalized around y = 0: a shape spanning the full "height" param extends
// ±0.5 of it either side. y = 0 is the object's position (and the axis fan's
// origin), so a 20mm-tall shape sits 10mm above and 10mm below it. Both the
// live icon (svg() below) and the redrawn image at the image plane
// (raytrace.js) read these coordinates.
export const OBJ_SHAPES = {
  arrow: {
    lines: [[[0, 0.5], [0, -0.22]]],
    polys: [[[0, -0.5], [-0.17, -0.16], [0.17, -0.16]]],
  },
  F: {
    lines: [[[-0.06, 0.5], [-0.06, -0.5]], [[-0.06, -0.5], [0.42, -0.5]], [[-0.06, -0.05], [0.3, -0.05]]],
    polys: [],
  },
  tree: {
    // fir tree: short trunk + three stacked crown tiers
    lines: [[[0, 0.5], [0, 0.22]]],
    polys: [
      [[-0.36, 0.26], [0.36, 0.26], [0, -0.08]],
      [[-0.28, 0.02], [0.28, 0.02], [0, -0.3]],
      [[-0.2, -0.2], [0.2, -0.2], [0, -0.5]],
    ],
  },
  star: {
    // an asterisk of five arms, one pointing up, so an inverted image shows
    // it pointing down (six arms would look the same either way up). The
    // top arm reaches the tip and the two lower arms the base line.
    lines: [[[0, 0.053], [0, -0.5]], [[0, 0.053], [0.526, -0.118]], [[0, 0.053], [0.325, 0.5]], [[0, 0.053], [-0.325, 0.5]], [[0, 0.053], [-0.526, -0.118]]],
    polys: [],
  },
};

// The Object's tip and base, as local y (y down) relative to its position,
// which is the middle of its shape.
export function objectEnds(p) {
  return { tipY: -p.height / 2, baseY: p.height / 2 };
}

// The drawing colour of the second fan (from the base) when an Object sends
// rays from its tip and its base. It only tells the two fans apart: the light
// keeps the Object's wavelength, so a dispersive optic treats both alike.
// Warm light gets a blue partner, green gets magenta, blue gets orange.
export function objectBaseFanColor(p) {
  const fixed = p.autoColor === false && typeof p.color === 'string' ? p.color : null;
  let hue = null;
  if (fixed) {
    const hex = fixed.replace('#', '');
    const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
    if (/^[0-9a-f]{6}$/i.test(full)) {
      const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
      if (c > 0.08) {
        const h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
        hue = (h * 60 + 360) % 360;
      }
    }
  } else {
    const wl = Number(p.wavelength);
    hue = wl >= 560 || !Number.isFinite(wl) ? 20 : wl >= 490 ? 120 : 230;
  }
  if (hue === null) return '#2563eb';
  if (hue < 75 || hue >= 300) return '#2563eb';
  if (hue < 180) return '#db2777';
  return '#ea580c';
}

// Rays leave a fan's origin this far along their own direction, so every ray
// lies on a line through the origin itself.
const OBJECT_FAN_START_MM = 1;

// A traced fan: every ray option except the principal rays, which the image
// construction draws lens by lens.
function objectTracesFan(p) {
  return p.raysMode === 'fan' && p.raysFrom !== 'principal';
}

// The fan angle is set by hand only for a fan pointing straight ahead.
function objectShowsFanAngle(p) {
  return objectTracesFan(p) && p.aim !== 'optic';
}

const OBJECT_PRINCIPAL_NOTE = 'Three construction rays from the tip: parallel then through the focus, through the centre, through the front focus then parallel. Later lenses bend them on, through any real image on the way, to the last image. A ray that would miss the glass of a lens or plate on its way is left out. Drawn, not traced: nothing else in the scene stops them. Dashed: a virtual image. Grey dashes: a thick lens’s principal planes.';

const signedText = (v, digits) => v.toFixed(digits).replace('-', '−');
const mmText = v => `${Number(Math.abs(v).toPrecision(4))} mm`;

// One line per image the Object's light forms: after each lens when there
// are several, the last one being the final image.
export function objectImageReadout(reading) {
  if (!reading) return 'No image: no lens on the Object’s axis';
  const parts = reading.stages.map((stage, i) => {
    const name = reading.stages.length > 1 ? `Image ${i + 1}` : 'Image';
    if (stage.atInfinity) return `${name} at infinity after ${stage.lens} (collimated)`;
    const where = `${mmText(stage.distance)} ${stage.distance >= 0 ? 'after' : 'before'} ${stage.lens}`;
    const size = `m = ${signedText(stage.m, Math.abs(stage.m) >= 10 ? 1 : 2)}`;
    return `${name} ${where} · ${size} · ${stage.real ? 'real' : 'virtual'}, ${stage.upright ? 'upright' : 'inverted'}`;
  });
  return parts.join('; ');
}

// Infographic card for the beam probe ("?" tool). Every branch draws with its
// top-left corner at the local origin and reports its own {w, h}, so the
// caller can place the card relative to the sampled point and keep it upright
// no matter how the probe itself is rotated — see probeCardPlacement().
// The diameter of the circle the power reading adds up over, in mm.
export const probeSampleDiameterMm = p => Math.min(150, Math.max(0.1, Number(p?.sampleDiameterMm) || 10));

// One beam's polarization: the state drawn on a disc, named underneath.
function probePolCard(rd) {
  let icon, lab, labSize = 8;
  if (rd.polMod) {
    // A modulated segment alternates between two states, so its average is
    // a meaningless (often zero-length) Stokes vector. Name both states and
    // the rate instead — that is what is physically there.
    const name = s => polarizationDescription(s).replace(/^Linear /, '').replace('°', '°');
    const mhz = rd.polMod.frequencyMHz;
    const rate = mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz`
      : mhz >= 1 ? `${mhz.toFixed(mhz < 10 ? 2 : 1)} MHz`
        : `${(mhz * 1000).toFixed(0)} kHz`;
    icon = `<g stroke="#7c3aed" stroke-width="1.6"><line x1="-8.5" y1="0" x2="8.5" y2="0"/>` +
      `<line x1="0" y1="-8.5" x2="0" y2="8.5"/></g>` +
      `<path d="M -6,-11 L 6,-11 M 3,-13.5 L 6,-11 L 3,-8.5" fill="none" stroke="#7c3aed" stroke-width="1.2"/>`;
    lab = `${name(rd.polMod.stokesLow)} ↔ ${name(rd.polMod.stokesHigh)} · ${rate}`;
    labSize = 7;
  } else if (rd.stokes && degreeOfPolarization(rd.stokes) >= 0.02 && degreeOfPolarization(rd.stokes) < 0.985) {
    // Partly polarized (unpolarized light after a prism face): neither the
    // pure state its azimuth suggests nor unpolarized. Drawn as the
    // unpolarized star with the polarized part's axis over it.
    const dop = degreeOfPolarization(rd.stokes), angle = stokesAngleDeg(rd.stokes);
    const elliptical = Math.abs(rd.stokes.s3) >= 0.015 * dop;
    icon = `<g stroke="#999" stroke-width="1.1"><line x1="-8" y1="0" x2="8" y2="0"/><line x1="0" y1="-8" x2="0" y2="8"/><line x1="-5.7" y1="-5.7" x2="5.7" y2="5.7"/><line x1="-5.7" y1="5.7" x2="5.7" y2="-5.7"/></g>` +
      `<g transform="rotate(${-angle})">${elliptical
        ? '<ellipse cx="0" cy="0" rx="8.5" ry="4" fill="none" stroke="#333" stroke-width="1.6"/>'
        : '<line x1="-8.5" y1="0" x2="8.5" y2="0" stroke="#333" stroke-width="1.6"/>'}</g>`;
    lab = `${Math.round(dop * 100)} % polarized · ${elliptical ? 'elliptical' : 'linear'} ${Math.round(angle)}°`;
    labSize = 7;
  } else if (rd.pol === 'c') {
    // The arrow turns clockwise for right circular light, the way Born and
    // Wolf define it (seen looking towards the source), and is mirrored for
    // left circular light (docs/model-details.md, polarization basis).
    const left = rd.stokes ? rd.stokes.s3 < 0 : false;
    icon = `<g${left ? ' transform="scale(-1,1)"' : ''}><path d="M 8,2 A 8.2 8.2 0 1 1 3,-7.7" fill="none" stroke="#333" stroke-width="1.6"/>` +
      `<path d="M 3,-7.7 L 7.5,-8.5 L 4.5,-3.6 Z" fill="#333"/></g>`;
    lab = rd.stokes ? (left ? 'left circular' : 'right circular') : 'circular';
  } else if (typeof rd.pol === 'number') {
    icon = `<g transform="rotate(${-rd.pol})"><line x1="-8.5" y1="0" x2="8.5" y2="0" stroke="#333" stroke-width="1.6"/>` +
      `<path d="M 10,0 L 4.5,-3 L 4.5,3 Z M -10,0 L -4.5,-3 L -4.5,3 Z" fill="#333"/></g>`;
    lab = `linear ${Math.round(rd.pol)}°`;
  } else if (rd.pol === 'e') {
    // Elliptical: partial retardance (e.g. a waveplate not at 0/45/90° to
    // the input) leaves a nonzero circular component (s3) without being
    // purely circular — distinct from, and must not collapse into, the
    // true "no polarization at all" case below.
    const angle = rd.stokes ? stokesAngleDeg(rd.stokes) : 0;
    icon = `<g transform="rotate(${-angle})"><ellipse cx="0" cy="0" rx="8.5" ry="4" fill="none" stroke="#333" stroke-width="1.6"/>` +
      `<path d="M 8.5,0 L 4,-2.6 L 4,2.6 Z" fill="#333"/></g>`;
    lab = `elliptical ${Math.round(angle)}°`;
  } else {
    icon = `<g stroke="#666" stroke-width="1.3"><line x1="-8" y1="0" x2="8" y2="0"/><line x1="0" y1="-8" x2="0" y2="8"/><line x1="-5.7" y1="-5.7" x2="5.7" y2="5.7"/><line x1="-5.7" y1="5.7" x2="5.7" y2="-5.7"/></g>`;
    lab = 'unpolarized';
  }
  // Sized to the label so a long modulation caption never spills outside
  // the box the caller uses for placement and export bounds.
  const w = Math.max(56, lab.length * labSize * 0.56 + 12);
  return {
    w,
    h: 44,
    body: `<g transform="translate(${w / 2},14)"><circle r="14" fill="#fff" stroke="#c9ced6"/>${icon}</g>` +
      `<text x="${w / 2}" y="38" text-anchor="middle" font-size="${labSize}" fill="#333">${lab}</text>`,
  };
}

// The propagated Gaussian beam where the probe stands (step G1): its 1/e²
// radius and wavefront, the waist and Rayleigh range, per source and branch,
// in the drawing plane; or why there is no beam parameter there, naming the
// element and the reason in full.
const probeBeamLength = mm => (!Number.isFinite(mm) ? '∞'
  : Math.abs(mm) < 0.9995 ? `${Number((mm * 1000).toPrecision(3))} µm`
    : Math.abs(mm) < 999.5 ? `${Number(mm.toPrecision(3))} mm` : `${Number((mm / 1000).toPrecision(3))} m`);
function wrapWords(text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}
// The direction a beam travels on the canvas (y grows downwards).
const PROBE_ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const probeArrow = d => PROBE_ARROWS[((Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) % 8) + 8) % 8];
// A decline as one sentence: the element, then why.
const probeIssueText = issue => (issue.element === 'Here' ? issue.reason : `${issue.element}: ${issue.reason}`);
// Why a beam's values are an estimate: an ideal lens met far from its axis
// is not a physical lens there and does not keep the beam quality.
export const estimateText = estimate => `Estimate: ${estimate.element} is met far from its axis, where an ideal lens is not a lossless lens (it would change the beam quality by ${estimate.deviationPercent} %)`;
// Where the drawn rays, which leave out diffraction, part from the beam
// (raytrace.js drawnRaysApart): both places, ahead or behind.
const beamPlace = mm => (Math.abs(mm) < 1e-3 ? 'here' : `${probeBeamLength(Math.abs(mm))} ${mm > 0 ? 'ahead' : 'behind'}`);
export const drawnRaysText = d => `The drawn rays leave out diffraction, which matters for this beam: its waist is ${beamPlace(d.waistAheadMm)}, while the drawn rays ${d.parallel ? 'stay parallel' : `cross ${beamPlace(d.crossAheadMm)}`}`;
// A supercontinuum's beam is read at one wavelength; its size scales with
// the wavelength from the band's centre, where its Beam width is set.
export const bandCentreText = nm => `Supercontinuum: each wavelength has its own beam, sized in proportion to the wavelength; the Beam width is the size at the band's centre (${Math.round(nm)} nm)`;
// The symbols of one beam, with = signs, one bullet each (a card of run-on
// lines reads as a paragraph). R is named as the wavefront's radius of
// curvature. `_{x}` is a subscript (probeRichText).
function probeBeamBullets(b) {
  const wave = !Number.isFinite(b.curvatureMm) ? 'Wavefront flat (at the waist)'
    : `Wavefront ${b.curvatureMm < 0 ? 'converging' : 'diverging'}, radius of curvature R = ${probeBeamLength(Math.abs(b.curvatureMm))}`;
  const ahead = Math.abs(b.waistAheadMm) < 1e-3 * b.rayleighMm ? 'here'
    : `${probeBeamLength(Math.abs(b.waistAheadMm))} ${b.waistAheadMm > 0 ? 'ahead' : 'behind'}`;
  const m2 = Number(b.m2) || 1;
  return [
    `Beam radius w = ${probeBeamLength(b.radiusUm / 1000)} (1/e²)`,
    wave,
    `Waist w₀ = ${probeBeamLength(b.waistUm / 1000)}, ${ahead}`,
    `Rayleigh range z_{R} = ${probeBeamLength(b.rayleighMm)}`,
    `Beam quality M² = ${Number(m2.toPrecision(3))}${m2 === 1 ? ' (ideal)' : ''}`,
  ];
}
// A card row's text in SVG: `_{x}` becomes a subscript, lowered and
// smaller, and the text after it returns to the line.
const RICH_SUB = /_\{([^}]*)\}/g;
const probePlainText = text => text.replace(RICH_SUB, '$1');
function probeRichText(text, size) {
  let out = '', last = 0, lowered = false;
  for (const match of text.matchAll(RICH_SUB)) {
    out += lowered ? `<tspan dy="${(-0.28 * size).toFixed(2)}">${esc(text.slice(last, match.index))}</tspan>` : esc(text.slice(last, match.index));
    out += `<tspan dy="${(0.28 * size).toFixed(2)}" font-size="${(0.72 * size).toFixed(2)}">${esc(match[1])}</tspan>`;
    last = match.index + match[0].length;
    lowered = true;
  }
  const rest = text.slice(last);
  return out + (lowered && rest ? `<tspan dy="${(-0.28 * size).toFixed(2)}">${esc(rest)}</tspan>` : esc(rest));
}
function probeBeamCard(el, elements = []) {
  const radius = probeSampleDiameterMm(el.params) / 2;
  const found = beamAtPoint(el.x, el.y, radius);
  const rows = [];
  const note = text => wrapWords(text, 52).forEach(line => rows.push({ text: line, size: 7, color: '#b45309' }));
  // Past an ideal lens met far from its axis the values are an estimate,
  // and the card says why and by how much.
  const aside = text => wrapWords(text, 52).forEach(line => rows.push({ text: line, size: 7, color: '#666' }));
  const bullets = b => {
    probeBeamBullets(b).forEach(text => rows.push({ text: `• ${text}`, size: 7.5, color: '#333' }));
    if (b.estimate) note(estimateText(b.estimate));
    if (b.drawnRays) note(drawnRaysText(b.drawnRays));
    if (b.bandCentreNm) aside(bandCentreText(b.bandCentreNm));
  };
  // Light spread over parts of its spectrum (a dispersive element, a filter)
  // is read at its strongest part, and says so.
  const parts = b => (b.spectralParts > 1 ? ` (strongest of ${b.spectralParts} spectral parts)` : '');
  if (found.length === 1) {
    const b = found[0];
    if (b.issue) {
      rows.push({ text: 'No Gaussian beam here', size: 9, color: '#333', bold: true });
      note(probeIssueText(b.issue));
    } else {
      rows.push({ text: `Gaussian beam · λ = ${Math.round(b.wavelengthNm)} nm${parts(b)}`, size: 8.5, color: '#333', bold: true });
      bullets(b);
    }
  } else if (found.length > 1) {
    // Several beams: one block each, named by its colour and direction, as
    // the probe's other views name beams.
    found.slice(0, 3).forEach((b, i) => {
      if (i) rows.push({ text: '', size: 3, color: '#333' });
      const who = `λ = ${Math.round(b.wavelengthNm)} nm ${probeArrow(b.direction)}`;
      if (b.issue) {
        rows.push({ text: `${who}: no Gaussian beam`, size: 8, color: '#333', bold: true });
        note(probeIssueText(b.issue));
        return;
      }
      rows.push({ text: `${who}${parts(b)}`, size: 8, color: '#333', bold: true });
      bullets(b);
    });
    if (found.length > 3) rows.push({ text: `+${found.length - 3} more`, size: 7, color: '#666' });
  } else {
    // Light without a Gaussian beam says which source it is and why.
    const sources = [...new Set(probeBeamsAt(el.x, el.y, radius).map(b => b.originId || b.sourceId).filter(Boolean))]
      .map(id => elements.find(item => item?.id === id)).filter(Boolean);
    if (!sources.length) rows.push({ text: 'No light here', size: 8, color: '#9aa2ad' });
    else {
      rows.push({ text: 'No Gaussian beam here', size: 9, color: '#333', bold: true });
      const reasons = [...new Set(sources.map(source => noBeamReason(source.type, source.params)).filter(Boolean))].slice(0, 2);
      // A laser with a beam whose central ray passes elsewhere: only the
      // edge of its drawn rays reaches the probe.
      if (!reasons.length) reasons.push('only the edge of a laser\'s drawn rays passes here; its Gaussian beam follows the beam\'s centre');
      for (const reason of reasons) note(reason.replace(/^./, c => c.toUpperCase()));
    }
  }
  const w = Math.max(56, ...rows.map(r => probePlainText(r.text).length * r.size * 0.56 + 14));
  let y = 4, body = '';
  for (const r of rows) {
    y += r.size + 3;
    body += `<text x="7" y="${y.toFixed(1)}" font-size="${r.size}"${r.bold ? ' font-weight="700"' : ''} fill="${r.color}">${probeRichText(r.text, r.size)}</text>`;
  }
  const h = y + 6;
  return { w, h, body: `<rect x="0" y="0" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="#fff" stroke="#c9ced6"/>${body}` };
}

// Step P3: the short line a probe card adds where the two beams a beam
// displacer split meet in the light it reads (the full text is the
// reading's caveat).
// (Built when first used: raytrace.js may still be loading when this
// module is.)
const probeCrystalLine = note => (note === CRYSTAL_POWER_NOTE ? 'Power may be off: unmodelled interference of displacer beams'
  : note === CRYSTAL_POLARIZATION_NOTE ? 'Both beams of a displacer: average state, not their overlap' : null);

// Step T2: the optical path and group delay since the source, along the ray
// nearest the probe, and what lies between this probe and the nearest probe
// upstream on the same beam that shows them too.
function probePathCard(el, rd, elements = []) {
  const path = rd?.path;
  if (!path) {
    return { w: 56, h: 24, body: `<rect x="0" y="0" width="56" height="24" rx="4" fill="#fff" stroke="#c9ced6"/>` +
      `<text x="28" y="12" text-anchor="middle" dominant-baseline="central" font-size="8" fill="#9aa2ad">no beam</text>` };
  }
  const rows = [];
  const text = (t, size, color, bold = false) => rows.push({ text: t, size, color, bold });
  const wrapped = (t, color) => wrapWords(t, 54).forEach(line => text(line, 7, color));
  const nm = Number(path.wavelengthNm.toFixed(path.wavelengthNm % 1 ? 1 : 0));
  const source = elements.find(item => item?.id === path.from);
  const name = source ? (source.label || registry[source.type]?.label || source.type) : 'the source';
  text(`Since ${name} · λ = ${nm} nm`, 8.5, '#333', true);
  text(`• Optical path Σ n·L = ${formatPathMm(path.phaseMm)}`, 7.5, '#333');
  text(`• Group delay Σ n_{g}·L / c = ${formatDelayPs(path.groupDelayPs)}`, 7.5, '#333');
  const others = elements
    .filter(item => item?.type === 'probe' && item.id !== el.id && item.params?.prop === 'path')
    .map(item => probeAt(item.x, item.y)?.path).filter(Boolean);
  const upstream = upstreamProbePath(path, others);
  const difference = probePathDifference(path, upstream);
  if (difference) {
    text('', 3, '#333');
    text('Since the probe upstream', 8, '#333', true);
    text(`• Δ optical path = ${formatPathMm(difference.phaseMm, { signed: true })}`, 7.5, '#333');
    text(`• Δ group delay = ${formatDelayPs(difference.groupDelayPs, { signed: true })}`, 7.5, '#333');
  }
  for (const note of path.notes) wrapped(note, '#b45309');
  const w = Math.max(56, ...rows.map(r => probePlainText(r.text).length * r.size * 0.56 + 14));
  let y = 4, body = '';
  for (const r of rows) {
    y += r.size + 3;
    body += `<text x="7" y="${y.toFixed(1)}" font-size="${r.size}"${r.bold ? ' font-weight="700"' : ''} fill="${r.color}">${probeRichText(r.text, r.size)}</text>`;
  }
  const h = y + 6;
  return { w, h, body: `<rect x="0" y="0" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="#fff" stroke="#c9ced6"/>` +
    `<g data-probe-path="${upstream ? 'difference' : 'absolute'}"></g>${body}` };
}

function probeCard(el, rd, elements = []) {
  const card = probeCardBody(el, rd, elements);
  const prop = el.params.prop;
  if (prop !== 'power' && prop !== 'pol') return card;
  const notes = probePowerAt(el.x, el.y, probeSampleDiameterMm(el.params) / 2)?.crystalNotes || [];
  const wanted = prop === 'power' ? [CRYSTAL_POWER_NOTE] : [CRYSTAL_POLARIZATION_NOTE];
  const lines = notes.filter(note => wanted.includes(note)).map(probeCrystalLine);
  if (!lines.length) return card;
  const w = Math.max(card.w, ...lines.map(line => line.length * 4.1 + 10));
  const rows = lines.map((line, i) => `<text data-probe-crystal-note="1" x="4" y="${(card.h + 9 + i * 9).toFixed(1)}" font-size="7" fill="#b45309">${esc(line)}</text>`).join('');
  return { w, h: card.h + 4 + lines.length * 9, body: card.body + rows };
}
function probeCardBody(el, rd, elements = []) {
  const prop = el.params.prop;
  if (prop === 'beam') return probeBeamCard(el, elements);
  if (prop === 'path') return probePathCard(el, rd, elements);
  // Two or more beams crossing the sampling circle: the spectrum, wavelength,
  // polarization and time views describe all of them. With one, every view
  // reads the nearest beam, as it always has.
  const multi = probeMultiBeams(el);
  if (multi) return probeMultiCard(el, prop, multi, elements);
  // Power is read over the sampling circle, like a meter's face, rather than
  // from the one nearest ray the other readings describe.
  const area = prop === 'power' ? probePowerAt(el.x, el.y, probeSampleDiameterMm(el.params) / 2) : null;
  if (prop === 'power' ? !area : !rd) {
    return {
      w: 56,
      h: 24,
      body: `<rect x="0" y="0" width="56" height="24" rx="4" fill="#fff" stroke="#c9ced6"/>` +
        `<text x="28" y="12" text-anchor="middle" dominant-baseline="central" font-size="8" fill="#9aa2ad">no beam</text>`,
    };
  }
  const lineRange = probeLinesRange(rd);
  const isSC = rd?.bw >= 200 && !lineRange;
  const c = rd ? wavelengthToColor(rd.wl) : null;

  if (prop === 'wl') {
    const label = lineRange ? probeWlLabel(rd) : isSC ? `SC ${Math.round(rd.wl - rd.bw / 2)}–${Math.round(rd.wl + rd.bw / 2)} nm`
      : rd.bw > 0 ? `${Math.round(rd.wl)} ± ${Math.round(rd.bw / 2)} nm` : `${Math.round(rd.wl)} nm`;
    const w = label.length * 5.4 + 24;
    return {
      w,
      h: 24,
      body: `<rect x="0" y="0" width="${w}" height="24" rx="4" fill="#fff" stroke="#c9ced6"/>` +
        `<circle cx="11" cy="12" r="4.5" fill="${isSC ? '#fff' : c}" ${isSC ? 'stroke="#888"' : ''}/>` +
        (isSC ? `<path d="M 7,12 A 4.5 4.5 0 0 1 15.5,12" fill="#e04040"/><path d="M 7,12 A 4.5 4.5 0 0 0 15.5,12" fill="#3050e0"/>` : '') +
        `<text x="20" y="12" font-size="9" dominant-baseline="central" fill="#333">${label}</text>`,
    };
  }

  if (prop === 'pol') return probePolCard(rd);

  // A plain value in a box: the reading is the whole content, with nothing
  // captioning what the probe is already set to show.
  const valueCard = label => {
    const w = Math.max(46, label.length * 6.4 + 16);
    return {
      w,
      h: 22,
      body: `<rect x="0" y="0" width="${w}" height="22" rx="4" fill="#fff" stroke="#c9ced6"/>` +
        `<text x="${w / 2}" y="11" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#333">${esc(label)}</text>`,
    };
  };

  if (prop === 'power') {
    const watts = probeAveragePowerW(area, elements);
    // Without a source carrying a configured wattage there is no absolute
    // number to give, and the relative weight is not one -- say so, in place
    // of the number rather than under it.
    // Light the tracer's weak-branch budget or depth limit could not follow
    // may be missing here. That is not always a floor -- a missing
    // destructive contribution makes the figure too high -- so the card says
    // "incomplete" rather than "≥" (Andrea, #193).
    return valueCard(watts === null ? 'no source power'
      : `${formatPowerMw(watts)}${area.weakLightIncomplete ? ' (incomplete)' : ''}`);
  }

  if (prop === 'duration') {
    const source = elements.find(item => item?.id === rd.sourceId);
    const label = probeDurationLabel(rd, source?.type);
    const caveat = probeDurationCaveat(rd);
    if (!caveat || !/\d/.test(label)) return valueCard(label);
    // An estimate says so on the card, not only in the inspector.
    const shown = `≈ ${label}`;
    const w = Math.max(46, shown.length * 6.4 + 16, caveat.length * 4.3 + 12);
    return {
      w,
      h: 32,
      body: `<rect x="0" y="0" width="${w}" height="32" rx="4" fill="#fff" stroke="#c9ced6"/>` +
        `<text x="${w / 2}" y="11" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#333">${esc(shown)}</text>` +
        `<text data-probe-caveat="1" x="${w / 2}" y="25" text-anchor="middle" dominant-baseline="central" font-size="7" fill="#b45309">${esc(caveat)}</text>`,
    };
  }

  if (prop === 'time') {
    if (rd.pulse?.interferenceUnknown) return valueCard('Temporal field unavailable');
    const W = 78, H = 46, x0 = 9, y0 = H - 12, pw = W - 16, ph = H - 22;
    const { startNs, spanNs } = probeTimeWindowNs(rd, el.params);
    const xAt = ns => x0 + pw * (spanNs > 0 ? (ns - startNs) / spanNs : 0);
    const frame = `<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="#fff" stroke="#c9ced6"/>` +
      `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#888" stroke-width="1"/>` +
      `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 2}" stroke="#888" stroke-width="1"/>`;
    const axis = ns => esc(formatTimeAxisNs(ns));
    const ticks = `<text x="${x0}" y="${y0 + 6}" font-size="4.6" fill="#666">${axis(startNs)}</text>` +
      `<text x="${x0 + pw}" y="${y0 + 6}" text-anchor="end" font-size="4.6" fill="#666">${axis(startNs + spanNs)}</text>`;
    const trace = scopeTrace(rd.pulse, { spanNs, startNs, samples: 160 });
    if (!trace) {
      // Continuous wave: the honest picture is a flat line at full height.
      return {
        w: W,
        h: H,
        body: frame +
          `<line data-probe-time="cw" x1="${x0}" y1="${(y0 - ph).toFixed(2)}" x2="${x0 + pw}" y2="${(y0 - ph).toFixed(2)}" stroke="${c}" stroke-width="1.6"/>` +
          ticks +
          `<text x="${x0 + pw}" y="${y0 - ph - 1}" text-anchor="end" font-size="6" fill="#333">CW</text>`,
      };
    }
    const peak = Math.max(1e-9, ...trace.pulses.map(p => p.amplitude || 0), ...trace.envelope.map(e => e.value || 0));
    const yAt = v => y0 - Math.max(0, Math.min(1, v / peak)) * ph;
    // The gate envelope behind the spikes makes a modulation readable even
    // where the train is too dense to resolve pulse by pulse.
    const gated = (rd.pulse.gates || []).length > 0;
    const envelopePts = trace.envelope.map(pt => `${xAt(pt.tNs).toFixed(2)},${yAt(pt.value).toFixed(2)}`);
    const envelope = trace.envelope.length > 1 && gated
      ? `<polyline points="${envelopePts.join(' ')}" fill="none" stroke="#7c3aed" stroke-width="0.7" opacity="0.75"/>`
      : '';
    // Two periods of a kilohertz chopper contain tens of thousands of
    // megahertz pulses. Drawing them individually is both a lie -- the trace
    // is capped long before that -- and an unreadable block of ink, so past
    // the point where pulses stop being separable the beam is filled in under
    // its own envelope, which is what a scope at that timebase shows.
    const dense = trace.pulses.length > pw / 2 || trace.truncated;
    const spikes = dense
      ? `<path d="M ${xAt(trace.startNs).toFixed(2)},${y0} L ${envelopePts.join(' L ')} L ${xAt(trace.startNs + spanNs).toFixed(2)},${y0} Z" fill="${c}" opacity="0.55" stroke="none"/>`
      : trace.pulses.filter(p => p.amplitude > 1e-6).map(p => {
        const x = xAt(p.tNs).toFixed(2);
        return `<line x1="${x}" y1="${y0}" x2="${x}" y2="${yAt(p.amplitude).toFixed(2)}" stroke="${c}" stroke-width="1.4" stroke-linecap="round"/>`;
      }).join('');
    const rate = trace.repRateMHz >= 1000 ? `${(trace.repRateMHz / 1000).toPrecision(3)} GHz`
      : trace.repRateMHz >= 1 ? `${Number(trace.repRateMHz.toPrecision(3))} MHz`
        : `${Number((trace.repRateMHz * 1000).toPrecision(3))} kHz`;
    return {
      w: W,
      h: H,
      body: frame + envelope +
        `<g data-probe-time="${dense ? 'dense' : trace.pulses.length}">${spikes}</g>` + ticks +
        `<text x="${x0 - 4}" y="${y0 - ph}" text-anchor="middle" font-size="5" fill="#888" transform="rotate(-90 ${x0 - 4} ${y0 - ph})">I</text>` +
        `<text x="${x0 + pw}" y="${y0 - ph - 1}" text-anchor="end" font-size="6" fill="#333">${esc(rate)}</text>`,
    };
  }

  // spectrum plot: λ (nm) vs I (a.u.), real sampled data, smoothed through a
  // Catmull-Rom spline (matching the spectrometer's own screen readout).
  // Domain is ±2σ of the beam's FWHM bandwidth plus 5 nm padding — wide
  // enough to actually show the Gaussian shape, not just its half-max width
  // — and the rendered samples are both filtered to that domain and clipped,
  // since the spec's own sampled support (±3σ) can otherwise reach past it.
  const W = 74, H = 50, x0 = 10, y0 = H - 13, pw = W - 18, ph = H - 24;
  const { lo, hi } = probeSpectrumRange(rd, el.params);
  const span = Math.max(1e-6, hi - lo);
  const xAt = wl => x0 + pw * (wl - lo) / span;
  let curve = '';
  if (rd.spec) {
    const samples = (spectrumSamples(rd.spec, 28) || []).filter(s => s.wl >= lo && s.wl <= hi);
    const peak = Math.max(...samples.map(s => s.weight), 1e-9);
    if (rd.spec.kind === 'lines') {
      curve = spectrumLinesSvg(samples, peak, { xAt, y0, ph });
    } else if (samples.length < 2) {
      const sample = samples[0];
      if (sample) {
        const x = xAt(sample.wl).toFixed(2), height = Math.max(1, (sample.weight / peak) * ph);
        curve = `<line x1="${x}" y1="${y0}" x2="${x}" y2="${(y0 - height).toFixed(2)}" stroke="${wavelengthToColor(sample.wl)}" stroke-width="2" stroke-linecap="round"/>`;
      }
    } else {
      curve = spectrumAreaSvg(el, samples, peak, { xAt, x0, y0, pw, ph });
    }
  } else {
    const x = xAt(rd.wl).toFixed(2);
    curve = `<line x1="${x}" y1="${y0}" x2="${x}" y2="${(y0 - ph).toFixed(2)}" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
  }
  const tick = (wl, anchor) => {
    const x = xAt(wl).toFixed(2);
    return `<line x1="${x}" y1="${y0}" x2="${x}" y2="${(y0 + 1.6).toFixed(2)}" stroke="#888" stroke-width="0.7"/>` +
      `<text x="${x}" y="${(y0 + 6).toFixed(2)}" text-anchor="${anchor}" font-size="4.6" fill="#666">${Math.round(wl)}</text>`;
  };
  // A lamp is named by the span its lines cover; the stems show how many.
  const vlabel = lineRange ? `${lineRange} nm` : isSC ? `${Math.round(rd.wl - rd.bw / 2)}–${Math.round(rd.wl + rd.bw / 2)} nm`
    : rd.bw > 0 ? `${Math.round(rd.wl)} ± ${Math.round(rd.bw / 2)} nm` : `${Math.round(rd.wl)} nm`;
  return {
    w: W,
    h: H,
    body: `<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="#fff" stroke="#c9ced6"/>` +
      `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#888" stroke-width="1"/>` +
      `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 2}" stroke="#888" stroke-width="1"/>` +
      curve +
      tick(lo, 'start') + tick((lo + hi) / 2, 'middle') + tick(hi, 'end') +
      `<text x="${x0 - 4}" y="${y0 - ph}" text-anchor="middle" font-size="5.5" fill="#888" transform="rotate(-90 ${x0 - 4} ${y0 - ph})">I (a.u.)</text>` +
      `<text x="${x0 + pw}" y="${y0 - ph - 1}" text-anchor="end" font-size="6.5" fill="#333">${vlabel}</text>`,
  };
}

// A line spectrum -- a discharge lamp -- as one stem per line, as tall as the
// line's weight and in its own colour. Nothing joins the stems: a curve
// through them would show light at wavelengths the lamp does not emit.
function spectrumLinesSvg(lines, peak, { xAt, y0, ph }) {
  const stems = lines.map(s => {
    const x = xAt(s.wl).toFixed(2), height = Math.max(1, (s.weight / peak) * ph);
    return `<line data-spectrum-line="${Number(s.wl.toFixed(2))}" x1="${x}" y1="${y0}" x2="${x}" y2="${(y0 - height).toFixed(2)}" stroke="${wavelengthToColor(s.wl)}" stroke-width="1.4"/>`;
  }).join('');
  return `<g data-spectrum-lines="${lines.length}">${stems}</g>`;
}

// A sampled spectrum as a filled, wavelength-coloured curve, clipped to the
// plot: shared by the one-beam and the several-beam spectrum views.
function spectrumAreaSvg(el, samples, peak, { xAt, x0, y0, pw, ph }) {
  const points = samples.map(s => ({ x: xAt(s.wl), y: y0 - Math.max(0, (s.weight / peak) * ph) }));
  const fillPoints = [{ x: points[0].x, y: y0 }, ...points, { x: points[points.length - 1].x, y: y0 }];
  const clipId = `probeSpecClip${esc(el.id)}`, gradientId = `probeSpecGrad${esc(el.id)}`;
  const stops = samples.map((s, i) => {
    const offset = samples.length > 1 ? (i / (samples.length - 1) * 100).toFixed(1) : 0;
    return `<stop offset="${offset}%" stop-color="${wavelengthToColor(s.wl)}"/>`;
  }).join('');
  return `<defs><clipPath id="${clipId}"><rect x="${x0}" y="${(y0 - ph - 2).toFixed(2)}" width="${pw}" height="${(ph + 3).toFixed(2)}"/></clipPath>` +
    `<linearGradient id="${gradientId}" x1="0%" y1="0%" x2="100%" y2="0%">${stops}</linearGradient></defs>` +
    `<g clip-path="url(#${clipId})">` +
    `<path data-spectrum-points="${samples.length}" d="${smoothPath(fillPoints)} Z" fill="url(#${gradientId})" opacity="0.3" stroke="none"/>` +
    `<path d="${smoothPath(points)}" fill="none" stroke="url(#${gradientId})" stroke-width="1.6" stroke-linecap="round"/>` +
    `</g>`;
}

// The views that read every beam crossing the sampling circle when there is
// more than one (the power view always reads the circle).
const PROBE_AREA_VIEWS = new Set(['spectrum', 'wl', 'pol', 'time', 'duration']);
const PROBE_MAX_BEAMS_SHOWN = 4;
// A line spectrum's span, first line to last: "365–1014", or the one
// wavelength when a single line is left (or all round to the same nanometre).
// A lamp's `wl` is its brightest visible line and its `bw` the span of its
// lines, so "wl ± bw/2" would name a range centred where the lamp is not.
// Null for anything that is not a line spectrum.
function probeLinesRange(rd) {
  const lines = rd?.spec?.kind === 'lines' ? rd.spec.lines : null;
  if (!lines?.length) return null;
  const first = Math.round(Math.min(...lines.map(l => l.nm))), last = Math.round(Math.max(...lines.map(l => l.nm)));
  return first === last ? `${first}` : `${first}–${last}`;
}
const probeWlLabel = rd => (probeLinesRange(rd)
  ? `${rd.spec.lines.length > 1 ? `${rd.spec.lines.length} lines · ` : ''}${probeLinesRange(rd)} nm`
  : rd.bw >= 200 ? `SC ${Math.round(rd.wl - rd.bw / 2)}–${Math.round(rd.wl + rd.bw / 2)} nm`
  : rd.bw > 0 ? `${Math.round(rd.wl)} ± ${Math.round(rd.bw / 2)} nm` : `${Math.round(rd.wl)} nm`);

// Several beams crossing the sampling circle, in the spectrum, wavelength,
// polarization, duration or time view.
// What a view lists from several beams: the wavelength and polarization
// views show what differs -- beams of one colour (and, for polarization, one
// state) that differ only in timing appear once -- the spectrum view names
// each colour once, the duration view each colour and duration once, and the
// time view keeps every beam.
// The short warning a duration reading carries when it is only an estimate:
// an OPA's output below 30 dB of gain, where the seed is a sizeable part of
// the beam and the duration is the gain's (the full text is the ray's caveat).
function probeDurationCaveat(reading) {
  const note = reading?.approximation;
  if (!note) return null;
  return /^OPA output below/.test(note) ? 'estimate: seed + gain below 30 dB' : null;
}
const probeBeamDurationLabel = beam => {
  const label = probeDurationLabel({ pulse: beam.pulse });
  return probeDurationCaveat(beam) && /\d/.test(label) ? `≈ ${label} (estimate)` : label;
};
function probeListedBeams(prop, beams) {
  const distinct = keyOf => beams.filter((beam, i) => beams.findIndex(other => keyOf(other) === keyOf(beam)) === i);
  // The spectrum sums whole spectra, so it merges only beams whose spectra
  // are the same shape -- two 800 nm lasers of 1 and 100 nm width are two
  // (Andrea, #192); the rounded centres are only its caption.
  return prop === 'wl' ? distinct(probeWlLabel)
    : prop === 'pol' ? distinct(beam => `${probeWlLabel(beam)}|${JSON.stringify([beam.pol, beam.stokes, beam.polMod])}`)
      : prop === 'duration' ? distinct(beam => `${probeWlLabel(beam)}|${probeBeamDurationLabel(beam)}`)
      : prop === 'spectrum' ? distinct(beam => JSON.stringify([Number(beam.wl.toFixed(3)), Number((beam.bw || 0).toFixed(3)), beam.spec]))
        : beams;
}

// The beams a probe describes together, or null when its view reads the one
// nearest beam as it always has: fewer than two beams in the circle, or
// several that this view would show as one.
function probeMultiBeams(el) {
  const prop = el.params.prop;
  if (!PROBE_AREA_VIEWS.has(prop)) return null;
  const beams = probeBeamsAt(el.x, el.y, probeSampleDiameterMm(el.params) / 2);
  return beams.length >= 2 && probeListedBeams(prop, beams).length >= 2 ? beams : null;
}

function probeMultiCard(el, prop, beams, elements) {
  const listed = probeListedBeams(prop, beams);
  const shown = listed.slice(0, PROBE_MAX_BEAMS_SHOWN);
  const more = listed.length - shown.length;
  const frame = (w, h) => `<rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="#fff" stroke="#c9ced6"/>`;
  const dot = (cx, cy, rd) => (rd.bw >= 200 && !probeLinesRange(rd)
    ? `<circle cx="${cx}" cy="${cy}" r="4" fill="#fff" stroke="#888"/><path d="M ${cx - 4},${cy} A 4 4 0 0 1 ${cx + 4},${cy}" fill="#e04040"/><path d="M ${cx - 4},${cy} A 4 4 0 0 0 ${cx + 4},${cy}" fill="#3050e0"/>`
    : `<circle cx="${cx}" cy="${cy}" r="4" fill="${wavelengthToColor(rd.wl)}"/>`);

  if (prop === 'duration') {
    // One row per colour and duration, with the power of every beam that
    // reads the same, the strongest first. Beams are grouped and ranked
    // before the list is cut, so none is dropped for coming first.
    const { weights, absolute } = probeBeamWeights(beams, elements);
    const groups = new Map();
    beams.forEach((beam, i) => {
      const key = `${probeWlLabel(beam)}|${probeBeamDurationLabel(beam)}`;
      const group = groups.get(key) || { beam, w: 0 };
      group.w += weights[i];
      groups.set(key, group);
    });
    const order = [...groups.values()].sort((a, b) => b.w - a.w);
    const top = order.slice(0, PROBE_MAX_BEAMS_SHOWN);
    const rows = top.map(({ beam, w }) => `${probeWlLabel(beam)} · ${probeBeamDurationLabel(beam)}${absolute ? ` · ${formatPowerMw(w)}` : ''}`);
    if (order.length > top.length) rows.push(`+${order.length - top.length} more`);
    const w = Math.max(...rows.map(r => r.length * 5.8 + 26));
    const h = 8 + rows.length * 13;
    return {
      w, h,
      body: frame(w, h) + rows.map((label, i) => {
        const y = 10.5 + i * 13;
        return (top[i] ? dot(11, y, top[i].beam) : '') +
          `<text x="20" y="${y}" font-size="9" dominant-baseline="central" fill="#333">${esc(label)}</text>`;
      }).join('') + `<g data-probe-beams="${beams.length}"></g>`,
    };
  }

  if (prop === 'wl') {
    // One row per beam, as the single-beam label shows it.
    const rows = shown.map(probeWlLabel);
    if (more > 0) rows.push(`+${more} more`);
    const w = Math.max(...rows.map(r => r.length * 5.8 + 26));
    const h = 8 + rows.length * 13;
    return {
      w, h,
      body: frame(w, h) + rows.map((label, i) => {
        const y = 10.5 + i * 13;
        return (shown[i] ? dot(11, y, shown[i]) : '') +
          `<text x="20" y="${y}" font-size="9" dominant-baseline="central" fill="#333">${esc(label)}</text>`;
      }).join('') + `<g data-probe-beams="${beams.length}"></g>`,
    };
  }

  if (prop === 'pol') {
    // One polarization card per beam, side by side, each named by its colour.
    const cards = shown.map(beam => ({ beam, card: probePolCard(beam) }));
    const gap = 4;
    let x = 0, body = '';
    for (const { beam, card } of cards) {
      // A lamp is named by the span of its lines, as the spectrum card names
      // it; that caption is longer than a wavelength, so it is centred and
      // its card given the room it needs.
      const span = probeLinesRange(beam);
      const name = `${span ?? Math.round(beam.wl)} nm`;
      const half = span ? (10 + name.length * 3.7) / 2 : 14;
      const slot = Math.max(card.w, half * 2);
      const inset = (slot - card.w) / 2;
      body += `<g transform="translate(${x},0)">` +
        (inset > 0 ? `<g transform="translate(${inset.toFixed(2)},0)">${card.body}</g>` : card.body) +
        `${dot(slot / 2 - half, card.h + 5, beam)}` +
        `<text data-probe-pol-name="1" x="${slot / 2 - half + 6}" y="${card.h + 5}" font-size="7" dominant-baseline="central" fill="#333">${esc(name)}</text></g>`;
      x += slot + gap;
    }
    if (more > 0) body += `<text x="${x}" y="14" font-size="7" fill="#666">+${more}</text>`;
    const w = x - gap + (more > 0 ? 14 : 0);
    const h = Math.max(...cards.map(c => c.card.h)) + 11;
    return { w, h, body: body + `<g data-probe-beams="${beams.length}"></g>` };
  }

  if (prop === 'time') {
    // Every train on one axis, each drawn where its pulses arrive, with the
    // verdict -- synced, or which beam comes first and by how much -- above.
    const summary = probeTimingSummary(beams);
    const verdict = probeTimingLabel(summary) || 'no pulsed beams to compare';
    // The beams compared, each by its colour; a lamp by the span of its lines.
    const names = shown.map(b => `${probeLinesRange(b) ?? Math.round(b.wl)} nm`).join(' · ') + (more > 0 ? ` +${more}` : '');
    // Wide enough for the verdict, which is the point of this view, and for
    // the list of beams under it.
    const W = Math.max(90, Math.ceil(verdict.length * 3.5 + 12), Math.ceil(names.length * 2.8 + 12)), H = 56, x0 = 9, y0 = H - 12, pw = W - 16, ph = H - 30;
    const window = syncedTimeWindowNs(beams.map(beam => ({ reading: beam, params: el.params })));
    const { startNs, spanNs } = window;
    const xAt = ns => x0 + pw * (spanNs > 0 ? (ns - startNs) / spanNs : 0);
    const delayOf = beam => summary?.beams.find(entry => entry.beam === beam)?.delayNs ?? 0;
    // Each train is drawn where it arrives, relative to the first: its
    // record already carries its emission phase, so the plot shifts it by
    // its flight time alone (Andrea, #192: adding the arrival counted the
    // phase twice).
    const lead = summary?.beams[0]?.beam || null;
    const shiftOf = beam => (lead && Number.isFinite(beam.propagationNs) ? beam.propagationNs - lead.arrivalNs : 0);
    let traces = '';
    for (const beam of shown) {
      if (beam.pulse?.interferenceUnknown) continue;
      const colour = wavelengthToColor(beam.wl);
      const trace = scopeTrace(beam.pulse, { spanNs, startNs, samples: 160, delayNs: shiftOf(beam) });
      if (!trace) {
        traces += `<line data-probe-time="cw" x1="${x0}" y1="${(y0 - ph).toFixed(2)}" x2="${x0 + pw}" y2="${(y0 - ph).toFixed(2)}" stroke="${colour}" stroke-width="1.2" opacity="0.8"/>`;
        continue;
      }
      const peak = Math.max(1e-9, ...trace.pulses.map(p => p.amplitude || 0), ...trace.envelope.map(e => e.value || 0));
      const yAt = v => (y0 - Math.max(0, Math.min(1, v / peak)) * ph).toFixed(2);
      // Too many pulses to separate at this timebase: the train is filled in
      // under its own envelope, as the single-beam view draws it (Andrea,
      // #192: a kHz chopper's 2 ms window showed only its first 1.5 us).
      const dense = trace.pulses.length > pw / 2 || trace.truncated;
      const body = dense
        ? `<path d="M ${xAt(trace.startNs).toFixed(2)},${y0} L ${trace.envelope.map(pt => `${xAt(pt.tNs).toFixed(2)},${yAt(pt.value)}`).join(' L ')} L ${xAt(trace.startNs + spanNs).toFixed(2)},${y0} Z" fill="${colour}" opacity="0.35" stroke="none"/>`
        : trace.pulses.filter(p => p.amplitude > 1e-6).map(p => {
          const x = xAt(p.tNs).toFixed(2);
          return `<line x1="${x}" y1="${y0}" x2="${x}" y2="${yAt(p.amplitude)}" stroke="${colour}" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>`;
        }).join('');
      traces += `<g data-probe-time="${dense ? 'dense' : trace.pulses.length}" data-probe-time-delay-ns="${delayOf(beam).toFixed(9)}" data-probe-first-pulse-ns="${(trace.pulses[0]?.tNs ?? NaN).toFixed(6)}">${body}</g>`;
    }
    const axis = ns => esc(formatTimeAxisNs(ns));
    return {
      w: W, h: H,
      body: frame(W, H) +
        `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#888" stroke-width="1"/>` +
        `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 2}" stroke="#888" stroke-width="1"/>` +
        traces +
        `<text x="${x0}" y="${y0 + 6}" font-size="4.6" fill="#666">${axis(startNs)}</text>` +
        `<text x="${x0 + pw}" y="${y0 + 6}" text-anchor="end" font-size="4.6" fill="#666">${axis(startNs + spanNs)}</text>` +
        `<text data-probe-timing="${summary?.state || 'none'}" x="${W / 2}" y="8" text-anchor="middle" font-size="5.8" font-weight="700" fill="#333">${esc(verdict)}</text>` +
        `<text x="${W / 2}" y="15" text-anchor="middle" font-size="4.8" fill="#666" data-probe-time-names="${shown.length}">${esc(names)}</text>`,
    };
  }

  // Spectrum: the beams' summed spectral density, weighted by their watts.
  // Each colour is named once; a lamp by the span of its lines, since its
  // nominal wavelength is only the brightest of them.
  const { weights, absolute } = probeBeamWeights(beams, elements);
  const colours = shown.map(b => probeLinesRange(b) ?? `${Math.round(b.wl)}`).filter((name, i, all) => all.indexOf(name) === i);
  // Without every source's watts the beams can only be compared by their
  // share of their own source: said on the card, not only in its markup.
  const names = colours.join(' · ') + (more > 0 ? ` +${more}` : '') + ' nm' + (absolute ? '' : ' · relative');
  // The caption sits above the plot and ends at its right edge, so the plot
  // -- and the card with it -- is at least as wide as the caption.
  const W = Math.max(74, Math.ceil(names.length * 3.5) + 18), H = 50, x0 = 10, y0 = H - 13, pw = W - 18, ph = H - 24;
  const { lo, hi } = probeSpectrumRangeAll(beams, el.params);
  const span = Math.max(1e-6, hi - lo);
  const xAt = wl => x0 + pw * (wl - lo) / span;
  const samples = combinedSpectrumSamples(beams, weights, lo, hi, 160);
  const peak = Math.max(...samples.map(p => p.weight), 1e-30);
  const curve = spectrumAreaSvg(el, samples, peak, { xAt, x0, y0, pw, ph });
  const tick = (wl, anchor) => {
    const x = xAt(wl).toFixed(2);
    return `<line x1="${x}" y1="${y0}" x2="${x}" y2="${(y0 + 1.6).toFixed(2)}" stroke="#888" stroke-width="0.7"/>` +
      `<text x="${x}" y="${(y0 + 6).toFixed(2)}" text-anchor="${anchor}" font-size="4.6" fill="#666">${Math.round(wl)}</text>`;
  };
  return {
    w: W, h: H,
    body: frame(W, H) +
      `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#888" stroke-width="1"/>` +
      `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 2}" stroke="#888" stroke-width="1"/>` +
      curve + tick(lo, 'start') + tick((lo + hi) / 2, 'middle') + tick(hi, 'end') +
      `<text x="${x0 - 4}" y="${y0 - ph}" text-anchor="middle" font-size="5.5" fill="#888" transform="rotate(-90 ${x0 - 4} ${y0 - ph})">I (a.u.)</text>` +
      `<text data-probe-beams="${beams.length}" data-probe-weights="${absolute ? 'watts' : 'relative'}" x="${x0 + pw}" y="${y0 - ph - 1}" text-anchor="end" font-size="6" fill="#333">${esc(names)}</text>`,
  };
}

// Where the probe's readout card sits and how it is oriented. The leader line
// points straight up from the sampled point at 0° and swings around that
// point as the probe is rotated, but the card itself is counter-rotated so
// its text and plots always read horizontally — an upside-down spectrum is
// useless. The card is anchored by whichever edge faces the sampled point, so
// it always extends away from the beam rather than covering it.
const PROBE_LEADER = 22;

function probeCardPlacement(el, card, scale) {
  const rot = el.rot || 0;
  const a = rot * Math.PI / 180;
  const dirX = Math.sin(a), dirY = -Math.cos(a); // local "up" in world space
  const x = dirX * PROBE_LEADER + (-card.w / 2 + dirX * card.w / 2) * scale;
  const y = dirY * PROBE_LEADER + (-card.h / 2 + dirY * card.h / 2) * scale;
  return { rot, x, y, w: card.w * scale, h: card.h * scale };
}

// samples can generate signal (fluorescence / SHG / THG / CARS) and
// independently transmit or block the excitation beam
// A specimen can emit several signals at once — up to five stacked channels,
// the same overlay pattern the wavefront shapers use for their optical
// function (see layersParam / newShaperLayer above). An empty list is an
// optically inert specimen that only attenuates the excitation.
export const MAX_SAMPLE_CHANNELS = 5;

// Each specimen type offers its own signal menu. Resin can optionally
// fluoresce during writing; that signal does not model or prove curing.
export const SPECIMEN_TYPES = [
  ['absorbing', 'Absorbing specimen'],
  ['resin', 'Photocurable resin'],
  ['linear', 'Linear specimen'],
  ['nonlinear', 'Nonlinear specimen'],
];

export const LINEAR_SIGNAL_KINDS = [
  ['fluor', 'Fluorescence — isotropic'],
  ['raman', 'Spontaneous Raman — isotropic'],
  ['phase', 'Phase contrast — retardance'],
];
export const NONLINEAR_SIGNAL_KINDS = [
  ['tpef', 'Two-photon fluorescence (2PEF)'],
  ['thpef', 'Three-photon fluorescence (3PEF)'],
  ['shg', 'χ⁽²⁾ — second harmonic, and sum frequency of two beams'],
  ['thg', 'Third harmonic (THG)'],
  ['cars', 'CARS — anti-Stokes'],
  ['srs', 'Stimulated Raman (SRS)'],
];

export function signalKindsFor(specimenType) {
  if (specimenType === 'linear') return LINEAR_SIGNAL_KINDS;
  if (specimenType === 'nonlinear') return NONLINEAR_SIGNAL_KINDS;
  if (specimenType === 'resin') return NONLINEAR_SIGNAL_KINDS.filter(([kind]) => kind === 'tpef');
  return [];
}

const LINEAR_KIND_SET = new Set(LINEAR_SIGNAL_KINDS.map(([k]) => k));
const RESIN_KIND_SET = new Set(['tpef']);
const NONLINEAR_KIND_SET = new Set(NONLINEAR_SIGNAL_KINDS.map(([k]) => k));
export const ALL_SIGNAL_KINDS = [...LINEAR_SIGNAL_KINDS, ...NONLINEAR_SIGNAL_KINDS];

// Kept for the legacy single-`mode` reader and any external caller.
export const SIGNAL_KINDS = ALL_SIGNAL_KINDS;

// Four- and three-wave mixing need two DIFFERENT excitation colours present
// at the same spot; the others are driven by a single beam. SRS likewise
// needs two beams — one to carry the modulation and one to receive it.
export const MIXING_KINDS = new Set(['sfg', 'cars']);
// Signals that cannot happen with one beam alone. Second harmonic is not one
// of them: it doubles a single beam, and mixes a pair when there is one.
export const TWO_BEAM_KINDS = new Set(['sfg', 'cars', 'srs']);

// How many photons each beam of a pair gives a two-beam signal, for timing it
// (see mixOverlap): CARS takes pump and probe from the shorter-wavelength beam,
// so that beam's envelope counts twice; sum frequency and Raman transfer take
// one photon from each.
export function twoBeamOrders(kind, wlA, wlB) {
  if (kind !== 'cars') return { orderA: 1, orderB: 1 };
  return wlA < wlB ? { orderA: 2, orderB: 1 } : { orderA: 1, orderB: 2 };
}
// Incoherent emission radiates in every direction, so it has no forward/epi
// distinction to offer. The parametric signals are generated along the
// excitation direction and are forward-dominant, with a weaker backward
// (epi) lobe that real epi-detected CARS/SHG setups rely on.
export { ISOTROPIC_KINDS };
export const EPI_CAPABLE_KINDS = new Set(['shg', 'thg', 'sfg', 'cars']);
// These modify the excitation beam in place rather than emitting a new one.
export const MODIFIER_KINDS = new Set(['phase', 'srs']);

// How far above the driving photon energy an emission sits by default: real
// Stokes shifts are tens of nm, and the same offset reads sensibly for
// one-, two- and three-photon excitation.
export const EMISSION_OFFSET_NM = 20;

// The photon order each emission is pumped by — 1 for ordinary
// fluorescence, 2 for 2PEF, 3 for 3PEF. The emitted photon must be less
// energetic than the combined excitation photons, i.e. its wavelength must
// exceed excitation/order.
export const EMISSION_ORDER = { fluor: 1, tpef: 2, thpef: 3 };

// Spontaneous Raman lines, as Stokes shifts in cm^-1. Real reference values
// for a handful of specimens people actually image, so a spectrometer
// downstream reconstructs a recognizable fingerprint rather than noise.
export const RAMAN_MATERIALS = [
  ['lipid', 'Lipids (CH₂)', [1440, 1650, 2845, 2880]],
  ['protein', 'Protein (amide I)', [1004, 1450, 1660, 2930]],
  ['dmso', 'DMSO', [670, 1042, 2913, 2994]],
  ['pmma', 'PMMA (acrylic)', [812, 1452, 1730, 2952]],
  ['polystyrene', 'Polystyrene', [1001, 1602, 3054]],
  ['water', 'Water (O–H)', [1640, 3250, 3400]],
];
const RAMAN_BY_ID = new Map(RAMAN_MATERIALS.map(([id, label, shifts]) => [id, { label, shifts }]));
export const ramanShifts = material => RAMAN_BY_ID.get(material)?.shifts || RAMAN_BY_ID.get('lipid').shifts;

// A Stokes-shifted wavelength: 1/lambda_s = 1/lambda_p - shift, with the
// shift converted from cm^-1 to nm^-1 (1 cm^-1 = 1e-7 nm^-1).
export function ramanStokesWl(pumpWl, shiftCm) {
  if (!(pumpWl > 0)) return null;
  const inv = 1 / pumpWl - shiftCm * 1e-7;
  return inv > 1e-9 ? 1 / inv : null;
}

// Real fluorophores, as the two numbers that matter for a sketch: where
// they absorb and where they emit, each as a peak plus a full width at half
// maximum. Excitation away from the absorption peak still works, just more
// weakly — which is the point of picking a dye at all. "Custom" keeps the
// generic behavior: absorbs whatever arrives and emits one Stokes offset
// above it.
export const FLUOROPHORES = [
  ['custom', 'Custom (any excitation)', null],
  ['dapi', 'DAPI', { absPeak: 358, absFwhm: 70, emPeak: 461, emFwhm: 70 }],
  ['hoechst', 'Hoechst 33342', { absPeak: 350, absFwhm: 70, emPeak: 461, emFwhm: 75 }],
  ['gfp', 'GFP (EGFP)', { absPeak: 488, absFwhm: 40, emPeak: 507, emFwhm: 45 }],
  ['rhodamine', 'Rhodamine (TRITC)', { absPeak: 555, absFwhm: 45, emPeak: 580, emFwhm: 45 }],
];
const FLUOROPHORE_BY_ID = new Map(FLUOROPHORES.map(([id, label, spec]) => [id, spec]));
export const fluorophoreSpec = id => FLUOROPHORE_BY_ID.get(id) || null;

// How well a dye absorbs at one wavelength, relative to its own peak. A
// multiphoton process is driven by the combined energy of its photons, so
// n-photon excitation at lambda behaves like one-photon excitation at
// lambda/n — an 800 nm beam reaches DAPI's 358 nm band two photons at a time.
export function fluorophoreAbsorption(id, excitationWl, order = 1) {
  const spec = fluorophoreSpec(id);
  if (!spec || !(excitationWl > 0)) return 1;
  const effective = excitationWl / Math.max(1, order);
  const halfWidth = Math.max(1, spec.absFwhm) / 2;
  return Math.exp(-Math.LN2 * ((effective - spec.absPeak) / halfWidth) ** 2);
}

export function newSampleChannel(kind = 'fluor') {
  return {
    kind, ...(ISOTROPIC_KINDS.has(kind) ? { nrays: emissionRayCount({ kind }) } : {}),
    wl: 520, eff: 0.1, epi: false, epiRatio: 0.15, autoWl: true,
    autoColor: true, color: '#22c55e',
    material: 'lipid',        // spontaneous Raman fingerprint
    fluorophore: 'custom',    // emission band for the fluorescence kinds
    retardance: 90, axis: 45, // phase contrast
    transferEff: 0.1,         // SRS modulation transfer
    requireOverlap: true,     // two-beam signals need the pulses to coincide
  };
}

// Photon-energy conservation, in nm. Returns null when a combination is not
// physical (e.g. an anti-Stokes photon needing more energy than the two pump
// photons carry).
export function sumFrequencyWl(a, b) {
  const inv = 1 / a + 1 / b;
  return inv > 1e-9 ? 1 / inv : null;
}
export function carsAntiStokesWl(pumpWl, stokesWl) {
  const inv = 2 / pumpWl - 1 / stokesWl;
  return inv > 1e-9 ? 1 / inv : null;
}

// Legacy scenes stored one `mode` plus its own wavelength/efficiency fields.
// They keep loading unchanged by being read as a single-channel list.
export function legacySampleChannels(p) {
  if (!p || !p.mode || p.mode === 'none') return [];
  const eff = Number.isFinite(p.signalEff) ? p.signalEff : 0.1;
  if (p.mode === 'fluor') return [{ ...newSampleChannel('fluor'), wl: p.fluorWl ?? 520, eff }];
  if (p.mode === 'cars') return [{ ...newSampleChannel('cars'), wl: p.carsWl ?? 660, eff, autoWl: false }];
  if (p.mode === 'shg' || p.mode === 'thg') return [{ ...newSampleChannel(p.mode), eff }];
  return [];
}

// Which of the four specimen kinds this element is. Sketches saved before
// the type existed are read from whatever they do carry: an explicit resin
// material, the signal channels they already stack, or the old per-material
// `sampleKind` — so nothing silently changes behavior on load.
export function specimenTypeOf(p) {
  if (p?.specimenType) return p.specimenType;
  const legacy = p?.sampleKind;
  if (legacy === 'resin') return 'resin';
  const stacked = Array.isArray(p?.channels) && p.channels.length ? p.channels : legacySampleChannels(p);
  if (stacked.length) return stacked.some(c => NONLINEAR_KIND_SET.has(c.kind)) ? 'nonlinear' : 'linear';
  if (legacy === 'fluorescent') return 'linear';
  if (legacy === 'nonlinear') return 'nonlinear';
  return 'absorbing';
}

export function sampleChannels(p) {
  return honoredChannels(p).map(({ channel }) => channel);
}

// Where each honored channel sits in params.channels, so an editor row writes
// to the channel it shows and never to a dormant one stored before it. A
// legacy single-mode specimen has no stored list yet; the first edit writes
// exactly the honored rows (see the inspector), so their own order is theirs.
export function sampleChannelIndices(p) {
  return honoredChannels(p).map(({ index }, row) => index ?? row);
}

function honoredChannels(p) {
  const type = specimenTypeOf(p);
  // Resin emission is explicitly enabled, so saved resins with dormant
  // channels keep opening without gaining a signal. Other types still only
  // honor the channels their own menus offer.
  const allowed = type === 'linear' ? LINEAR_KIND_SET : type === 'nonlinear' ? NONLINEAR_KIND_SET
    : type === 'resin' && p.resinFluorescence === true ? RESIN_KIND_SET : null;
  if (!allowed) return [];
  const stored = Array.isArray(p?.channels) && p.channels.length;
  const raw = stored ? p.channels : legacySampleChannels(p);
  return raw.map((channel, i) => ({ channel, index: stored ? i : null }))
    .filter(({ channel }) => allowed.has(channel.kind)).slice(0, MAX_SAMPLE_CHANNELS);
}

// Two-beam signals only happen while both pulses are at the spot together.
// When they are not, say by how much and in which direction to fix it, so a
// silent signal is diagnosable instead of mysterious. Judged pair by pair, as
// the tracer pairs the beams and with its own timing model, so the inspector
// never contradicts what is drawn: a pair that cannot mix is named without
// declaring silent a specimen another pair is lighting.
// The beams have to be in one place whatever is asked of the timing.
function overlapWarning(channel, records) {
  const what = channel.kind === 'srs' ? 'Stimulated Raman' : channel.kind === 'sfg' ? 'Sum frequency' : 'CARS';
  // The pair that the specimen worked with, as its panels give it. Beside it, only pairs that
  // cannot be timed at all have something to say. Without a trace, all that could work.
  // What the specimen found of its own pair is read from there and not worked out again.
  const how = { kind: channel.kind, timed: channel.requireOverlap !== false }, worked = pairWorkedWith(channel, records);
  if (worked?.reading.state === 'blocked') return `${what} is not drawn: a modulator never lets the pulses of both beams through together.`;
  const could = twoBeamPairs(channel.kind, records, how.timed, channel.eff);
  const untimed = ([a, b]) => meetInTime(a, b, twoBeamOrders(channel.kind, a.wl, b.wl), { headOn: channel.kind === 'srs' }).unsupported;
  const pairs = (worked ? could.filter(pair => how.timed && untimed(pair) && !pair.every(beam => worked.beams.includes(beam))) : could)
    .map(([a, b]) => ({ a, b, space: spaceBetween(a, b, { ...twoBeamOrders(channel.kind, a.wl, b.wl), headOn: channel.kind === 'srs' }) }));
  if (worked) {
    const { beams: [a, b], reading: { state, apartMm, overlap, skewNs, unknownLength } } = worked;
    pairs.unshift({ a, b, space: { state: state === 'apart' || state === 'opposite' ? state : null, apartMm }, time: { factor: overlap, skewNs, comparable: skewNs != null, unsupported: state === 'unsupported', unknownLength } });
  }
  const met = pairs.filter(({ space }) => !space.state);
  if (pairs.length && !met.length) {
    const nearest = pairs.reduce((x, y) => ((y.space.apartMm ?? Infinity) < (x.space.apartMm ?? Infinity) ? y : x)).space;
    return nearest.state === 'opposite'
      ? `${what} is not drawn: the two beams run against each other, which this model leaves out, as phase matching hardly ever allows it.`
      : `${what} is not drawn: the two beams do not meet, they pass ${lengthText(nearest.apartMm || 0)} apart. Bring them onto one spot, with a dichroic or a lens.`;
  }
  if (channel.requireOverlap === false) return null;
  const timed = met
    .map(({ a, b, time }) => ({ a, b, time, ...(time || meetInTime(a, b, twoBeamOrders(channel.kind, a.wl, b.wl), { headOn: channel.kind === 'srs' })) }));
  const rates = ({ a, b }) => `${nm4(a.wl)} nm at ${sig3(a.pulse.repRateMHz)} MHz and ${nm4(b.wl)} nm at ${sig3(b.pulse.repRateMHz)} MHz`;
  const timedPairs = timed.filter(t => !t.unsupported);
  const unsupported = timed.find(t => t.unsupported);
  if (!timedPairs.length) {
    if (!unsupported) return null;
    return `${what} timing is not modelled between ${sig3(unsupported.a.pulse.repRateMHz)} and ${sig3(unsupported.b.pulse.repRateMHz)} MHz trains, `
      + 'so no signal is drawn. Run both lasers at one repetition rate, or one at a whole fraction of the other (80 and 40 MHz, say).';
  }
  const score = t => (t.comparable ? t.factor : 1);
  const best = timedPairs.reduce((x, y) => (score(y) > score(x) ? y : x));
  const notes = [];
  if (best.comparable && best.factor < 0.5) {
    // Say what the mismatch costs: the share of the signal still drawn, or
    // that none is, below the tracer's own threshold.
    const skewPs = best.skewNs * 1000;
    const pathMm = best.skewNs * 299.792458;
    const apart = `the two pulses arrive ${skewPs.toFixed(skewPs < 10 ? 2 : 0)} ps apart (${pathMm.toFixed(pathMm < 10 ? 2 : 0)} mm of path)`;
    // Where a colour of a pulse works in place of the whole, the share is that of this pair, named
    // in the order of the panel.
    const whole = wholeBeams(records), part = best.time && !(whole.includes(best.a) && whole.includes(best.b));
    notes.push(best.factor >= MIN_OVERLAP
      ? part ? `The ${nm4(worked.reading.driverWl)} + ${nm4(worked.reading.partnerWl)} nm pair has ${sig3(best.factor * 100)} % temporal overlap for ${what.replace(/^S/, 's')}: ${apart}. Match the arms, or add a delay line.`
        : `${what} is down to ${sig3(best.factor * 100)} % of its signal: ${apart}. Match the arms, or add a delay line.`
      : `${what} is not drawn: ${apart}, and it needs at least ${sig3(MIN_OVERLAP * 100)} % of their overlap. Match the arms, or add a delay line.${best.unknownLength ? `${unknownLengthText(best.unknownLength).slice(1)}.` : ''}`);
  }
  if (unsupported) {
    notes.push(`The pair ${rates(unsupported)} is not mixed: timing between rates that are not one a whole multiple of the other is not modelled.`);
  }
  return notes.join(' ') || null;
}

// The beam pairs the tracer times for a two-beam channel. Sum frequency and
// CARS pair every beam with its partner (twoBeamPartner); stimulated Raman
// pairs each unmodulated beam with the one modulated beam that drives it, and
// a scene outside that model (see srsTransferGate) falls back to the same
// partners. Each pair once.
function twoBeamPairs(kind, beams, timed = true, eff = 1) {
  // Every colour of a split pulse is asked: another than the strongest can be the one that works.
  const pairs = [], from = beams;
  const add = (a, b) => {
    if (a && b && !pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) pairs.push([a, b]);
  };
  if (kind === 'srs') {
    for (const beam of from) {
      if (beam.gates?.length) continue;
      const { donors, closed } = ramanDonors(beam, beams, timed), able = donors.length ? donors : closed;
      if (able.length === 1) add(beam, able[0]);
    }
    if (pairs.length) return pairs;
  }
  for (const beam of from) add(beam, twoBeamPartner(kind, beam, beams, beam, timed, eff));
  return pairs;
}

// Whether a channel has to know what else is illuminating the specimen —
// which colours are present, and whether any of them carries a modulation.
// SHG, THG and phase contrast derive everything from the ray in front of
// them, so a specimen made only of those never pays for the probe pass.
export function channelNeedsExcitationProbe(c) {
  // Second harmonic now carries the pair's sum frequency too, so it has to
  // know what else is on the spot.
  if (c.kind === 'shg') return true;
  if (TWO_BEAM_KINDS.has(c.kind)) return !(c.kind === 'cars' && c.autoWl === false);
  if (c.kind === 'raman') return true;
  // Emission channels need it even when the wavelength is pinned: the
  // photon-energy floor a manual value has to clear is set by the SHORTEST
  // beam on the spot, which a single ray cannot know on its own.
  if (EMISSION_ORDER[c.kind]) return true;
  return false;
}

// The excitation colour a single-beam signal is driven by. With several
// beams on the spot the shortest wavelength carries the most energy per
// photon, so it is the one that drives fluorescence and Raman.
export function drivingExcitationWl(incidentWls) {
  const list = (incidentWls || []).filter(w => Number.isFinite(w) && w > 0);
  return list.length ? Math.min(...list) : null;
}

// The wavelength an emission channel defaults to for a given excitation:
// one Stokes offset above the energy its pump photons can reach.
export function defaultEmissionWl(kind, excitationWl) {
  const order = EMISSION_ORDER[kind];
  if (!order || !(excitationWl > 0)) return null;
  return Math.round(excitationWl / order + EMISSION_OFFSET_NM);
}

// Physically impossible or under-specified configurations, reported as a
// short sentence for the inspector to surface. Returns null when the channel
// is fine. `incidentWls` is what actually reaches this specimen.
export function channelWarning(channel, incident) {
  // `incident` is either the plain wavelengths or the full probe records
  // (wavelength, path length, pulse train) needed to judge arrival timing.
  const records = (incident || []).map(b => (typeof b === 'number' ? { wl: b } : b))
    .filter(b => Number.isFinite(b?.wl) && b.wl > 0);
  if (TWO_BEAM_KINDS.has(channel.kind)) {
    if (channel.kind === 'cars' && channel.autoWl === false) return null;
    // A pulse that glass split into its colours is still one beam of one colour.
    const colours = wholeBeams(records).map(b => b.wl);
    if (!(Math.max(...colours) - Math.min(...colours) >= 1) && !twoBeamPairs(channel.kind, records, channel.requireOverlap !== false, channel.eff).length) {
      return channel.kind === 'srs'
        ? 'Stimulated Raman needs two excitation beams — one carrying the modulation, one to receive it.'
        : `${channel.kind === 'sfg' ? 'Sum frequency' : 'CARS'} needs two different excitation wavelengths at the sample.`;
    }
    return overlapWarning(channel, records);
  }
  const order = EMISSION_ORDER[channel.kind];
  if (!order) return null;
  const excitation = drivingExcitationWl(records.map(b => b.wl));
  const dye = fluorophoreSpec(channel.fluorophore);
  if (dye && excitation > 0) {
    const absorbed = fluorophoreAbsorption(channel.fluorophore, excitation, order);
    if (absorbed < 0.05) {
      const label = (FLUOROPHORES.find(([id]) => id === channel.fluorophore) || [, 'This dye'])[1];
      const effective = Math.round(excitation / order);
      const via = order === 1 ? `${effective} nm` : `${Math.round(excitation)} nm at ${order} photons (${effective} nm effective)`;
      return `${label} barely absorbs ${via} — its band peaks at ${dye.absPeak} nm. `
        + `Emission is ${(absorbed * 100).toFixed(absorbed < 0.01 ? 2 : 1)}% of what it would be on peak.`;
    }
    return null;
  }
  if (channel.autoWl !== false) return null;
  if (!(excitation > 0) || !(channel.wl > 0)) return null;
  const floor = excitation / order;
  if (channel.wl < floor) {
    const what = order === 1 ? 'Fluorescence' : `${order}-photon fluorescence`;
    return `${what} cannot emit at ${Math.round(channel.wl)} nm: that is more energetic than `
      + `${order === 1 ? 'the' : `${order} combined`} ${Math.round(excitation)} nm excitation photon${order === 1 ? '' : 's'} `
      + `(must exceed ${Math.round(floor)} nm).`;
  }
  return null;
}

function sampleModeParams(layouts = SAMPLE_LAYOUTS) {
  return [
    // First, how the specimen is built: glass and an active layer, which
    // generates the signals along the path through it (sectioning.js). A
    // scene saved before layouts loads as a sandwich (migrateThinSpecimen).
    { key: 'sampleLayout', label: 'Sample layout', type: 'select', def: 'sandwich', options: layouts },
    { key: 'activeSide', label: 'Active layer on', type: 'select', def: 'top',
      options: [['top', 'Top face'], ['bottom', 'Bottom face']], show: p => sampleLayoutOf(p) === 'slide' },
    { key: 'glassThickness', label: 'Glass thickness (mm)', type: 'number', min: 0.1, max: 10, step: 0.1, def: 1.5 },
    { key: 'activeThickness', label: 'Active sample thickness (mm)', type: 'number', min: 0.1, max: 20, step: 0.1, def: 2 },
    { key: 'specimenType', label: 'Specimen type', type: 'select', def: 'absorbing', options: SPECIMEN_TYPES,
      // Sketches predating the type selector are read from what they do
      // carry — stacked channels, a legacy single `mode`, or the old
      // per-material `sampleKind`.
      migrate: p => specimenTypeOf({ ...p, specimenType: null }) },
    { key: 'resinFluorescence', label: 'Two-photon fluorescence', type: 'checkbox', def: false,
      show: p => specimenTypeOf(p) === 'resin' },
    // Writing preview and optional fluorescence have separate controls.
    { key: 'channels', label: 'Signals generated', type: 'signals', def: [], show: p => {
      const type = specimenTypeOf(p);
      return type === 'linear' || type === 'nonlinear' || (type === 'resin' && p.resinFluorescence === true);
    } },
    // Arrival timing is a number, not a picture: a picosecond is a third of a
    // millimetre of path, which no drawing at bench scale can show. A specimen
    // whose signals depend on it says where the two beams are.
    {
      key: 'pulseTiming', label: 'Two-beam timing', type: 'readout', wide: true,
      show: p => {
        const type = specimenTypeOf(p);
        if (type !== 'nonlinear') return false;
        return sampleChannels(p).some(c => TWO_BEAM_KINDS.has(c.kind) || c.kind === 'shg');
      },
      readout: (p, el) => {
        const timing = specimenTimingReadout(el ? specimenTimingReading(el.id) : null);
        const srs = el ? specimenSrsNote(el.id) : null;
        return srs ? `${timing}. Stimulated Raman transfer not drawn: ${srs}.` : timing;
      },
    },
    // Which vibration a coherent Raman specimen is addressing, and how finely:
    // read from the pump and Stokes as they arrive, after every glass on the
    // way, so a delay stage, a chirp or a filter upstream shows up here.
    {
      key: 'ramanProbe', label: 'Coherent Raman excitation', type: 'readout', wide: true,
      show: p => specimenTypeOf(p) === 'nonlinear'
        && sampleChannels(p).some(c => c.kind === 'cars' || c.kind === 'srs'),
      readout: (p, el) => specimenRamanReadout(ramanReadingOf(p, el)),
      popup: (p, el) => specimenRamanPopup(ramanReadingOf(p, el)),
    },
    // The total thickness of a specimen saved before layouts: hidden, kept so
    // the conversion on load can read it.
    { key: 'thickness', label: 'Sample thickness (mm)', type: 'number', min: 0.15, htmlMin: 0, max: 20, step: 0.5, def: 6,
      show: () => false },
    // Shown only while a beam focuses inside the active layer: a wide-field,
    // collimated or speckle beam has nothing to report here.
    {
      key: 'focusReading', label: 'Focus inside', type: 'readout', wide: true,
      show: (p, el) => isVolumeSpecimen(p) && specimenFocusReadout(el ? specimenFocusReading(el.id) : null) !== null,
      readout: (p, el) => specimenFocusReadout(el ? specimenFocusReading(el.id) : null) || '',
    },
    // A marker, not a model of where the signal forms: off unless switched on.
    { key: 'showSignalSpot', label: 'Show excitation spot', type: 'checkbox', def: false, appearance: true },
    { key: 'voxelPreview', label: '2PP voxel preview', type: 'checkbox', def: false, show: p => specimenTypeOf(p) === 'resin' },
    { key: 'voxelSize', label: 'Voxel marker (mm)', type: 'number', min: 0.1, max: 6, step: 0.1, def: 0.6, show: p => specimenTypeOf(p) === 'resin' && p.voxelPreview },
    { key: 'transmitExc', label: 'Transmit excitation', type: 'checkbox', def: true, show: p => specimenTypeOf(p) !== 'absorbing' },
    // An absorbing specimen is exactly this one dial: full transmission down
    // to zero, where it blocks the beam outright.
    { key: 'transmission', label: 'Excitation transmission', type: 'number', min: 0, max: 1, step: 0.05, def: 0.8, show: p => specimenTypeOf(p) === 'absorbing' || p.transmitExc },
    // Legacy single-signal fields: hidden, kept so pre-channels sketches keep
    // loading and are read through legacySampleChannels() above.
    { key: 'mode', label: 'Signal generated', type: 'select', def: 'none', show: () => false, options: [['none', 'None'], ['fluor', 'Fluorescence (isotropic)'], ['shg', 'SHG λ/2 (forward)'], ['thg', 'THG λ/3 (forward)'], ['cars', 'CARS (forward)']] },
    { key: 'fluorWl', label: 'Emission λ (nm)', type: 'number', min: 200, max: 1200, step: 5, def: 520, show: () => false },
    { key: 'carsWl', label: 'CARS λ (nm)', type: 'number', min: 200, max: 1200, step: 5, def: 660, show: () => false },
    { key: 'signalEff', label: 'Signal efficiency', type: 'number', min: 0, max: 1, step: 0.05, def: 0.1, show: () => false },
  ];
}
// A piezo stage can translate the mounted specimen along its own XY (long
// axis, transverse to the beam) and Z (its own optical axis — a 2D stand-in
// for focus/depth) directions. Three scan patterns:
//   'xy'   — continuous bidirectional (triangle) sweep along XY only.
//   'z'    — continuous bidirectional sweep along Z only.
//   'sync' — a raster scan: XY sweeps continuously (one full left-to-right
//            or right-to-left pass per half period) while Z advances by one
//            discrete step each time XY completes a pass, bouncing back
//            down once it reaches the far end — a serpentine line-by-line
//            scan, not a calibrated piezo trajectory.
// XY maps to the local-x offset and Z to the local-y offset, matching the
// sample's local geometry (its long/clear-aperture axis is local x, the
// beam crosses it along local y — see sampleSurfaces). The caller rotates
// this local offset into world space by the element's own rot (same
// pattern as retroOffsetAt below), so XY stays parallel to the specimen's
// long axis and Z stays perpendicular to it at any placed angle.
function triangleWave(timeSeconds, frequency, travel) {
  const phase = ((timeSeconds * frequency) % 1 + 1) % 1;
  const triangle = phase < 0.5 ? phase * 2 : 2 - phase * 2;
  return (triangle - 0.5) * travel;
}

function syncZOffset(timeSeconds, freqXY, travelZ, steps) {
  const n = Math.max(2, Math.round(steps) || 2);
  if (!(freqXY > 0)) return -travelZ / 2;
  const halfPeriod = 1 / (2 * freqXY);
  const sweepIndex = Math.floor(timeSeconds / halfPeriod);
  const cycleLen = 2 * (n - 1);
  const stepPhase = ((sweepIndex % cycleLen) + cycleLen) % cycleLen;
  const level = stepPhase <= n - 1 ? stepPhase : cycleLen - stepPhase;
  return -travelZ / 2 + (level / (n - 1)) * travelZ;
}

// A retroreflector's delay-line motion translates the whole element along
// its own apex axis (local x, pointing from the mouth toward the apex); the
// caller rotates this local offset into world space by the element's own
// rot (same pattern the piezo stage uses — see stageOffsetAt above), since
// a retroreflector is routinely placed at an arbitrary angle to fold a beam
// path. The offset ranges over
// [0, travel], starting at 0 (the placed position, the shortest path) and
// moving only in the positive-x direction — away from the mouth, which
// always lengthens the round-trip optical path, never shortens it.
// The two ends of a swept delay line, ordered. The controls are bounded
// independently, so nothing stops "from" being set beyond "to" -- and a stage
// asked to travel between two points does not care which was named first.
// Ordering them here is what keeps a reversed pair a working sweep rather
// than a frozen one that still advertises its span.
export function delayLineSweepRangeMm(params = {}) {
  const a = Math.max(0, Number(params.delayMinMm) || 0);
  const b = Math.max(0, Number(params.delayMaxMm) || 0);
  return [Math.min(a, b), Math.max(a, b)];
}

// How far it travels between them. Never negative.
export function delayLineSweepSpanMm(params = {}) {
  const [lo, hi] = delayLineSweepRangeMm(params);
  return hi - lo;
}

// The optical path the delay line is adding right now. A stage sweeps and
// retraces -- a carriage cannot fly back instantly -- so the motion is a
// triangle between the two ends, on the same illustrative wall clock the
// retroreflector and the piezo stage use. Real stages move at hertz, which is
// exactly what that clock shows.
export function delayLineDelayAt(params = {}, timeSeconds = 0) {
  if ((params.moveMode || 'static') !== 'linear') {
    return Math.max(0, Number(params.delayMm) || 0);
  }
  const [lo, hi] = delayLineSweepRangeMm(params);
  const span = hi - lo;
  if (!(span > 0)) return lo;
  const freq = Math.min(10, Math.max(0.01, Number(params.freqHz) || 1));
  // triangleWave is centred on zero, so shift it onto [lo, lo + span].
  return lo + span / 2 + triangleWave(timeSeconds, freq, span);
}

export function retroOffsetAt(params = {}, timeSeconds = 0) {
  if (params.moveMode !== 'linear' || !Number.isFinite(timeSeconds)) return { x: 0, y: 0 };
  const travel = Math.min(200, Math.max(0, params.travel ?? 50));
  const freq = Math.min(10, Math.max(0.01, params.freqHz ?? 0.2));
  return { x: triangleWave(timeSeconds, freq, travel) + travel / 2, y: 0 };
}

export function stageOffsetAt(params = {}, timeSeconds = 0) {
  const mode = params.pzMode || 'static';
  if (mode === 'static' || !Number.isFinite(timeSeconds)) return { x: 0, y: 0 };
  const travelXY = Math.min(150, Math.max(0, params.pzTravelXY ?? 12));
  const freqXY = Math.min(10, Math.max(0.01, params.pzFreqXY ?? 0.15));
  const travelZ = Math.min(150, Math.max(0, params.pzTravelZ ?? 8));
  if (mode === 'xy') return { x: triangleWave(timeSeconds, freqXY, travelXY), y: 0 };
  if (mode === 'z') {
    const freqZ = Math.min(10, Math.max(0.01, params.pzFreqZ ?? 0.1));
    return { x: 0, y: triangleWave(timeSeconds, freqZ, travelZ) };
  }
  if (mode === 'sync') {
    const steps = Math.min(50, Math.max(2, Math.round(params.pzZSteps ?? 5)));
    return { x: triangleWave(timeSeconds, freqXY, travelXY), y: syncZOffset(timeSeconds, freqXY, travelZ, steps) };
  }
  return { x: 0, y: 0 };
}

// A 2PP voxel's apparent size/opacity qualitatively broadens and fades the
// further the sample currently sits from the stage's nominal Z=0 (focus)
// plane — a stand-in for real defocus-broadened, threshold-limited exposure
// in a system with no true third axis. `travelZ` scales what "far" means so
// the falloff tracks whatever axial range the user configured.
export function voxelDepthFactor(zOffset = 0, travelZ = 8) {
  const halfTravel = Math.max(1e-6, travelZ / 2);
  return Math.min(1, Math.abs(zOffset) / halfTravel);
}

// Fallback material-identity color, used only when no live traced hit is
// available yet (e.g. nothing currently illuminates the sample). Once a ray
// hits, the actual generated-signal wavelength (computed in raytrace.js)
// takes over for fluorescence and nonlinear signals.
function stageSampleColor(params) {
  // The first channel whose wavelength is known without knowing what is
  // actually illuminating the specimen — SHG/THG/SFG/CARS all depend on the
  // incident colour, so they fall through to the material tint below.
  const named = sampleChannels(params).find(c => c.kind === 'fluor' || (c.kind === 'cars' && c.autoWl === false));
  if (named) return wavelengthToColor(named.wl);
  const type = specimenTypeOf(params);
  if (type === 'resin') return '#9b5de5';
  if (type === 'nonlinear') return '#e6a23c';
  if (type === 'absorbing') return '#69737e';
  return '#e2758f';
}

// How a specimen is built: glass and an active layer, which generates the
// signals along the path through it. A cuvette (glass all round, the inside
// active), a sample on a slide (the active layer on its top or bottom face)
// or a sandwich (the active layer between two glasses).
export const SAMPLE_LAYOUTS = [
  ['sandwich', 'Sandwich between two glasses'], ['slide', 'Sample on a slide'], ['cuvette', 'Cuvette'],
];
export const STAGE_LAYOUTS = SAMPLE_LAYOUTS.filter(([id]) => id !== 'cuvette');
const LAYOUT_IDS = new Set(SAMPLE_LAYOUTS.map(([id]) => id));
export const sampleLayoutOf = p => (LAYOUT_IDS.has(p?.sampleLayout) ? p.sampleLayout : 'sandwich');
// The total thickness a specimen saved before layouts was drawn with.
export const sampleThickness = p => Math.min(20, Math.max(0.15, p?.thickness ?? 6));
export const isVolumeSpecimen = p => sampleChannels(p).length > 0;
const clampMm = (value, min, max, fallback) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback));

// The layers of a specimen in its own frame (y across the thickness, top at
// -y), for a half-width `halfWidth`: its total thickness, the active layer
// and the glass pieces.
export function sampleLayers(p, halfWidth) {
  const layout = sampleLayoutOf(p);
  const g = clampMm(p.glassThickness, 0.1, 10, 1.5), a = clampMm(p.activeThickness, 0.1, 20, 2);
  if (layout === 'slide') {
    const total = g + a, top = p.activeSide !== 'bottom';
    const activeY0 = top ? -total / 2 : total / 2 - a;
    const glassY0 = top ? -total / 2 + a : -total / 2;
    return {
      layout, total, active: { y0: activeY0, y1: activeY0 + a, halfWidth },
      glass: [{ x0: -halfWidth, x1: halfWidth, y0: glassY0, y1: glassY0 + g }],
    };
  }
  const total = 2 * g + a;
  const glass = [
    { x0: -halfWidth, x1: halfWidth, y0: -total / 2, y1: -total / 2 + g },
    { x0: -halfWidth, x1: halfWidth, y0: total / 2 - g, y1: total / 2 },
  ];
  if (layout === 'cuvette') {
    // Side walls too: the inside is narrower by a wall on each end.
    const inner = Math.max(0.5, halfWidth - g);
    glass.push({ x0: -halfWidth, x1: -inner, y0: -a / 2, y1: a / 2 }, { x0: inner, x1: halfWidth, y0: -a / 2, y1: a / 2 });
    return { layout, total, active: { y0: -a / 2, y1: a / 2, halfWidth: inner }, glass };
  }
  return { layout, total, active: { y0: -a / 2, y1: a / 2, halfWidth }, glass };
}

// A specimen saved before layouts was a thin sheet `thickness` thick (6 mm
// unless set) that emitted where the beam crossed its mid-line. It loads as a
// sandwich of the same total thickness, a third of it glass on each side and
// a third active (2 / 2 / 2 mm for the default). Fluorescence and Raman now
// grow along the path, so their efficiency becomes the per-millimetre value
// that gives the old total over that active layer at normal incidence.
const migrateSavedSpecimen = (params, raw) => (raw.sampleLayout === undefined ? migrateThinSpecimen(params) : {});
export function migrateThinSpecimen(params) {
  const third = Math.min(10, Math.max(0.1, sampleThickness(params) / 3));
  const rows = sampleChannels(params);
  const perMm = eff => {
    const e = Math.min(1, Math.max(0, Number.isFinite(eff) ? eff : 0.1));
    return e >= 1 ? 1 : 1 - (1 - e) ** (1 / third);
  };
  const channels = (Array.isArray(params.channels) && params.channels.length ? params.channels : rows)
    .map(c => (NONLINEAR_ORDER[c.kind] || !Number.isFinite(c.eff ?? 0.1) ? { ...c } : { ...c, eff: perMm(c.eff ?? 0.1) }));
  return { sampleLayout: 'sandwich', glassThickness: third, activeThickness: Math.min(20, third), channels };
}

// A specimen drawn: see-through glass and the active layer tinted by what it
// emits.
function sampleLayersSVG(p, halfWidth, glassOpacity) {
  const layers = sampleLayers(p, halfWidth);
  const rect = (r, fill, opacity) => `<rect x="${r.x0.toFixed(2)}" y="${r.y0.toFixed(2)}" width="${(r.x1 - r.x0).toFixed(2)}" height="${(r.y1 - r.y0).toFixed(2)}" fill="${fill}" fill-opacity="${opacity}" stroke="none"/>`;
  const { active } = layers;
  return layers.glass.map(r => rect(r, GLASS, glassOpacity)).join('')
    + rect({ x0: -active.halfWidth, x1: active.halfWidth, y0: active.y0, y1: active.y1 }, stageSampleColor(p), 0.3);
}

function signalSpotSVG(el) {
  const hit = el._signalHitLocal;
  if (!el.params.showSignalSpot || !hit) return '';
  const color = Number.isFinite(hit.wl) ? wavelengthToColor(hit.wl) : stageSampleColor(el.params);
  return `<circle cx="${hit.x.toFixed(2)}" cy="${hit.y.toFixed(2)}" r="1.4" fill="${color}" opacity="0.85"/>`;
}

function sampleSurfaces(el, h) {
  const p = el.params;
  // A layered specimen is crossed at the middle of its active layer.
  const { active } = sampleLayers(p, h);
  const mid = (active.y0 + active.y1) / 2, w = active.halfWidth;
  const writeVoxel = specimenTypeOf(p) === 'resin' && p.voxelPreview === true;
  const reportHit = true;
  const channels = sampleChannels(p);
  // One surface carries every channel, so a multimodal specimen emits all of
  // its signals from the same spot on a single crossing. An inert specimen
  // (no channels) keeps the plain attenuate/absorb behavior it always had.
  if (channels.length) {
    const data = {
      channels, transmitExc: p.transmitExc, transmission: p.transmission, writeVoxel, reportHit,
      volume: isVolumeSpecimen(p), halfThickness: (active.y1 - active.y0) / 2, halfWidth: w,
      midLine: { x1: -w, y1: mid, x2: w, y2: mid },
    };
    const midLine = { x1: -w, y1: mid, x2: w, y2: mid, kind: 'specimen', data };
    if (!data.volume) return [midLine];
    // The side edges catch a ray that crosses the active layer without
    // crossing its mid-line: in through a side and out through a face.
    const edge = x => ({ x1: x, y1: active.y0, x2: x, y2: active.y1, kind: 'specimen', data: { ...data, edge: true } });
    return [midLine, edge(-w), edge(w)];
  }
  return p.transmitExc
    ? [{ x1: -w, y1: mid, x2: w, y2: mid, kind: 'attenuate', data: { transmission: p.transmission, writeVoxel, reportHit, specimen: true } }]
    : rectAbsorb(2 * h, 8).map(s => ({ ...s, data: { reportHit } }));
}

// lens outline at x=cx: biconvex for f>=0, biconcave for f<0.
// The refracting faces are the two VERTICAL surfaces the beam crosses, so
// for a diverging lens those are the ones that curve inward (waist at mid).
function lensShape(cx, h, f) {
  const d = f >= 0
    ? `M ${cx},${-h} Q ${cx + 9},0 ${cx},${h} Q ${cx - 9},0 ${cx},${-h} Z`
    : `M ${cx - 6},${-h} L ${cx + 6},${-h} Q ${cx},0 ${cx + 6},${h} L ${cx - 6},${h} Q ${cx},0 ${cx - 6},${-h} Z`;
  return `<path d="${d}" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="1.5"/>`;
}

// Silent centre-thickness estimate for a zero-thickness paraxial singlet.
// It reuses the same lensmaker geometry as the real thick-lens model:
// R = |f|(n-1), then adds a typical 2.5 mm edge thickness to the spherical
// sag. Diameter therefore matters, unlike a focal-length bucket. If an
// authored focal length would require R smaller than the clear semi-diameter,
// clamp to the limiting hemisphere rather than produce a non-finite result.
export function estimatedThinLensThicknessMm(params, wavelengthNm = 587.6) {
  const diameter = Math.min(500, Math.max(0.1, Number(params?.dia) || 25.4));
  const halfDiameter = diameter / 2;
  const index = glassIndex('nbk7', wavelengthNm) ?? 1.5168;
  const rawRadius = Math.abs(Number(params?.f) || 0) * Math.max(0.01, index - 1);
  const radius = Math.max(halfDiameter, rawRadius);
  const sag = radius - Math.sqrt(Math.max(0, radius * radius - halfDiameter * halfDiameter));
  return Math.max(1.5, sag + 2.5);
}

// ---- flat metasurface lens ----------------------------------------------
// OpticalSetup does not propagate carrier phase or solve a meta-atom unit
// cell. A metalens is therefore a zero-thickness, wavelength-aware paraxial
// phase-gradient proxy: exact at its configured first-order focus, honest
// about ordinary diffractive chromaticity, and deliberately silent about PSF,
// Strehl, fabrication feasibility, and where the unfocused power goes.
export function metalensFocalLength(params = {}, wavelengthNm = 532) {
  const nominal = Number(params.f);
  if (!Number.isFinite(nominal)) return 0;
  const wavelength = Math.max(1e-6, Number.isFinite(Number(wavelengthNm)) ? Number(wavelengthNm) : 532);
  if (params.designType === 'achromatic') {
    const a = Number.isFinite(Number(params.bandMin)) ? Number(params.bandMin) : 450;
    const b = Number.isFinite(Number(params.bandMax)) ? Number(params.bandMax) : 650;
    const lo = Math.max(1e-6, Math.min(a, b));
    const hi = Math.max(lo, Math.max(a, b));
    if (wavelength >= lo && wavelength <= hi) return nominal;
    // Anchor the ordinary diffractive law to the nearest corrected edge. The
    // focal length is continuous at both edges instead of jumping when a
    // broadband source crosses the idealized correction band.
    return nominal * (wavelength < lo ? lo : hi) / wavelength;
  }
  const designWavelength = Math.max(1e-6,
    Number.isFinite(Number(params.designWavelength)) ? Number(params.designWavelength) : 532);
  return nominal * designWavelength / wavelength;
}

export function metalensNumericalAperture(params = {}) {
  const diameter = Math.max(0, Number.isFinite(Number(params.dia)) ? Number(params.dia) : 0);
  const focalLength = Math.abs(Number.isFinite(Number(params.f)) ? Number(params.f) : 0);
  if (!(diameter > 0) || !(focalLength > 0)) return 0;
  return Math.sin(Math.atan(diameter / (2 * focalLength)));
}

function formatMetalensFocal(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  return `${abs >= 100 ? value.toFixed(0) : abs >= 10 ? value.toFixed(1) : value.toFixed(2)} mm`;
}

function metalensOpticalReadout(params) {
  const f = Math.abs(Number(params.f));
  const diameter = Number(params.dia);
  if (!(f > 0) || !(diameter > 0)) return 'No optical power';
  return `NA ${metalensNumericalAperture(params).toFixed(3)} · f/${(f / diameter).toFixed(2)}`;
}

function metalensIncidentReadout(el) {
  const reading = el ? metalensReading(el.id) : null;
  if (!reading?.length) return 'No incident light';
  const wavelengths = reading.map(sample => sample.wavelengthNm);
  const focals = reading.map(sample => sample.focalLengthMm);
  const wl = wavelengths.length === 1
    ? `${Number(wavelengths[0].toFixed(1))} nm`
    : `${Number(Math.min(...wavelengths).toFixed(1))}–${Number(Math.max(...wavelengths).toFixed(1))} nm`;
  const lo = Math.min(...focals), hi = Math.max(...focals);
  const focus = Math.abs(hi - lo) < 0.005
    ? formatMetalensFocal((lo + hi) / 2)
    : `${formatMetalensFocal(lo).replace(' mm', '')}–${formatMetalensFocal(hi)}`;
  return `${wl} → ${focus}`;
}

function prismGeometry(el) {
  const height = Math.max(5, el.params.psize || 25.4);
  const apex = Math.min(80, Math.max(10, el.params.apex || 60)) * Math.PI / 180;
  const halfBase = height * Math.tan(apex / 2);
  return {
    top: { x: 0, y: -height / 2 },
    left: { x: -halfBase, y: height / 2 },
    right: { x: halfBase, y: height / 2 },
    width: 2 * halfBase,
    height,
  };
}

// laser body height grows with the beam width so a thick beam never
// exceeds its source
function laserH(el) {
  const p = el.params;
  return p.beamMode === 'beam' ? Math.max(34, p.beamWidth + 28) : 34;
}

// absorbing housing around a shaper's active face: top, bottom, back, and the
// two bits of front frame beyond the active area (face at x=fx, body to x=bx)
function shaperBody(fx, bx, L, hh) {
  return [
    { x1: fx, y1: -hh, x2: bx, y2: -hh, kind: 'absorb' },
    { x1: fx, y1: hh, x2: bx, y2: hh, kind: 'absorb' },
    { x1: bx, y1: -hh, x2: bx, y2: hh, kind: 'absorb' },
    { x1: fx, y1: -hh, x2: fx, y2: -L, kind: 'absorb' },
    { x1: fx, y1: L, x2: fx, y2: hh, kind: 'absorb' },
  ];
}

const P = {
  wavelength: { key: 'wavelength', label: 'Wavelength (nm)', type: 'number', min: 100, max: 12000, step: 1, def: 532 },
  autoColor: { key: 'autoColor', label: 'Color from λ', type: 'checkbox', def: true },
  color: { key: 'color', label: 'Beam color', type: 'color', def: '#e02020', show: p => !p.autoColor },
};

// Shared by every mirror in the Mirrors category: a reflectivity percentage
// and, once it's set below 100%, an opt-in toggle for the leaked transmitted
// beam. Off (the default) the leak is not traced at all -- the 1-R simply
// leaves the setup, as when budgeting the power that reaches a sample. On, it
// is drawn and traced like any other beam: an output coupler, a cavity
// monitor. The key keeps its old name. Before PR #193 "off" only hid a leak
// that was still traced; by Luca's decision the new meaning applies to saved
// scenes too, so a detector behind a partial mirror left off reads nothing.
function reflectivityParams() {
  return [
    { key: 'refl', label: 'Reflectivity (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
    { key: 'showTransmitted', label: 'Trace transmitted beam', type: 'checkbox', def: false, show: p => (p.refl ?? 100) < 100 },
  ];
}

// Ideal quasistatic galvo command. The mechanical mirror angle is what the
// user configures; a reflected beam changes direction by twice that amount.
// Animation deliberately omits inertia/resonance so the UI never implies a
// calibrated scanner transfer function.
export function galvoAngleAt(params = {}, timeSeconds = 0) {
  const center = Math.min(45, Math.max(-45, Number.isFinite(params.commandAngle) ? params.commandAngle : 0));
  if (params.scanMode !== 'sine' && params.scanMode !== 'triangle') {
    return Math.min(45, Math.max(-45, center));
  }
  const amplitude = Math.min(10, 45 - Math.abs(center),
    Math.max(0, Number.isFinite(params.scanAmplitude) ? params.scanAmplitude : 0));
  const frequency = Math.min(5000, Math.max(0.01, Number.isFinite(params.scanFrequencyHz) ? params.scanFrequencyHz : 100));
  const phase = (Number.isFinite(params.scanPhaseDeg) ? params.scanPhaseDeg : 0) * Math.PI / 180;
  const cycle = timeSeconds * frequency + phase / (2 * Math.PI);
  const frac = ((cycle % 1) + 1) % 1;
  const wave = params.scanMode === 'triangle'
    ? (frac < 0.25 ? 4 * frac : frac < 0.75 ? 2 - 4 * frac : 4 * frac - 4)
    : Math.sin(2 * Math.PI * frac);
  return Math.min(45, Math.max(-45, center + amplitude * wave));
}

// ---- shared laser-source building blocks --------------------------------
// CW Laser, Pulsed Laser and Supercontinuum laser are three separate palette
// entries over one emission contract, rather than a single element with an
// "Emission" switch. Folding them together meant the icon could disagree with
// the configured behavior (a laser drawn as a plain box while set to emit a
// supercontinuum), and buried each source's real controls behind others that
// did not apply. They still share beam geometry, polarization, color and the
// (wl, bw, spec) spectrum resolved by resolveSourceSpectrum().
const beamShapeParams = beamWidthDef => [
  { key: 'beamMode', label: 'Beam style', type: 'select', def: 'beam', options: [['line', 'Simple line'], ['beam', 'Beam with size']] },
  { key: 'beamWidth', label: 'Beam width (mm)', type: 'number', min: 0.1, max: 60, step: 0.1, def: beamWidthDef, show: p => p.beamMode === 'beam' },
];

// The Gaussian beam a CW or pulsed laser or a supercontinuum starts (step
// G1, docs/physics/beam-propagation.md): its Beam width is the beam's 1/e²
// diameter, the waist sits at the output, and M² sets how much faster than
// an ideal beam it spreads. A supercontinuum's Beam width is the size at its
// band's centre, and each wavelength scales it (sourceBeamParameter).
// Collapsed: the default (M² = 1) is the beam the source always drew.
const formatBeamLength = mm => (mm < 0.9995 ? `${Number((mm * 1000).toPrecision(3))} µm`
  : mm < 999.5 ? `${Number(mm.toPrecision(3))} mm` : `${Number((mm / 1000).toPrecision(3))} m`);
const gaussianBeamParams = type => [
  { key: 'beamHeading', label: 'Gaussian beam', type: 'section', open: false },
  // How the beam is drawn (decision 9, step G2): rays by default, or the
  // band of its 1/e² radius w(z) (Luca dropped 'both': where the two differ,
  // near a focus, the band already shows the waist). Nothing is drawn across the band
  // (Luca): it is narrowest at the waist, which the probe reads.
  {
    key: 'beamDisplay', label: 'Draw the beam as', type: 'select', def: 'rays',
    options: [['rays', 'Rays'], ['envelope', 'Gaussian beam (1/e² radius)']],
    show: p => p.beamMode === 'beam',
  },
  { key: 'beamM2', label: 'Beam quality M² (1 = ideal)', type: 'number', min: 1, max: 100, step: 0.1, def: 1, show: p => p.beamMode === 'beam' },
  {
    key: 'beamParameter', label: 'Beam', type: 'readout', wide: true,
    readout: p => {
      const beam = sourceBeamParameter(type, p);
      if (!beam) return noBeamReason(type, p).replace(/^./, c => c.toUpperCase()) + '.';
      const shape = beamFromQ(beam.q, beam);
      const values = `w₀ = ${formatBeamLength(beam.waistUm / 1000)} at the output (1/e², half the beam width) · Rayleigh range = ${formatBeamLength(shape.rayleighMm)} · half-angle divergence θ = ${Number(shape.halfDivergenceMrad.toPrecision(3))} mrad`;
      return beam.scalesWithWavelength
        ? `At ${Math.round(beam.referenceNm)} nm, the band's centre: ${values}. Every other wavelength has w₀ in proportion to it and the same θ`
        : values;
    },
  },
];

// New sources opt in; old saved sources keep their power-only behavior.
// The panel closes the source's controls, after the pulse and bandwidth
// settings that decide how far apart two arms can be and still interfere.
const formatPathLength = mm => (mm < 1
  ? `${Number((mm * 1000).toPrecision(3))} µm`
  : `${Number(mm.toPrecision(3))} mm`);
const pulsedInterferenceParams = type => [
  { key: 'interferenceHeading', label: 'Interference', type: 'section' },
  {
    key: 'interference', label: 'Interference', type: 'checkbox', def: true,
    migrate: () => false,
  }, {
    key: 'interferenceModel', label: 'Interference model', type: 'readout',
    readout: p => p.beamMode !== 'beam' ? 'Requires Beam with size'
      : p.interference ? 'Same source · ideal interferometer optics' : 'Off · powers add',
  }, {
    // Where an arm mismatch halves the fringe contrast, for this spectrum.
    key: 'coherenceLength', label: 'Coherence length', type: 'readout',
    readout: p => {
      const length = coherencePathMm(resolveSourceSpectrum(type, p).spec);
      if (length === null) return 'Not limited by this spectrum';
      return Number.isFinite(length) ? `≈ ${formatPathLength(length)} (half contrast)` : 'Not resolved for this spectrum';
    },
  },
];

// Which crossing an axis angle refers to (docs/model-details.md, polarization
// basis): measured from the drawing plane towards the viewer, for light
// crossing the element along its forward direction. Light crossing it the
// other way meets the same physical axis, which in its own frame lies at −θ.
const AXIS_CROSSING_NOTE = 'Measured from the drawing plane towards you, for light crossing left to right before the element is rotated; light crossing the other way sees this axis at −θ.';

// Step P2's readouts: the rotation a Faraday rotator gives, and an
// isolator's figures, at each wavelength of the light that crossed it in
// the last trace (raytrace.js faradayReading), one line per light.
const LIT_POWER_W = 1e-12;
const signedDeg = deg => `${deg > 0.05 ? '+' : deg < -0.05 ? '−' : ''}${Math.abs(deg).toFixed(1)}°`;
const nmLabel = nm => `${Number(nm.toPrecision(4))} nm`;
// One entry per wavelength as the readout prints it (and per direction,
// when `byDirection`): light that comes back reshaped a little by the
// element itself is the same light. Forward light is preferred.
function litCrossings(el, byDirection = true) {
  const lit = faradayReading(el.id).filter(c => c.power > LIT_POWER_W)
    .sort((a, b) => Number(b.forward) - Number(a.forward));
  const seen = new Map();
  for (const c of lit) {
    const key = byDirection ? `${nmLabel(c.wl)}|${c.forward}` : nmLabel(c.wl);
    if (!seen.has(key)) seen.set(key, c);
  }
  return [...seen.values()].sort((a, b) => a.wl - b.wl || Number(b.forward) - Number(a.forward));
}
function faradayReadoutText(p, el) {
  const crossings = el ? litCrossings(el) : [];
  if (!crossings.length) return 'No light crosses it yet: the rotation is given for each wavelength that does.';
  const along = p.fieldDir === 'against' ? -1 : 1;
  const lines = crossings.map(c => {
    const withField = (c.forward ? 1 : -1) * along > 0;
    const turn = rotationForCrossingDeg(p, c.wl, c.forward);
    if (turn.issue) return `${nmLabel(c.wl)}: not computed, ${turn.issue}. The light keeps the polarization it arrived with, and readings past it say so.`;
    const ends = c.bw > 0 ? [c.wl - c.bw / 2, c.wl + c.bw / 2].map(wl => rotationForCrossingDeg(p, wl, c.forward)) : null;
    const spread = ends && !ends.some(e => e.issue)
      ? ` (from ${ends.map(e => signedDeg(e.deg)).join(' to ')} across ${nmLabel(c.wl - c.bw / 2)}–${nmLabel(c.wl + c.bw / 2)})`
      : '';
    return `${nmLabel(c.wl)}, travelling ${withField ? 'along' : 'against'} the field: ${signedDeg(turn.deg)}${spread}; V = ${turn.verdet.toFixed(2).replace('-', '−')} rad/(T·m)`;
  });
  return `${lines.join('\n')}\nThe change in the polarization angle of each light, in its own direction of travel. Light going the other way turns the opposite way in its own frame, the same turn about the field, so a return pass doubles the rotation.`;
}
// The block's length as drawn and traced: what the setting says, at least 1 mm.
const displacerLengthMm = p => Math.max(1, Number(p.lengthMm) || 10);
// Step P3: what a beam displacer does to each light that enters it, at
// normal incidence (the traced rays follow the real angle).
function displacerReadoutText(p, el) {
  const lit = el ? displacerReading(el.id).filter(c => c.power > LIT_POWER_W).sort((a, b) => a.wl - b.wl) : [];
  const inPlane = p.axisPlane !== 'normal';
  const states = inPlane
    ? 'Ordinary beam: s-polarized (out of the drawing plane). Extraordinary beam: p-polarized (in the plane).'
    : 'Ordinary beam: p-polarized (in the drawing plane). Extraordinary beam: s-polarized (out of the plane, along the optic axis).';
  if (!lit.length) return `No light enters it yet: the walk-off is given for each wavelength that does.\n${states}`;
  const L = displacerLengthMm(p);
  const lines = lit.map(c => {
    const indices = principalIndices(p, c.wl);
    if (indices.issue) return `${nmLabel(c.wl)}: not traced, ${indices.issue}; that light stops at the entrance face.`;
    // The walk-off's sense is relative to the optic axis, whichever side of
    // the face normal the axis is drawn on.
    const f = plateWalkoff(indices.no, indices.ne, Math.abs(Number(p.axisDeg) || 0), L, inPlane);
    const head = `${nmLabel(c.wl)}: n_o = ${indices.no.toFixed(4)}, n_e = ${indices.ne.toFixed(4)}`;
    const part = c.issue ? ` (part of its spectrum is not traced: ${c.issue})` : '';
    if (!inPlane) return `${head}; no walk-off with the axis out of the plane${part}.`;
    const side = Math.abs(f.rhoDeg) < 0.005 ? '' : f.rhoDeg > 0 ? ', away from the optic axis' : ', towards the optic axis';
    return `${head}; walk-off ${Math.abs(f.rhoDeg).toFixed(2)}°${side}, displacement ${Math.abs(f.displacementMm).toFixed(3)} mm over ${L} mm${part}.`;
  });
  return `${lines.join('\n')}\nAt normal incidence; the drawn rays follow the real angle. ${states} The two beams are added as mutually incoherent: their relative phase is not modelled, and readings say where that matters.`;
}

const cutRad = p => (Number.isFinite(Number(p.cutDeg)) ? Math.max(-90, Math.min(90, Number(p.cutDeg))) : 29.2) * Math.PI / 180;
// The optic axis of a crystal with a material, dashed across its drawing.
function opticAxisMark(p, h) {
  if (p.convert !== 'shg' || !hasPhaseMatching(p.material)) return '';
  const ux = Math.cos(cutRad(p)), uy = Math.sin(cutRad(p));
  const reach = 0.85 * Math.min(Math.abs(ux) > 1e-9 ? 12 / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? h / Math.abs(uy) : Infinity);
  return `<line x1="${(-ux * reach).toFixed(2)}" y1="${(-uy * reach).toFixed(2)}" x2="${(ux * reach).toFixed(2)}" y2="${(uy * reach).toFixed(2)}" stroke="#5b2d86" stroke-width="1.1" stroke-dasharray="2.5 1.8"/>`;
}
// Step P6: what phase matching makes of each light the crystal doubles.
export function matchingReadoutText(p, el) {
  const foot = 'The conversion efficiency above is what s-polarized light reaches at Δk = 0. It is a setting: a longer crystal does not raise it here, as it would in the lab.';
  const lit = el ? matchingReading(el.id).filter(c => c.power > LIT_POWER_W).sort((a, b) => b.power - a.power) : [];
  if (!lit.length) return `No light reaches it yet.\n${foot}`;
  const L = crystalLengthMm(p.lengthMm), deg = rad => rad * 180 / Math.PI;
  const lines = lit.slice(0, 4).map(c => {
    if (c.issue) return `${nmLabel(c.wl)}: not doubled, ${c.issue}.`;
    const head = `${nmLabel(c.wl)} → ${nmLabel(c.wl / 2)}`;
    const matched = phaseMatchingAngle(p.material, c.wl);
    if (matched.issue) return `${head}: ${matched.issue}. Phase matching leaves ${percentText(c.factor)}.`;
    const width = phaseMatchingAcceptance(p.material, c.wl, L), rho = walkoffAt(p.material, c.wl / 2, c.thetaRad);
    const drift = L * Math.abs(Math.tan(rho));
    return [
      `${head}: phase matching leaves ${percentText(c.factor)}`,
      `• θ = ${deg(c.thetaRad).toFixed(2)}°${c.spreadRad > 1e-4 ? ` (its rays span ${sig3(deg(c.spreadRad))}°)` : ''}; Δk = 0 at ${deg(matched.thetaRad).toFixed(2)}°`,
      `• Δk·L = ${signedNumber(2 * c.halfPhase)} rad`,
      `• A narrow line met head-on keeps half within ${acceptanceText(width.turnDeg, '° of turn', 'a turn of more than 30°')} and ${acceptanceText(width.bandNm, ' nm of tuning', 'tuning past the range of the data')} (full widths)`,
      `• Walk-off ρ = ${Math.abs(deg(rho)).toFixed(2)}°: the ${nmLabel(c.wl / 2)} beam drifts ${lengthText(drift)} over L (not drawn)`,
      ...(c.share < 0.995 ? [`• Only ${percentText(c.share)} of this light is s-polarized (out of the drawing plane) and can convert. Set its polarization to 90°, at the laser or with a half-wave plate.`] : []),
    ].join('\n');
  });
  return `${lines.join('\n')}${lit.length > 4 ? `\n${lit.length - 4} more wavelengths` : ''}\n${foot}`;
}
const acceptanceText = (x, unit, wider) => (Number.isFinite(x) ? `${sig3(x)}${unit}` : wider);
const percentText = x => (x > 0 && x < 1e-4 ? 'less than 0.01%' : `${sig3(100 * x)}%`);
const signedNumber = x => (Math.abs(x) < 0.005 ? '0' : `${x < 0 ? '−' : ''}${sig3(Math.abs(x))}`);
// What a crystal material leaves of two beams' mixing, for the mixing readout.
const matchText = ({ match }) => (match ? `, phase matching leaves ${percentText(match.phase)}${match.shares.some(share => share < 0.995) ? `, polarization ${percentText(match.shares[0] * match.shares[1])}` : ''}` : '');

function isolatorReadoutText(p, el) {
  const bl = isolatorFieldLength(p);
  const design = verdetAt(p, p.designWl);
  if (bl === null) return `No rotation can be designed: ${design.issue || 'the Verdet constant at the design wavelength is zero'}.`;
  const head = `45° at ${nmLabel(Number(p.designWl))} needs B·L = ${bl.toPrecision(3)} T·m (|V| = ${Math.abs(design.verdet).toFixed(2)} rad/(T·m) there).`;
  const byWl = el ? litCrossings(el, false) : [];
  if (!byWl.length) return `${head}\nNo light crosses it yet: the isolation is given for each wavelength that does.`;
  const figuresAt = wl => isolatorFigures(p, wl);
  const dB = f => (Number.isFinite(f.isolationDb) ? `${f.isolationDb.toFixed(1)} dB` : 'complete');
  const lines = byWl.map(c => {
    const f = figuresAt(c.wl);
    if (f.issue) return `${nmLabel(c.wl)}: not computed, ${f.issue}. The light passes as through an ideal one-way gate, and readings past it say so.`;
    let line = `${nmLabel(c.wl)}: rotation ${signedDeg(f.rotationDeg)}, forward transmission ${(f.forward * 100).toFixed(1)} %, isolation ${dB(f)}`;
    if (c.bw > 0) {
      const ends = [c.wl - c.bw / 2, c.wl + c.bw / 2].map(figuresAt);
      if (!ends.some(e => e.issue)) line += `; at ${nmLabel(c.wl - c.bw / 2)} and ${nmLabel(c.wl + c.bw / 2)}, the edges of its band, ${ends.map(dB).join(' and ')}`;
    }
    return line;
  });
  return `${head}\n${lines.join('\n')}\nForward: light polarized along the input polarizer. Isolation: −10·log10 of what returns through it of light polarized along the output polarizer, as a reflection of the forward beam is.`;
}

// What to say once, as a pop-up, when a rotator's or a physical isolator's
// material has no Verdet data for light that crosses it (Luca: TGG put in
// light at 1550 nm should say so at once, not only in the readouts). Returns
// { key, message }: `key` names the situation (material, and whether the
// light or the isolator's design is outside the data), so the canvas says it
// again only when that changes, not at every wavelength step of a drag; null
// when there is nothing to say. One message per element, whatever lights
// cross it: the readouts name the wavelengths.
export function faradayDataNotice(el) {
  const p = el?.params;
  const physical = el?.type === 'isolator' && p?.isolatorModel === 'physical';
  if (!p || (el.type !== 'faraday' && !physical) || p.material === 'custom') return null;
  // "Terbium gallium garnet, TGG" -> "Terbium gallium garnet (TGG)".
  const name = (FARADAY_MATERIAL_OPTIONS.find(([id]) => id === p.material)?.[1] || FARADAY_MATERIAL_OPTIONS[0][1]).replace(/, (.+)$/, ' ($1)');
  const rangeAt = nm => verdetAt(p, nm).range || null;
  const say = (range, consequence, advice) => `${name} has Verdet data only for ${range[0]}–${range[1]} nm, so ${consequence}. ${advice}`;
  const custom = 'For other wavelengths, choose “Custom Verdet constant” as the material.';
  if (physical) {
    const range = rangeAt(Number(p.designWl));
    if (range) return { key: `${p.material}|design`, message: say(range, `the optical isolator cannot be designed at ${nmLabel(Number(p.designWl))}`, `Choose a design wavelength in that range, or “Custom Verdet constant” as the material.`) };
  }
  // Every lit crossing, over the whole span of wavelengths the tracer
  // weighed for it (a pulse's tails reach past its half-maximum width): the
  // data cover one range, so its two ends decide.
  let range = null;
  for (const c of faradayReading(el.id).filter(x => x.power > LIT_POWER_W)) {
    range = range || rangeAt(c.lo > 0 ? c.lo : c.wl) || rangeAt(c.hi > 0 ? c.hi : c.wl);
  }
  if (!range) return null;
  const does = el.type === 'faraday'
    ? 'the Faraday rotator does not turn the light that crosses it outside that range'
    : 'the optical isolator passes the light that crosses it outside that range as an ideal one-way gate';
  return { key: `${p.material}|${el.type}|light`, message: say(range, does, custom) };
}

const POL_PARAM = { key: 'pol', label: 'Polarization (°)', type: 'number', min: 0, max: 180, step: 5, def: 0 };

// Repetition rate and emission offset are the pulse-train timing both pulsed
// sources expose. Pulse duration is not shared: it is a property of the laser
// line itself, while a supercontinuum's duration is set by whatever generated
// it upstream, so the SC source does not claim to know it.
const pulseTrainParams = () => [
  { key: 'repRateMHz', label: 'Repetition rate (MHz)', type: 'number', min: 0.001, max: 1000000, step: 1, def: 80 },
  { key: 'pulsePhaseNs', label: 'Emission offset (ns)', type: 'number', min: -1000000, max: 1000000, step: 0.1, def: 0 },
];

// Purely a rendering choice: the pulse train stays fully simulated when this
// is off — it still drives the time-scale picker and still gates two-colour
// temporal overlap — only the travelling pulse packets stop being drawn, so
// the beam reads as a steady CW line.
const SHOW_PULSE_PARAM = { key: 'showPulse', label: 'Show pulse dynamics', type: 'checkbox', def: true };

// `temporalMode` stopped being a user-facing switch when the sources split —
// the element type is the answer now — but the tracer, the time-scale picker
// and the pulse animation all still read it, so each type pins its own value
// as a single-option, never-rendered param that survives save/load intact.
const pinnedParam = (key, value) => ({ key, label: key, type: 'select', def: value, options: [[value, value]], show: () => false });

// Exit aperture half-height: tracks the configured beam width so a wide beam
// visibly leaves a wide port.
function laserAperture(el) {
  const hh = laserH(el) / 2;
  return el.params.beamMode === 'beam' ? Math.min(hh - 4, el.params.beamWidth / 2 + 3) : 6;
}

function laserSource(el) {
  const p = el.params;
  if (p.beamMode === 'beam') {
    // sample rays across the beam width; adjacent samples with an identical
    // interaction history are filled as an envelope strip, so a lenslet
    // array splits the beam into visibly separate focusing beamlets.  The
    // first and last samples lie on the authored beam edges; `sampleGrid`
    // lets finite-pixel detectors apply the corresponding trapezoidal
    // quadrature without changing the tracer's long-standing ray weights.
    const K = 25, w = p.beamWidth;
    const out = [];
    for (let i = 0; i < K; i++) out.push({
      x: 52, y: -w / 2 + w * i / (K - 1), dx: 1, dy: 0,
      sample: i, sampleGrid: 'edges',
    });
    return out;
  }
  return [{ x: 52, y: 0, dx: 1, dy: 0 }];
}

// A laser's housing is appearance only. It grows backwards from its fixed
// front face (x = 46), so the exit port and the emission point at x = 52 never
// move, and it may be drawn taller than the beam needs but never shorter, so
// a thick beam still never exceeds its source. The beam itself is untouched.
const LASER_FRONT_X = 46;
const LASER_HOUSING_LENGTH = { min: 40, max: 1000, def: 92 };
const LASER_HOUSING_MAX_HEIGHT = 500;

function laserHousing(el) {
  const p = el.params;
  const length = clampMm(Number(p.housingLength), LASER_HOUSING_LENGTH.min, LASER_HOUSING_LENGTH.max, LASER_HOUSING_LENGTH.def);
  const height = Math.max(laserH(el), clampMm(Number(p.housingHeight), 0, LASER_HOUSING_MAX_HEIGHT, 0));
  return { back: LASER_FRONT_X - length, length, height, center: LASER_FRONT_X - length / 2 };
}

function laserHousingParams(color, outline) {
  return [
    { key: 'housingLength', label: 'Housing length (mm)', type: 'number', appearance: true,
      min: LASER_HOUSING_LENGTH.min, max: LASER_HOUSING_LENGTH.max, step: 1, def: LASER_HOUSING_LENGTH.def },
    {
      key: 'housingHeight', label: 'Housing height (mm)', type: 'number', appearance: true,
      min: 34, max: LASER_HOUSING_MAX_HEIGHT, step: 1, def: 34,
      note: p => {
        const needed = laserH({ params: p });
        return needed > Number(p.housingHeight) ? `Drawn ${needed} mm tall: the ${p.beamWidth} mm beam needs at least that.` : '';
      },
    },
    // `outline` is the default housing's own stroke, so an untouched laser
    // draws exactly as it did before the housing could change.
    { key: 'housingColor', label: 'Housing color', type: 'color', appearance: true, def: color, outline },
  ];
}

// Outline a shade darker than the fill, and a label that stays readable on
// a light housing.
function housingShade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  return `#${[16, 8, 0].map(s => Math.round(((n >> s) & 255) * factor).toString(16).padStart(2, '0')).join('')}`;
}
function housingInk(hex) {
  const n = parseInt(hex.slice(1), 16);
  const luma = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luma > 0.6 ? '#1f2329' : '#fff';
}

const laserHousingGeometry = {
  size_: el => { const box = laserHousing(el); return { w: box.length + 12, h: box.height + 4 }; },
  boxAnchor: el => ({ x: laserHousing(el).center, y: 0 }),
  surfaces: el => {
    const { back, height } = laserHousing(el), y = height / 2;
    return [
      { x1: back, y1: -y, x2: LASER_FRONT_X, y2: -y, kind: 'absorb' },
      { x1: LASER_FRONT_X, y1: -y, x2: LASER_FRONT_X, y2: y, kind: 'absorb' },
      { x1: LASER_FRONT_X, y1: y, x2: back, y2: y, kind: 'absorb' },
      { x1: back, y1: y, x2: back, y2: -y, kind: 'absorb' },
    ];
  },
};

const COLOR_HEX = /^#[0-9a-f]{6}$/i;

// The housing box with its markings (label, pulse glyph) centred on it; the
// markings shrink with a housing shorter than the default, never grow.
function laserHousingSVG(el, markings) {
  const { back, length, height, center } = laserHousing(el);
  const spec = registry[el.type].params.find(p => p.key === 'housingColor');
  const fill = COLOR_HEX.test(el.params.housingColor) ? el.params.housingColor : spec.def;
  const stroke = fill.toLowerCase() === spec.def ? spec.outline : housingShade(fill, 0.6);
  const scale = Math.min(1, length / LASER_HOUSING_LENGTH.def);
  const marks = markings(housingInk(fill));
  return `<rect x="${back}" y="${-height / 2}" width="${length}" height="${height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
    (center === 0 && scale === 1 ? marks : `<g transform="translate(${center} 0)${scale === 1 ? '' : ` scale(${scale})`}">${marks}</g>`);
}

// Peak power of a mode-locked pulse train: the pulse energy (average power
// spread over one repetition period) delivered within a single pulse, scaled
// by the shape factor relating an envelope's FWHM duration to its true peak.
const PEAK_SHAPE_FACTOR = { gauss: 0.9394, sech2: 0.8815 };

// Energy in each pulse: average power over repetition rate.
export function pulseEnergyJ(params = {}) {
  const avg = Number(params.avgPowerW), repHz = Number(params.repRateMHz) * 1e6;
  return avg > 0 && repHz > 0 ? avg / repHz : null;
}
function formatFs(fs) {
  if (!(fs > 0) || !Number.isFinite(fs)) return '—';
  if (fs >= 1e6) return `${Number((fs / 1e6).toPrecision(4))} ns`;
  if (fs >= 1000) return `${Number((fs / 1000).toPrecision(4))} ps`;
  return `${Number(fs.toPrecision(4))} fs`;
}
const ENERGY_UNITS = [[1, 'J'], [1e-3, 'mJ'], [1e-6, 'µJ'], [1e-9, 'nJ'], [1e-12, 'pJ'], [1e-15, 'fJ']];
export function formatEnergy(joules) {
  if (!(joules > 0)) return '—';
  const [scale, unit] = ENERGY_UNITS.find(([f]) => joules >= f) || ENERGY_UNITS.at(-1);
  return `${Number((joules / scale).toPrecision(3))} ${unit}`;
}

// Peak power from the emitted duration. A chirped Gaussian stays Gaussian, so
// its shape factor holds exactly; a dispersed sech² pulse does not keep an
// exact sech² profile, so there the figure is an estimate.
export function peakPowerW(params = {}) {
  const avg = Number(params.avgPowerW);
  const repHz = Number(params.repRateMHz) * 1e6;
  const tau = Number(authoredPulseTiming(params).durationFs) * 1e-15;
  if (!(avg > 0) || !(repHz > 0) || !(tau > 0)) return null;
  const shape = PEAK_SHAPE_FACTOR[params.pulseShape] ?? PEAK_SHAPE_FACTOR.gauss;
  return shape * (avg / repHz) / tau;
}

const POWER_UNITS = [[1e12, 'TW'], [1e9, 'GW'], [1e6, 'MW'], [1e3, 'kW'], [1, 'W'], [1e-3, 'mW'], [1e-6, 'µW']];

export function formatPower(watts) {
  if (!(watts > 0)) return '—';
  for (const [scale, unit] of POWER_UNITS) {
    if (watts >= scale) return `${Number((watts / scale).toPrecision(3))} ${unit}`;
  }
  return `${Number((watts * 1e9).toPrecision(3))} nW`;
}

// One GDD number for the compressor's readout rows. The unit lives in the row
// label, so the value is bare. Sub-10 fs² residuals keep a decimal — the
// difference between "cancelled to 0.2" and "cancelled to 6" is worth seeing —
// and `|| 0` normalizes JavaScript's negative zero, which would print "-0".
export function formatGdd(fs2) {
  if (!Number.isFinite(fs2)) return '—';
  if (Math.abs(fs2) < 10) return (fs2 || 0).toFixed(1);
  return (Math.round(fs2) || 0).toLocaleString();
}

// Which side of zero the pulse leaves on, and how it got there. Sign is the
// part that carries intent: driving the output negative is a destination, not
// a failed cancellation. Pre-chirping a pulse so it arrives transform-limited
// *after* the dispersion of whatever follows — an objective, a long glass
// path — is an ordinary reason to reach for a compressor, and describing that
// only as a percentage change in |GDD| hides what the user was aiming for.
export function compressorFinalState({ incoming, outgoing }) {
  if (!Number.isFinite(incoming) || !Number.isFinite(outgoing)) return '—';
  // Anything that rounds away is "no chirp left", not a vanishingly small
  // chirp with a sign, so it is reported before any sign is claimed.
  if (Math.round(outgoing) === 0) {
    return incoming !== 0 ? 'Cancelled — no net chirp left' : 'No chirp';
  }
  const side = outgoing < 0 ? 'Negative dispersion' : 'Positive dispersion';
  if (incoming === 0) {
    return outgoing < 0
      ? `${side} — nothing upstream to cancel, so this is pure pre-compensation`
      : `${side} — applied by this element alone`;
  }
  const applied = outgoing - incoming;
  if (Math.round(applied) === 0) return `${side} — passed through unchanged`;
  if (Math.sign(outgoing) === Math.sign(incoming)) {
    return Math.abs(outgoing) < Math.abs(incoming)
      ? `${side} — the upstream GDD is partly cancelled`
      : `${side} — this element adds to the upstream GDD`;
  }
  // Past the null: the upstream chirp is gone and the opposite one is applied.
  const upstream = incoming > 0 ? 'positive' : 'negative';
  const chirp = outgoing < 0 ? 'negative' : 'positive';
  return `${side} — the upstream ${upstream} GDD is completely cancelled `
    + `and a ${chirp} chirp is applied`;
}

// Inspector text for a crystal's OPO state on the last trace.
const sig3 = x => Number(x.toPrecision(3));
// Wavelengths need the fourth digit: 1032 nm and 1030 nm are different lasers.
const nm4 = x => Number(x.toPrecision(4));
function opoStateText(reading) {
  if (!reading) return 'No pump within the acceptance window yet';
  if (reading.state === 'invalid') return 'No output: the signal must be longer than the pump';
  return `Removing ${sig3(reading.efficiency * 100)}% of the pump (authored depletion; no threshold or resonator gain model)`;
}

// Inspector text for a supercontinuum crystal on the last trace.
function supercontinuumStateText(reading) {
  if (!reading) return 'No pump has reached the crystal yet';
  if (reading.state === 'cw') {
    return 'No continuum: continuous-wave input is outside this pulsed bulk estimate. Set the range manually to draw one';
  }
  const medium = SC_MEDIA[reading.medium]?.label || reading.medium;
  if (reading.state === 'unsupported') {
    return `No continuum: this estimate includes reference data for ${medium} pumps from ${reading.fromNm} to ${reading.toNm} nm, `
      + `not ${nm4(reading.pumpNm)} nm. Set the range manually to draw one`;
  }
  const band = `${Math.round(reading.minNm)}–${Math.round(reading.maxNm)} nm`;
  if (reading.state === 'manual') return `Drawing ${band}, as set`;
  const source = reading.measured
    ? 'as reported for one experiment at this pump wavelength'
    : reading.summary
      ? 'from a typical span or a range the review summarises for pumps here, not a single measurement'
      : 'interpolated between reference spectra at nearby pump wavelengths, an illustration rather than a prediction';
  const red = reading.redAtLeast ? ' The red edge rests on a detector-limited measurement, so the spectrum can reach further.' : '';
  return `About ${band} from a ${nm4(reading.pumpNm)} nm pump in ${medium}, ${source}.${red}\n`
    + 'Focusing, pulse energy and duration, chirp and crystal length shift both edges and are not modelled; nor is whether the pump reaches threshold';
}

// How a mixing crystal reports what it found. The delay figure is the point
// of the two-beam modes: scanning a stage until it reads zero is how time
// zero is found on a real bench.
// How much of two beams is in the same place, where that is not all of it.
// Where the duration that a pulse has here cannot be worked out: what counts instead.
const nmList = wls => [...new Set(wls.map(nm4))].join(' nm and ');
const unknownLengthText = wls => (!wls?.length ? '' : new Set(wls.map(nm4)).size > 1
  ? `. How long the ${nmList(wls)} nm pulses are here is not known, so they are timed with the durations they left their sources with`
  : `. How long the ${nmList(wls)} nm pulse is here is not known, so it is timed with the duration it left its source with`);
const inSpaceText = reading => (reading.space < 0.995 ? `, ${sig3(reading.space * 100)}% overlap in space` : '');
export function mixStateText(reading) {
  if (!reading) return 'No light at the crystal yet';
  const alike = reading.sameCrossing ? '. Returning light mixes only with light that has crossed as often, because mixing all of it gave no stable answer' : '';
  if (reading.state === 'oneBeam') {
    return alike ? `No two eligible wavelengths are present on the same crossing${alike}`
      : 'One colour only: the crystal doubles it, and mixing needs a second wavelength here';
  }
  if (reading.state === 'blocked') {
    return `Blocked: ${reading.sampled ? 'no sampled pulse found the gates of both beams open together (their pattern is too long to count)' : `gates never let light of both beams through together${reading.fromCentres ? ', timed from the centre of each pulse' : ''}`}, so ${nm4(reading.driverWl)} + ${nm4(reading.partnerWl)} → ${nm4(reading.wl)} nm is not drawn${alike}`;
  }
  if (reading.state === 'unsettled') {
    return 'Only the second harmonics: no stable answer was found here, so mixing is left out';
  }
  if (reading.state === 'tooMany') {
    return 'Only the second harmonics: too many beams meet in the mixing crystals to work out all their pairs, so mixing is left out here';
  }
  if (reading.state === 'apart') {
    return `Only the second harmonics: the two beams do not meet, they pass ${lengthText(reading.apartMm || 0)} apart in the crystal. Bring them onto one spot, with a dichroic or a lens, and the sum frequency appears at ${nm4(reading.wl)} nm${alike || '.'}`;
  }
  if (reading.state === 'opposite') {
    return `Only the second harmonics: the two beams run against each other, which this model leaves out, as phase matching hardly ever allows it. Send both through the crystal the same way${alike || '.'}`;
  }
  const sum = `${nm4(reading.driverWl)} + ${nm4(reading.partnerWl)} nm → ${nm4(reading.wl)} nm`;
  if (reading.state === 'unmatched') {
    const why = reading.match.issue || (reading.match.switched ? 'a modulator switches the polarization of a beam here, and mixing in BBO does not follow that. ' + (reading.repRateMHz && reading.partnerRepRateMHz ? 'Put a polarizer behind the modulator: it turns the switching into a gate, which mixing follows pulse by pulse' : 'With two pulsed beams, a polarizer behind the modulator turns the switching into a gate, which mixing follows; of continuous light it knows only the average')
      : reading.match.shares.some(share => !(share > 1e-9)) ? 'both beams have to be s-polarized (90°, out of the drawing plane)' : 'it is far from phase matching at this angle');
    return `No sum frequency, ${sum}: ${why}${alike || '.'}`;
  }
  const pair = reading.dfgWl > 0 ? `${sum}, difference ${nm4(reading.dfgWl)} nm` : sum;
  if (reading.state === 'unsupported') {
    return `Timing not modelled: the two beams run at ${sig3(reading.repRateMHz)} and ${sig3(reading.partnerRepRateMHz)} MHz. Only trains at one repetition rate, or one a whole multiple of the other, are mixed here, so ${sum} is not drawn${alike || '.'}`;
  }
  if (reading.state === 'unsynchronized') {
    // The delay of the pairs it kept: other pulses may well arrive together.
    const unknown = unknownLengthText(reading.unknownLength);
    if (alike) return `Only the second harmonics: pulses on the same crossing arrive ${formatMixDelay(reading.skewNs)} apart, so they do not mix${unknown}${alike}`;
    return `Only the second harmonics: the pulses arrive ${formatMixDelay(reading.skewNs)} apart, so nothing mixes${unknown}. Match the path lengths, or scan a delay stage until the sum-frequency line appears at ${nm4(reading.wl)} nm.`;
  }
  const timing = reading.skewNs == null
    ? 'no pulse timing to match'
    : `${formatMixDelay(reading.skewNs)} apart, ${sig3(reading.overlap * 100)}% temporal overlap${coincidenceText(reading)}`;
  const others = reading.alsoPairs > 0
    ? `; ${reading.alsoPairs} more pair${reading.alsoPairs > 1 ? 's' : ''} at this crystal` : '';
  return `${pair}, ${timing}${inSpaceText(reading)}${matchText(reading)}${others}${unknownLengthText(reading.unknownLength)}${alike}`;
}

// What a specimen's two-beam signals found about arrival timing, in the same
// terms the crystal uses. A signal that is silent because of timing should say
// so on the canvas rather than leaving an empty detector to interpret.
// The same thing as a permanent readout rather than a one-off message: a
// picosecond of arrival difference is about 0.3 mm of path, far below anything
// the drawing can show, so the number has to be somewhere you can watch while
// you move a delay stage.
export function specimenTimingReadout(reading) {
  // No reading means nothing was timed -- which is not the same as no signal:
  // a channel with the overlap requirement switched off still draws its
  // schematic two-beam signal, it just is not checked.
  if (!reading) return 'No two-beam timing measured yet';
  if (reading.state === 'ignored') {
    return `${nm4(reading.driverWl)} + ${nm4(reading.partnerWl)} nm: overlap in time not required, so arrival timing is not checked${inSpaceText(reading)}`;
  }
  if (reading.state === 'oneBeam') return 'One colour only: a second wavelength is needed for CARS, Raman transfer or sum frequency';
  const pair = `${nm4(reading.driverWl)} + ${nm4(reading.partnerWl)} nm`;
  if (reading.state === 'apart') return `${pair}: the beams do not meet, they pass ${lengthText(reading.apartMm || 0)} apart`;
  if (reading.state === 'opposite') return `${pair}: the beams run against each other, which this model leaves out`;
  if (reading.state === 'blocked') return `${pair}: a modulator is closed whenever pulses of both would meet`;
  if (reading.state === 'unsupported') {
    return `${pair} at ${sig3(reading.repRateMHz)} and ${sig3(reading.partnerRepRateMHz)} MHz — timing not modelled between rates that are not one a whole multiple of the other`;
  }
  const pathMm = (reading.skewNs || 0) * 299.792458;
  // Below a femtosecond is matched, not a number worth printing: paths that
  // cancel algebraically still leave floating-point dust behind.
  const apart = reading.skewNs > 1e-6
    ? `${formatMixDelay(reading.skewNs)} apart (${sig3(pathMm)} mm of path)`
    : 'arriving together';
  return `${pair}: ${apart}, ${sig3(reading.overlap * 100)}% temporal overlap${inSpaceText(reading)}${coincidenceText(reading)}${unknownLengthText(reading.unknownLength)}`;
}

// Between trains at f and f/n, which pulses meet: every n-th of the faster.
function coincidenceText(reading) {
  if (!(reading?.ratio >= 2)) return '';
  const fast = Math.max(reading.repRateMHz, reading.partnerRepRateMHz), slow = Math.min(reading.repRateMHz, reading.partnerRepRateMHz);
  const n = reading.ratio, tens = n % 100, unit = n % 10;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : unit === 1 ? 'st' : unit === 2 ? 'nd' : unit === 3 ? 'rd' : 'th';
  const nth = n === 2 ? 'second' : n === 3 ? 'third' : `${n.toLocaleString('en-US')}${suffix}`;
  return `; the ${sig3(slow)} MHz pulses meet every ${nth} pulse of the ${sig3(fast)} MHz train`;
}

// Each beam that focuses inside a specimen's active layer: its wavelength,
// how far into the layer from the face it enters by, and its Rayleigh range. Null when no beam
// focuses inside -- a wide-field, collimated or speckle beam, or a focus
// elsewhere -- so the inspector shows nothing.
const lengthText = mm => (Math.abs(mm) < 1 ? `${sig3(mm * 1000)} µm` : `${sig3(mm)} mm`);
export function specimenFocusReadout(readings) {
  const inside = (Array.isArray(readings) ? readings : []).filter(r => r?.ok && r.inside);
  if (!inside.length) return null;
  return inside.map(r => `${nm4(r.wl)} nm: ${lengthText(Math.max(0, r.depthMm))} into the active layer · zR ${lengthText(r.zRMm)}`).join('; ');
}

// The coherent Raman readout: the two beams as they reach the specimen, the
// Raman shift they drive and the spectral resolution of that excitation, with
// the condition Eq. (5) of Mohseni et al. holds under (see coherent-raman.js).
// Read for the specimen's own coherent Raman channel, whose pair it is.
const ramanReadingOf = (p, el) => (el ? specimenRamanReading(el.id, (p.channels || []).find(channel => channel.kind === 'cars' || channel.kind === 'srs')) : null);
export function specimenRamanReadout(reading) {
  if (!reading) return 'No beams reach the specimen yet';
  if (reading.state === 'oneColour') {
    return `One colour only (${nm4(reading.wl)} nm): coherent Raman needs a pump and a longer-wavelength Stokes beam`;
  }
  if (reading.state === 'unsynchronized') {
    return `Pump ${nm4(reading.pump.wl)} nm and Stokes ${nm4(reading.stokes.wl)} nm arrive ${formatMixDelay(reading.skewNs)} apart, so nothing is excited`;
  }
  if (reading.state === 'unsupported') {
    return `Pump ${nm4(reading.pump.wl)} nm and Stokes ${nm4(reading.stokes.wl)} nm: nothing is drawn, as rates of ${sig3(reading.repRateMHz)} and ${sig3(reading.partnerRepRateMHz)} MHz are not modelled together`;
  }
  if (reading.state === 'blocked') {
    return `Pump ${nm4(reading.pump.wl)} nm and Stokes ${nm4(reading.stokes.wl)} nm: a modulator is closed whenever pulses of both would meet, so nothing is excited`;
  }
  if (reading.state === 'opposite') {
    return `Pump ${nm4(reading.pump.wl)} nm and Stokes ${nm4(reading.stokes.wl)} nm run against each other, so no CARS is made: this model leaves it out, as phase matching hardly ever allows it`;
  }
  if (reading.state === 'apart') {
    return `Pump ${nm4(reading.pump.wl)} nm and Stokes ${nm4(reading.stokes.wl)} nm do not meet: they pass ${lengthText(reading.apartMm || 0)} apart, so nothing is excited`;
  }
  const beam = (name, b) => [`${name} ${nm4(b.wl)} nm`,
    b.bwNm > 0 ? `${sig3(b.bwNm)} nm FWHM` : null,
    b.pulsed ? (b.durationFs ? `${formatFs(b.durationFs)} here` : null) : 'continuous'].filter(Boolean).join(', ');
  const beams = `${beam('Pump', reading.pump)}; ${beam('Stokes', reading.stokes)}`;
  const cm = x => (Number.isFinite(x) ? x.toFixed(1) : '—');
  // A delay between chirped pulses pairs other colours than the carriers:
  // the spectral-focusing scan, said when it moves the shift visibly.
  const late = reading.delayFs > 0 ? 'after' : 'before';
  const delay = Number.isFinite(reading.delayFs) ? `the Stokes arriving ${formatFs(Math.abs(reading.delayFs))} ${late} the pump` : '';
  const shift = reading.delayShift === 'computed' && Math.abs(reading.shiftCm - reading.carrierShiftCm) >= 0.05
    ? `${cm(reading.shiftCm)} cm⁻¹ probed (${cm(reading.carrierShiftCm)} cm⁻¹ between the carriers, moved by ${delay})`
    : reading.delayShift === 'unknownPhase'
      ? `${cm(reading.carrierShiftCm)} cm⁻¹ between the carriers (with ${delay}, the shift actually probed is not computed: the pulses' spectral phase is not known here)`
      : `${cm(reading.shiftCm)} cm⁻¹ probed`;
  const extra = reading.colours > 2
    ? ` (${reading.colours} colours on the spot: read for the pair that makes the signal)` : '';
  if (reading.state === 'continuous') {
    return `${beams} → ${shift}; resolution not estimated: it is set by the pulse durations, and a beam here is continuous${extra}`;
  }
  if (reading.state === 'durationUnknown') {
    return `${beams} → ${shift}; resolution not estimated: ${reading.issue || 'a pulse duration is not known here'}${extra}`;
  }
  // A filtered spectrum is treated as a Gaussian pulse of its own duration:
  // an estimate, marked here and explained in the readout's pop-up.
  const res = `${reading.estimate ? '≈ ' : ''}${sig3(reading.resolutionCm)} cm⁻¹`;
  const estimated = reading.estimate ? ', a Gaussian-pulse estimate' : '';
  const resolution = reading.phase === 'transformLimited' ? `${res} resolution (transform-limited pulses${estimated})`
    : reading.phase === 'equalChirp' ? `${res} resolution (equally chirped pulses, as in spectral focusing${estimated})`
      : reading.phase === 'chirpNegligible' ? `${res} resolution (the pulses are chirped differently, too little to change it${estimated})`
      : reading.phase === 'chirpMismatch'
        ? `at least ${res} resolution${estimated}: the pulses are chirped differently, which broadens it further`
        : `${res} resolution if the pulses are transform-limited or equally chirped (their spectral phase is not known here${estimated})`;
  return `${beams} → ${shift}, ${resolution}${extra}`;
}

// What the coherent Raman readout's pop-up says: why a resolution read from a
// pulse that is not a Gaussian is an estimate. Null when nothing needs it.
const NOT_GAUSSIAN = {
  reshaped: 'its spectrum was reshaped upstream, by a filter or an amplifier\u2019s gain',
  sech2: 'it is a sech\u00b2 pulse',
  computed: 'its envelope is computed numerically',
};
export function specimenRamanPopup(reading) {
  if (reading?.state !== 'resolved' || !reading.estimate) return null;
  const beams = [['pump', reading.pump], ['Stokes', reading.stokes]].filter(([, b]) => NOT_GAUSSIAN[b.shape]);
  const why = beams.map(([name, b]) => `The ${name} is not a Gaussian: ${NOT_GAUSSIAN[b.shape]}.`).join(' ');
  const reshaped = beams.some(([, b]) => b.shape === 'reshaped')
    ? ' A reshaped spectrum\u2019s duration is computed from the band that survived, with the chirp the source gave it and the dispersion of the path.' : '';
  const delay = reading.delayShift === 'computed' ? '; so does the shift a delay between chirped pulses gives' : '';
  return `Estimate. ${why}${reshaped} The resolution formula (Mohseni et al., Eq. 5) is written for Gaussian pulses, `
    + `and treats each pulse as a Gaussian in time of its duration here${delay}. `
    + 'The true excitation profile can differ by tens of percent: wider for a flat-topped band, about 12 % narrower for two sech\u00b2 pulses.';
}

export function specimenTimingText(reading) {
  if (!reading) return null;
  const what = reading.kind === 'srs' ? 'Stimulated Raman'
    : reading.kind === 'cars' ? 'CARS'
      : 'Sum frequency';
  if (reading.state === 'unsupported') {
    return `${what} timing not modelled: the two beams run at ${sig3(reading.repRateMHz)} and ${sig3(reading.partnerRepRateMHz)} MHz. Only trains at one repetition rate, or one a whole multiple of the other, are mixed here.`;
  }
  if (reading.state === 'apart') {
    return `${what} needs both beams on one spot: they pass ${lengthText(reading.apartMm || 0)} apart at the specimen. Bring them together, with a dichroic or a lens.`;
  }
  if (reading.state === 'opposite') {
    return `${what} needs both beams to run the same way: they run against each other here, which this model leaves out, as phase matching hardly ever allows it.`;
  }
  if (reading.state === 'blocked') {
    return `${what} needs pulses of both beams: a modulator on the way is closed whenever they would meet. Change its phase, its duty cycle or its frequency.`;
  }
  if (reading.state === 'unsynchronized') {
    const pathMm = reading.skewNs * 299.792458;
    return `${what} needs both pulses at the specimen: they arrive ${formatMixDelay(reading.skewNs)} apart (${sig3(pathMm)} mm of path). Match the arms, or add a delay line.`;
  }
  return null;
}

function formatMixDelay(skewNs) {
  if (!(skewNs > 0)) return '0 fs';
  const fs = skewNs * 1e6;
  if (fs >= 1e6) return `${sig3(fs / 1e6)} ns`;
  if (fs >= 1e3) return `${sig3(fs / 1e3)} ps`;
  return `${sig3(fs)} fs`;
}

function formatOpoDuration(fs) {
  if (!(fs > 0)) return '—';
  if (fs >= 1e6) return `${sig3(fs / 1e6)} ns`;
  if (fs >= 1e3) return `${sig3(fs / 1e3)} ps`;
  return `${sig3(fs)} fs`;
}

function opoWaveText(name, wave, pulse) {
  const width = wave.bw > 0
    ? `${name} bandwidth ${sig3(wave.bw)} nm (${sig3(wave.widthCm)} cm⁻¹)`
    : `${name} bandwidth 0 nm (single frequency)`;
  if (!pulse) return width;
  if (pulse.durationUnknown) return `${width}\n${name} duration — (the pump's is unavailable)`;
  const note = pulse.spectralPhase === 'positiveChirp' ? 'chirped'
    : pulse.durationRaisedToLimit ? 'raised to the transform limit; the set duration is shorter'
      : pulse.transformLimited ? 'transform limited'
        : pulse.transformLimitUnavailable || !(wave.bw > 0) ? 'spectral phase unknown: a zero bandwidth has no transform limit'
          : 'spectral phase unknown';
  return `${width}\n${name} duration ${formatOpoDuration(pulse.outputDurationFs ?? pulse.pulseWidthFs)} (${note})`;
}

function opoWidthsText(reading) {
  const waves = reading?.waves;
  if (!waves) return '—';
  const pulses = reading.pulses || {};
  if (waves.merged) return opoWaveText('Degenerate output', waves.merged, pulses.merged);
  return `${opoWaveText('Signal', waves.signal, pulses.signal)}\n${opoWaveText('Idler', waves.idler, pulses.idler)}`;
}

// ---- Integrated OPO element ----
// A laser-style box: the pump enters a rear aperture, the signal leaves the
// front on the body axis and the idler leaves a second front port a fixed
// distance below it. The geometry is a packaging convention for this
// workbench, not the layout of any particular instrument.
const OPO_BODY_W = 92;
// Pump light within this angle of the body axis is accepted. A fixed
// geometric rule, not a calculation of mode matching or coupling efficiency.
export const OPO_ACCEPTANCE_DEG = 20;
const opoApertureMm = p => Math.min(30, Math.max(1, Number(p?.aperture) || 6));
// Output beam diameters; 0 draws that output as a single line.
export const opoBeamMm = (p, role) => Math.min(30, Math.max(0, Number(role === 'idler' ? p?.idlerBeamMm : p?.signalBeamMm) || 0));
// The idler port sits far enough below the signal port that the two output
// beams never overlap, and the body is tall enough to hold the input aperture
// and both ports whole.
const opoIdlerOffset = p => Math.max(14, opoBeamMm(p, 'signal') / 2 + opoBeamMm(p, 'idler') / 2 + 6);
// The input aperture always sets a minimum height, so the resize handle that
// drags it visibly resizes the box.
const opoBodyH = p => 2 * Math.max(
  opoIdlerOffset(p) + opoBeamMm(p, 'idler') / 2 + 6,
  opoApertureMm(p) / 2 + 17,
);

// Where the element sends each output, in its own coordinates.
export function opoPortLocal(role, params) {
  return { x: OPO_BODY_W / 2 + 6, y: role === 'idler' ? opoIdlerOffset(params) : 0 };
}

function opoTuningText(p) {
  const mode = p.tuneMode || 'fixed';
  if (mode === 'sweep') {
    return `Sweeping the signal ${nm4(Number(p.sweepMinNm))}–${nm4(Number(p.sweepMaxNm))} nm and back every ${sig3(Number(p.sweepPeriodS))} s`;
  }
  if (mode === 'steps') {
    const { values, ignored } = parseWavelengthList(p.stepList);
    if (!values.length) return 'No valid tuning program: list at least one signal wavelength in nm';
    const skipped = ignored ? ` · ${ignored} entr${ignored === 1 ? 'y' : 'ies'} not a wavelength, ignored` : '';
    return `Stepping through ${values.map(nm4).join(', ')} nm, ${sig3(Number(p.stepDwellS))} s each${skipped}`;
  }
  return `Fixed at ${nm4(Number(p.signalWl))} nm`;
}

function opoElementStateText(reading, p) {
  if (!reading) return 'No pump has reached the input aperture yet';
  const step = Number.isInteger(reading.tuning?.index)
    ? `step ${reading.tuning.index + 1} of ${reading.tuning.count}, ` : '';
  // A setpoint only: this line is used where nothing was generated.
  const now = Number.isFinite(reading.signalWl) ? ` (${step}signal set to ${nm4(reading.signalWl)} nm)` : '';
  switch (reading.state) {
    case 'rejected':
      return `No output: the pump arrives ${sig3(reading.angleDeg)}° off the input axis, outside the ±${OPO_ACCEPTANCE_DEG}° the input accepts`;
    case 'noProgram':
      return 'No output: the tuning program has no valid signal wavelength';
    case 'badParams':
      return 'No output: the pump and signal wavelengths must be positive numbers';
    case 'invalid':
      return `No output: the signal must be longer than the ${Number.isFinite(reading.pumpNm) ? `${nm4(reading.pumpNm)} nm ` : ''}pump${now}`;
    case 'converting': {
      if (!(reading.efficiency > 0)) return `Pump accepted, but pump depletion is 0, so nothing is generated${now}`;
      const waves = reading.waves;
      const out = waves?.merged || waves?.degenerate
        ? `Pump ${nm4(reading.pumpNm)} nm → degenerate: signal and idler at ${nm4(waves.signal.wl)} nm, both from the signal port`
        : `Pump ${nm4(reading.pumpNm)} nm → signal ${nm4(waves.signal.wl)} nm · idler ${nm4(waves.idler.wl)} nm${p.outputIdler === false ? ' (idler port off)' : ''}`;
      return `${step ? `${step[0].toUpperCase()}${step.slice(1, -2)}: ` : ''}${out}\n`
        + `Removing ${sig3(reading.efficiency * 100)}% of the pump (authored depletion; no threshold or resonator gain model). `
        + 'The unconverted pump is discarded inside the box';
    }
    default:
      return '—';
  }
}

// ---- Integrated OPA element ----
// A packaged, seeded optical parametric amplifier: the pump and the seed
// enter two rear ports, and what is left of the pump, the idler and the
// amplified signal leave three front ports parallel to the body axis. Each
// input continues at its own height -- the residual pump opposite the pump
// port, the signal opposite the seed port -- with the idler between them, so
// a setup can be aligned straight through the box. The settings are
// the ones a data sheet quotes (tuned wavelength, gain bandwidth, small-signal
// gain, conversion limit); sketch/js/opa.js maps them onto the reviewed
// parametric core. The port layout is a convention of this workbench.
const OPA_BODY_W = 112;
export const OPA_ACCEPTANCE_DEG = 20;
const opaApertureMm = p => Math.min(20, Math.max(1, Number(p?.aperture) || 6));
export const opaBeamMm = p => Math.min(20, Math.max(0, Number(p?.outputBeamMm) || 0));
// Rear ports (pump above, seed below) and front ports (pump above, idler on
// the axis, signal below) sit far enough apart that no two beams overlap.
const opaPortOffset = p => Math.max(18, opaApertureMm(p) / 2 + 6, opaBeamMm(p) + 6);
const opaBodyH = p => 2 * (opaPortOffset(p) + Math.max(opaApertureMm(p), opaBeamMm(p)) / 2 + 7);
export function opaPortLocal(role, params) {
  const off = opaPortOffset(params);
  const x = OPA_BODY_W / 2;
  if (role === 'pumpIn') return { x: -x, y: -off };
  if (role === 'seedIn') return { x: -x, y: off };
  if (role === 'pump') return { x: x + 6, y: -off };
  if (role === 'idler') return { x: x + 6, y: 0 };
  return { x: x + 6, y: off };
}

const fmtW = w => (w >= 1 ? `${sig3(w)} W` : w >= 1e-3 ? `${sig3(w * 1e3)} mW` : w >= 1e-6 ? `${sig3(w * 1e6)} µW` : `${w.toExponential(2)} W`);
const fmtGain = g => (g >= 1e4 ? `${g.toExponential(2).replace('e+', ' × 10^')}` : `${sig3(g)}`);
const dB = g => `${sig3(10 * Math.log10(g))} dB`;

function opaStateText(plan, p) {
  const notes = [opaStateCore(plan, p)];
  if (plan?.loopInput) notes.push('Light this OPA already amplified comes back to one of its ports: it is stopped there, not amplified again (a feedback loop is not modelled)');
  if (plan?.unplannedInput) notes.push('Light not traced to this port while the bench was planned (for instance re-emitted by a fiber) reaches it: it passes through unamplified');
  if (plan?.cascadeUnresolved) notes.push(`The cascade was still changing after ${MAX_OPA_STAGES} planned stages: this stage and the ones after it may be incomplete`);
  return notes.join('\n');
}

function opaStateCore(plan, p) {
  const settings = opaSettings(p);
  const tuned = `Tuned to ${nm4(settings.signalWl)} nm · gain band ${sig3(settings.gainBandwidthNm)} nm FWHM · peak small-signal gain ${sig3(settings.smallSignalGainDb)} dB`;
  if (!plan) return `${tuned}\nNo light has reached the input ports yet`;
  const pumpLine = Number.isFinite(plan.pumpWl) ? `Pump ${nm4(plan.pumpWl)} nm` : '';
  switch (plan.state) {
    case 'idle': return `${tuned}\nNo light at the input ports`;
    case 'noPump': return `${tuned}\nNo pump: a seed arrives but nothing reaches the pump port, so there is no gain`;
    case 'multiplePumps': return `${tuned}\nMore than one beam reaches the pump port: this element amplifies with one pump only, so nothing is converted`;
    case 'tunedBelowPump': return `${tuned}\nThe tuned signal wavelength must be longer than the ${nm4(plan.pumpWl)} nm pump`;
    case 'noSeed': return `${tuned}\n${pumpLine}${Number.isFinite(plan.tunedIdlerWl) ? ` · idler would be ${nm4(plan.tunedIdlerWl)} nm` : ''}\nNo seed: nothing to amplify (parametric noise is not modelled). The pump passes through`;
    case 'uncalibrated': return `${tuned}\nThe pump and seed sources need an average-power setting: the gain moves watts from one to the other`;
    case 'pumpDurationUnavailable': return `${tuned}\n${pumpLine}: its pulse duration at this port cannot be stated (${plan.durationIssue}), so nothing is amplified`;
    default: break;
  }
  const lines = [tuned, `${pumpLine}${plan.pumpInW > 0 ? ` · ${fmtW(plan.pumpInW)} in, ${fmtW(plan.pumpOutW)} out (${sig3(plan.conversion * 100)} % converted)` : ''}`];
  for (const seed of plan.seeds) {
    const head = `Seed ${nm4(seed.wl)} nm · ${fmtW(seed.seedW)}`;
    if (seed.state === 'amplifying') {
      lines.push(`${head} → signal ${nm4(seed.signal.wl)} nm · ${fmtW(seed.seedW + seed.gainW)} (gain ${fmtGain(seed.achievedGain)}, ${dB(seed.achievedGain)}, pulse-averaged)`
        + ` · idler ${nm4(seed.idler.wl)} nm · ${fmtW(seed.idlerW)}${seed.saturated ? ' · limited by the pump (depletion limit)' : ''}${seed.lowOverlap ? ' · pulses barely overlap' : ''}${seed.space < 0.995 ? ` · ${sig3(seed.space * 100)}% relative overlap with the pump` : ''}`);
      // A stretched seed: each wavelength meets the pump at its own time.
      if (seed.chirp && Math.abs(seed.chirp.gddFs2) >= 1 && seed.arrivingPulse) {
        lines.push(`  Chirped seed, ${formatFs(seed.arrivingPulse.pulseWidthFs)} here (${formatGdd(seed.chirp.gddFs2)} fs²): amplified band ${sig3(seed.signal.bw)} nm FWHM`
          + (seed.phaseKept ? ', keeping the seed\'s chirp for a compressor'
            : seed.gateBandRatio > MAX_GATE_BANDWIDTH_RATIO
              ? ` · the pump's gain window (${formatFs(seed.gainWindowFs)}) gates it too fast for this spectral picture: the signal's spectral phase is not modelled`
              : seed.achievedGain < MIN_PHASE_KEPT_GAIN
                ? ` · below ${fmtGain(MIN_PHASE_KEPT_GAIN)} gain the output is seed and gain together: the signal's spectral phase is not modelled`
                : !seed.centred
                  ? ' · the pump amplifies the seed\'s wing, off its spectral centre: the signal\'s spectral phase is not modelled'
                  : ' · the amplified band is narrower than the spectral slicing resolves: the signal\'s spectral phase is not modelled'));
      }
    } else {
      const why = {
        outsideBand: `outside the gain band around ${nm4(settings.signalWl)} nm: passes through unamplified`,
        seedBelowPump: 'shorter than the pump: no idler is possible, passes through',
        apart: `misses the pump by ${lengthText(seed.apartMm || 0)} inside: centre both beams on their ports, straight in`,
        unsynchronized: 'never meets the pump pulse: adjust the delay',
        repetitionUnsupported: 'pump and seed must share one repetition rate',
        degenerateUnsupported: 'at exactly twice the pump wavelength (degenerate, phase-sensitive): not modelled',
        doubleSeedUnsupported: 'another seed sits at its idler wavelength: not modelled',
        durationUnsupported: 'a pulse duration is unknown: not modelled',
        durationUnavailable: `its pulse duration at this port cannot be stated (${seed.durationIssue}): passes through unamplified`,
        spectrumUnsupported: 'its spectrum was reshaped upstream (a filtered continuum): not modelled, passes through unamplified',
        gatesUnsupported: 'the beam is modulated (gated): not modelled',
        tooManySeeds: 'too many seed beams share this stage (a long cascade) for the spectral slicing: not modelled, passes through unamplified',
      }[seed.state] || 'no gain at these settings';
      lines.push(`${head}: ${why}`);
    }
  }
  return lines.join('\n');
}

// How far an uncaught point-source ray is drawn, the capture range a point
// source had before the range became a parameter (1.5x the glow), and the
// longest range a user may set.
const POINT_SOURCE_GLOW_MM = 110;
const POINT_SOURCE_MAX_RAYS = 4096;
const POINT_SOURCE_LEGACY_CAPTURE_MM = 165;
const POINT_SOURCE_MAX_CAPTURE_MM = 100000;

// Human eye (reduced, in air): focal-length range and the 60 D default.
export const EYE_MIN_FOCUS_MM = 12;
export const EYE_MAX_FOCUS_MM = 40;
export const EYE_DEFAULT_LENGTH_MM = 16.7;
// 0.8 x 15 mm = 12 mm: the largest pupil fits inside the shortest eye's front wall.
export const EYE_MIN_LENGTH_MM = 15;
export const EYE_MAX_PUPIL_MM = 12;

export function eyePowerD(params) {
  const f = Number(params?.focus);
  return Number.isFinite(f) && f > 0 ? 1000 / f : NaN;
}

// The spectacle correction, at the eye's lens, that would focus distant
// light on this retina: negative for a too-strong (myopic) eye, positive for
// a too-weak (hyperopic) one.
export function eyeRefractionD(params) {
  const length = Number(params?.diameter);
  const power = eyePowerD(params);
  if (!(length > 0) || !Number.isFinite(power)) return NaN;
  return 1000 / length - power;
}

function eyeRefractionLabel(params) {
  const error = eyeRefractionD(params);
  if (!Number.isFinite(error)) return '—';
  if (Math.abs(error) < 0.125) return '0.00 D (emmetropic)';
  const sign = error > 0 ? '+' : '−';
  return `${sign}${Math.abs(error).toFixed(2)} D (${error > 0 ? 'hyperopic' : 'myopic'})`;
}

// The two measuring annotations share their geometry, handles, auto clamp,
// label and drawing (ruler.js); each entry lists only its own settings and
// passes its mode in, so neither can drift from the other.
const MEASURING_CLAMP = [
  { key: 'autoClamp', label: 'Auto clamp to components and beams', type: 'checkbox', def: true },
];
const MEASURING_LABEL = [
  { key: 'text', label: 'Label · Markdown, $LaTeX$, {value} = measurement', type: 'text', def: '{value}' },
  { key: 'decimals', label: 'Decimal places', type: 'number', min: 0, max: 3, step: 1, def: 1 },
];
const MEASURING_STYLE = [
  { key: 'fontSize', label: 'Label size (pt)', type: 'number', min: 6, max: 72, step: 1, def: 12 },
  { key: 'width', label: 'Line width', type: 'number', min: 0.25, max: 8, step: 0.25, def: 1.2 },
  { key: 'fill', label: 'Color', type: 'color', def: '#334155' },
];

function measuringEntry({ label, aliases, params, directHint, hint, icon }) {
  const moded = el => ({ ...el, params: rulerModeParams(el) });
  const bounds = el => rulerLocalBounds(rulerModeParams(el), el.rot);
  return {
    label, category: 'Annotations', aliases, params, directHint,
    noLabel: true,
    paramsTitle: 'Measurement and label',
    size: { w: 100, h: 20 },
    size_: el => {
      const b = bounds(el);
      return { w: b.x1 - b.x0, h: b.y1 - b.y0 };
    },
    boxAnchor(el) {
      const b = bounds(el);
      return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
    },
    editPoints: {
      get: el => rulerPoints(rulerModeParams(el)),
      candidate: (el, index, local) => rulerEditCandidate(moded(el), index, local),
      // The canvas hands the whole drag over: what to clamp onto, the grid,
      // Shift and Alt (see rulerHandleDrag).
      dragTo: (el, index, pointer, ctx) => rulerHandleDrag(moded(el), index, pointer, ctx),
      status: el => `${label.toLowerCase()} ${rulerValueText({ ...rulerModeParams(el), decimals: 2 })}`,
      hint,
    },
    hitTest(el, point, tolerance) { return rulerHitTest(rulerModeParams(el), point, tolerance, el.rot); },
    svg(el) { return rulerSVG(rulerModeParams(el), { rot: el.rot }); },
    iconSVG(el) {
      return rulerSVG({ ...rulerModeParams(el), text: '', width: 1.4, fill: '#334155', ...icon });
    },
    surfaces: () => [],
  };
}

export const registry = {

  // ---------------- Sources ----------------
  cwlaser: {
    label: 'CW Laser', category: 'Sources', paletteOrder: 0, size: { w: 104, h: 38 },
    aliases: ['laser', 'continuous wave laser', 'cw laser', 'diode laser', 'helium neon', 'he-ne', 'HeNe', 'CW', 'DPSS', 'laser diode'],
    snapPt: { x: 52, y: 0 }, // beam exit aperture
    ...laserHousingGeometry,
    params: [
      P.wavelength,
      { key: 'avgPowerW', label: 'Average power (W)', type: 'number', min: 0, max: 1000, step: 0.001, def: 0.1 },
      ...beamShapeParams(3),
      POL_PARAM,
      // Temporal coherence, as a length rather than a linewidth, because the
      // length is what an interferometer actually shows: two arms only make
      // fringes while their path difference stays inside it. 0 keeps the
      // idealized source that interferes at any delay.
      //
      // This is deliberately a coherence property alone. The ray still
      // carries zero spectral width, so colour, filters and the spectrometer
      // are untouched -- see the readout below for the linewidth it implies.
      { key: 'coherenceLengthMm', label: 'Coherence length (mm)', type: 'number', min: 0, max: 100000, step: 0.01, def: 0 },
      {
        key: 'coherenceLinewidth', label: 'Implied linewidth', type: 'readout',
        readout: params => {
          const lc = Number(params.coherenceLengthMm);
          if (!Number.isFinite(lc) || lc <= 0) return 'Ideal — interferes at any path difference';
          const nm = linewidthForCoherenceLengthNm(lc, params.wavelength);
          return `${nm < 0.01 ? nm.toExponential(2) : nm.toPrecision(3)} nm`;
        },
      },
      P.autoColor, P.color,
      pinnedParam('temporalMode', 'cw'),
      ...laserHousingParams('#3a3f46', '#22252a'),
      ...gaussianBeamParams('cwlaser'),
    ],
    svg(el) {
      const ap = laserAperture(el);
      return laserHousingSVG(el, ink =>
        `<text x="0" y="0" ${isFlipped(el) ? 'transform="rotate(180)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" letter-spacing="1.2" fill="${ink}">CW LASER</text>`) +
        `<rect x="46" y="${-ap}" width="5" height="${2 * ap}" fill="#666" stroke="#444" stroke-width="1"/>`;
    },
    source: laserSource,
  },

  pulsedlaser: {
    label: 'Pulsed Laser', category: 'Sources', paletteOrder: 1, size: { w: 104, h: 38 },
    aliases: ['pulsed laser', 'ultrafast laser', 'femtosecond laser', 'mode-locked laser', 'fs laser', 'ti:sapphire', 'Ti:Sa', 'ultrashort laser', 'picosecond laser', 'ps laser', 'oscillator'],
    snapPt: { x: 52, y: 0 },
    ...laserHousingGeometry,
    params: [
      P.wavelength,
      { key: 'avgPowerW', label: 'Average power (W)', type: 'number', min: 0, max: 1000, step: 0.001, def: 0.1 },
      ...beamShapeParams(3),
      ...pulseTrainParams(),
      // Two ways to author a pulse. Transform-limited: the duration and shape,
      // with the bandwidth they imply shown beneath. Chirped: the bandwidth,
      // a quadratic chirp's sign and its GDD, with the transform-limited and
      // emitted durations shown beneath -- so the duration is always derived
      // and can never fall below the limit the bandwidth sets. The laser
      // offers no "phase unknown": that is a simplification of authoring,
      // not a claim that every real laser has a known quadratic phase.
      { key: 'transformLimited', label: 'Transform-limited pulses', type: 'checkbox', def: true },
      { key: 'pulseWidthFs', label: 'Pulse duration (fs)', type: 'number', min: 1, max: 1000000000, step: 10, def: 150,
        show: p => p.transformLimited !== false },
      {
        // The envelope shape matters either way: it sets the time–bandwidth
        // constant, and the peak-power shape factor.
        key: 'pulseShape', label: 'Pulse shape', type: 'select', def: 'gauss',
        options: [['gauss', 'Gaussian'], ['sech2', 'Sech²']],
      },
      {
        key: 'bandwidthTL', label: 'Bandwidth (nm)', type: 'readout',
        readout: p => String(Number(transformLimitedBandwidthNm(p.pulseWidthFs, p.wavelength, p.pulseShape).toPrecision(4))),
        show: p => p.transformLimited !== false,
      },
      {
        key: 'bandwidth', label: 'Bandwidth (nm)', type: 'number',
        min: MIN_BANDWIDTH_NM, max: MAX_BANDWIDTH_NM, step: 0.5, def: 5,
        show: p => p.transformLimited === false,
      },
      {
        key: 'durationTL', label: 'Transform-limited duration', type: 'readout',
        readout: p => formatFs(authoredPulseTiming(p).transformLimitFs),
        show: p => p.transformLimited === false,
      },
      {
        key: 'inputChirp', label: 'Chirp', type: 'select', def: 'positive',
        options: [['positive', 'Positively chirped (quadratic)'], ['negative', 'Negatively chirped (quadratic)']],
        show: p => p.transformLimited === false,
      },
      {
        key: 'chirpGddFs2', label: 'Chirp GDD (fs²)', type: 'number', min: 0, max: MAX_SOURCE_GDD_FS2, step: 100, def: 0,
        show: p => p.transformLimited === false,
      },
      {
        key: 'durationChirped', label: 'Pulse duration', type: 'readout',
        readout: p => formatFs(authoredPulseTiming(p).durationFs),
        show: p => p.transformLimited === false,
      },
      POL_PARAM,
      P.autoColor, P.color,
      { key: 'pulseEnergy', label: 'Pulse energy', type: 'readout', readout: p => formatEnergy(pulseEnergyJ(p)) },
      {
        key: 'peakPower', label: 'Peak power', type: 'readout',
        readout: p => {
          const text = formatPower(peakPowerW(p));
          const estimate = p.transformLimited === false && p.pulseShape === 'sech2' && Number(p.chirpGddFs2) > 0;
          return estimate ? `≈ ${text} (estimate)` : text;
        },
      },
      SHOW_PULSE_PARAM,
      pinnedParam('temporalMode', 'pulsed'),
      ...gaussianBeamParams('pulsedlaser'),
      // Drawn in Label & appearance; the Interference panel stays last.
      ...laserHousingParams('#3a3f46', '#22252a'),
      ...pulsedInterferenceParams('pulsedlaser'),
    ],
    svg(el) {
      const ap = laserAperture(el);
      return laserHousingSVG(el, ink =>
        `<text x="0" y="-3" ${isFlipped(el) ? 'transform="rotate(180)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" letter-spacing="1.5" fill="${ink}">LASER</text>` +
        `<g stroke="#8fd3ff" stroke-width="1.2" opacity="0.95"><path d="M -17,8 L -12,8 L -10,3 L -8,11 L -6,8 L -1,8"/><path d="M 3,8 L 8,8 L 10,3 L 12,11 L 14,8 L 19,8"/></g>`) +
        `<rect x="46" y="${-ap}" width="5" height="${2 * ap}" fill="#666" stroke="#444" stroke-width="1"/>`;
    },
    source: laserSource,
  },

  // Unified replacement for the old LED + Light source: one isotropic point
  // emitter. A ray with a lens, a mirror or a fiber tip ahead of it within
  // the source's capture range is ordinary light; any other ray is drawn as a
  // glow fading within ~110 mm, which keeps 360° emission from flooding the
  // canvas. The range is a drawing convention the user sets, not attenuation.
  pointsource: {
    label: 'Point source', category: 'Sources', paletteOrder: 3, size: { w: 30, h: 30 },
    aliases: ['led', 'lamp', 'light source', 'bulb', 'isotropic source', 'point emitter'],
    size_: el => ({ w: 30 * (el.params.displayScale || 1), h: 30 * (el.params.displayScale || 1) }),
    params: [
      { key: 'displayScale', label: 'Display scale', type: 'number', min: 0.5, max: 2.5, step: 0.1, def: 1 },
      // The same emitter, wearing one of two hats. A discharge lamp is
      // geometrically a point source -- isotropic, incoherent, caught the
      // same way -- and differs only in emitting a fixed set of lines instead
      // of a wavelength you type, so it is a mode here rather than an element
      // of its own.
      {
        key: 'sourceKind', label: 'Source', type: 'select', def: 'point',
        options: [['point', 'Point emitter'], ['lamp', 'Gas discharge lamp']],
      },
      { ...P.wavelength, show: p => (p.sourceKind || 'point') !== 'lamp' },
      { key: 'bwMode', label: 'Spectrum', type: 'select', def: 'mono', options: [['mono', 'Monochromatic'], ['band', 'Broadband']], show: p => (p.sourceKind || 'point') !== 'lamp' },
      { key: 'bandwidth', label: 'Spectrum width (nm)', type: 'number', min: 10, max: 600, step: 10, def: 400, show: p => (p.sourceKind || 'point') !== 'lamp' && p.bwMode === 'band' },
      {
        key: 'lampType', label: 'Lamp', type: 'select', def: 'hg',
        options: Object.entries(LAMP_PRESETS).map(([key, preset]) => [key, preset.label]),
        show: p => p.sourceKind === 'lamp',
      },
      { key: 'linesReadout', label: 'Lines', type: 'readout', readout: p => lampLineSummary(p.lampType), show: p => p.sourceKind === 'lamp' },
      { key: 'spread', label: 'Emission angle (°)', type: 'number', min: 10, max: 360, step: 10, def: 360 },
      { key: 'nrays', label: 'Rays', type: 'number', min: 4, max: POINT_SOURCE_MAX_RAYS, step: 2, def: 12, slider: 'log' },
      // What catches the light within the capture range. A new source is
      // caught by every optical element; a sketch saved before this control
      // existed was drawn with only lenses, mirrors and fiber tips collecting,
      // and opens that way.
      {
        key: 'catchMode', label: 'Caught by', type: 'select', def: 'all',
        options: [['all', 'Any optic'], ['collectors', 'Collectors']],
        // Sketches saved before this choice traced with lenses, mirrors and
        // fiber tips as the only collectors, and keep exactly that.
        legacyOptions: [['lensmirror', 'Lenses & mirrors']],
        migrate: () => 'lensmirror',
        note: p => p.catchMode === 'lensmirror'
          ? 'The rule this setup was saved with: only a lens, mirror or fiber tip within the capture range collects the light; optics in front of it act on it. Choose Collectors to let detectors collect too.'
          : p.catchMode === 'collectors'
          ? 'Only a lens, mirror, fiber tip or detector within the capture range collects the light; other optics in front of it act on it.'
          : 'Any optic within the capture range acts on the light. A lens, mirror, fiber tip or detector collects it; past any other optic only the range left counts. Light sources do not catch it.',
      },
      // How far from the source light can still be caught. Sketches saved
      // before this control existed traced with a fixed 165 mm, so they load
      // at that instead of the new default.
      {
        key: 'captureRange', label: 'Capture range (mm)', type: 'number',
        min: POINT_SOURCE_GLOW_MM, max: POINT_SOURCE_MAX_CAPTURE_MM, step: 5, def: 1000,
        migrate: () => POINT_SOURCE_LEGACY_CAPTURE_MM,
        note: 'Light nothing catches within this distance fades out, as an isotropic emitter dims with distance. A drawing convention, not an inverse-square calculation.',
      },
      P.autoColor, P.color,
    ],
    svg(el) {
      const lamp = el.params.sourceKind === 'lamp';
      const c = el.params.autoColor === false && el.params.color
        ? el.params.color
        : (lamp ? lampColor(el.params.lampType) : wavelengthToColor(el.params.wavelength));
      const scale = el.params.displayScale || 1;
      if (lamp) {
        // A pen-ray envelope: the narrow tube these lamps almost always are.
        return `<g transform="scale(${scale})">` +
          `<rect x="-5" y="-13" width="10" height="26" rx="5" fill="${c}" stroke="#333" stroke-width="1.2"/>` +
          `<rect x="-5" y="-13" width="10" height="26" rx="5" fill="none" stroke="#fff" stroke-width="0.6" opacity="0.5"/>` +
          `<line x1="0" y1="-8" x2="0" y2="8" stroke="#fff" stroke-width="1.4" opacity="0.75"/>` +
          `<rect x="-3.5" y="12" width="7" height="4" rx="1" fill="#4d565f"/>` +
          `<g stroke="${c}" stroke-width="1.4" stroke-linecap="round" opacity="0.9">` +
          `<line x1="-9" y1="-6" x2="-13" y2="-8"/><line x1="9" y1="-6" x2="13" y2="-8"/>` +
          `<line x1="-9" y1="2" x2="-13" y2="2"/><line x1="9" y1="2" x2="13" y2="2"/>` +
          `</g></g>`;
      }
      let spokes = '';
      for (let i = 0; i < 8; i++) {
        const a = (i * 45) * Math.PI / 180;
        spokes += `<line x1="${(6 * Math.cos(a)).toFixed(1)}" y1="${(6 * Math.sin(a)).toFixed(1)}" x2="${(11 * Math.cos(a)).toFixed(1)}" y2="${(11 * Math.sin(a)).toFixed(1)}" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`;
      }
      return `<g transform="scale(${scale})"><circle r="4.5" fill="${c}" stroke="#333" stroke-width="1"/>` + spokes + `</g>`;
    },
    source(el) {
      const { spread, nrays } = el.params, out = [];
      const count = Number(nrays);
      const n = Number.isFinite(count) ? Math.min(POINT_SOURCE_MAX_RAYS, Math.max(4, Math.round(count))) : 12;
      const range = Number(el.params.captureRange);
      const captureLen = Number.isFinite(range)
        ? Math.min(POINT_SOURCE_MAX_CAPTURE_MM, Math.max(POINT_SOURCE_GLOW_MM, range))
        : POINT_SOURCE_LEGACY_CAPTURE_MM;
      const captureMode = ['collectors', 'lensmirror'].includes(el.params.catchMode) ? el.params.catchMode : 'all';
      for (let i = 0; i < n; i++) {
        // A full-circle source must not duplicate the -180°/+180° sample.
        const aDeg = spread >= 359.999
          ? 360 * i / n
          : (n === 1 ? 0 : -spread / 2 + spread * i / (n - 1));
        const a = aDeg * Math.PI / 180;
        out.push({
          x: 0, y: 0, dx: Math.cos(a), dy: Math.sin(a),
          evan: true, evanLen: POINT_SOURCE_GLOW_MM, captureLen, captureMode,
        });
      }
      return out;
    },
  },

  // ---------------- Mirrors ----------------
  mirror: {
    label: 'Mirror', category: 'Mirrors', paletteOrder: 0, size: { w: 14, h: 56 },
    aliases: ['flat mirror', 'plane mirror', 'fold mirror', 'steering mirror', 'turning mirror', 'dielectric mirror', 'silver mirror', 'gold mirror', 'high reflector', 'HR mirror', 'partial reflector', 'output coupler'],
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
      ...reflectivityParams(),
    ],
    size_: el => ({ w: 14, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2;
      return `<line x1="0" y1="${-L}" x2="0" y2="${L}" stroke="#444" stroke-width="3.5"/>` + hatch(-1.5, -L, L - 6, -1, Math.round(el.params.length / 8));
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'mirror', data: { refl: el.params.refl, showTransmitted: el.params.showTransmitted } }];
    },
  },

  // A mirror coated right up to one straight, unbevelled edge, so a beam
  // can pass just beside that edge while one a few millimetres over is
  // reflected: the pickoff of a folded compressor or a double pass. In the
  // lab the two beams are usually displaced vertically, which a top view
  // cannot show, so the mirror counts each beam's passes over its face and
  // reflects on the chosen one; on the other the beam goes by, as it would
  // above the edge. The drawing marks the sharp edge (square, coated to the
  // end) against the round back.
  dmirror: {
    label: 'D-shaped mirror', category: 'Mirrors', paletteOrder: 0.5, size: { w: 16, h: 30 },
    aliases: ['d mirror', 'd-shaped pickoff', 'pickoff mirror', 'pick-off mirror', 'knife-edge mirror', 'half mirror'],
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 12.7 },
      { key: 'sharpEdge', label: 'Sharp edge', type: 'select', def: 'top', options: [['top', 'Top end'], ['bottom', 'Bottom end']] },
      {
        key: 'reflectsOn', label: 'Reflects on', type: 'select', def: 'second',
        options: [['first', 'First pass'], ['second', 'Second pass']],
        note: p => p.reflectsOn === 'first'
          ? 'A beam is reflected the first time it meets the face and goes by on any later pass, as if it passed just beside the edge.'
          : 'A beam goes by the first time it meets the face, as if it passed just beside the edge, and is reflected on its second and any later pass.',
      },
      ...reflectivityParams(),
    ],
    size_: el => ({ w: 16, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2, sign = el.params.sharpEdge === 'bottom' ? 1 : -1;
      // The substrate behind the face: square at the sharp edge, rounded at
      // the other end, where the D's curve is.
      const sharp = sign * L, round = -sign * L, r = Math.min(4, L / 2);
      const body = `<path d="M 0,${sharp} L -6,${sharp} L -6,${round - sign * r} Q -6,${round} ${-6 + r},${round} L 0,${round} Z" fill="#e8eaee" stroke="#888" stroke-width="1"/>`;
      return body + `<line x1="0" y1="${-L}" x2="0" y2="${L}" stroke="#444" stroke-width="3.5"/>`
        + `<line x1="-7" y1="${sharp}" x2="3" y2="${sharp}" stroke="#444" stroke-width="1.5"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{
        x1: 0, y1: -L, x2: 0, y2: L, kind: 'mirror',
        data: {
          refl: el.params.refl, showTransmitted: el.params.showTransmitted,
          pickoff: { id: el.id, reflectsOn: el.params.reflectsOn === 'first' ? 'first' : 'second' },
        },
      }];
    },
  },

  galvo: {
    label: 'Galvo mirror', category: 'Mirrors', paletteOrder: 4, size: { w: 30, h: 40 },
    aliases: ['galvanometer', 'galvo scanner', 'scan mirror', 'scanning mirror', 'beam steering', 'resonant scanner'],
    size_: el => {
      const L = Math.max(6, el.params.length || 20);
      const sweep = Math.abs(el.params.commandAngle || 0) + (el.params.scanMode === 'static' ? 0 : Math.abs(el.params.scanAmplitude || 0));
      const a = Math.min(45, sweep) * Math.PI / 180;
      return { w: Math.max(30, L * Math.sin(a) + 18), h: Math.max(40, L * Math.cos(a) + 18) };
    },
    params: [
      { key: 'length', label: 'Mirror size (mm)', type: 'number', min: 6, max: 60, step: 2, def: 20 },
      { key: 'commandAngle', label: 'Center mechanical angle (°)', type: 'number', min: -30, max: 30, step: 0.5, def: 0 },
      { key: 'scanMode', label: 'Scan waveform', type: 'select', def: 'static', options: [['static', 'Static'], ['sine', 'Sine scan'], ['triangle', 'Triangle scan']] },
      { key: 'scanAmplitude', label: 'Peak mechanical sweep (°)', type: 'number', min: 0, max: 10, step: 0.5, def: 1, show: p => p.scanMode !== 'static' },
      { key: 'scanFrequencyHz', label: 'Scan frequency (Hz)', type: 'number', min: 0.01, max: 5000, step: 1, def: 100, show: p => p.scanMode !== 'static' },
      { key: 'scanPhaseDeg', label: 'Scan phase (°)', type: 'number', min: -360, max: 360, step: 5, def: 0, show: p => p.scanMode !== 'static' },
      ...reflectivityParams(),
    ],
    svg(el) {
      const L = el.params.length / 2;
      const command = galvoAngleAt(el.params, el._animationTimeS || 0);
      return `<circle r="4.5" fill="#777" stroke="#444" stroke-width="1.2"/>` +
        `<g transform="rotate(${command})"><line x1="0" y1="${-L}" x2="0" y2="${L}" stroke="#444" stroke-width="3"/></g>` +
        `<path d="M -9,${-L - 3} A ${L + 5} ${L + 5} 0 0 1 9,${-L - 3}" fill="none" stroke="#999" stroke-width="1.2" stroke-dasharray="3 2"/>` +
        `<path d="M -9,${L + 3} A ${L + 5} ${L + 5} 0 0 0 9,${L + 3}" fill="none" stroke="#999" stroke-width="1.2" stroke-dasharray="3 2"/>` +
        (el.params.scanMode !== 'static' ? `<circle cx="10" cy="${-L - 5}" r="2.5" fill="#8b5cf6"/>` : '');
    },
    surfaces(el) {
      const L = el.params.length / 2;
      const a = galvoAngleAt(el.params, el._animationTimeS || 0) * Math.PI / 180;
      return [{
        x1: L * Math.sin(a), y1: -L * Math.cos(a), x2: -L * Math.sin(a), y2: L * Math.cos(a), kind: 'mirror',
        data: { refl: el.params.refl, showTransmitted: el.params.showTransmitted },
      }];
    },
  },

  polygonscanner: {
    label: 'Polygon scanner', category: 'Mirrors', paletteOrder: 4.5,
    aliases: ['polygon mirror', 'rotating polygon', 'line scanner', 'raster scanner', 'NST', 'SCANLAB'],
    directHint: 'aim the beam at a perimeter facet; the hub is the rotation axis',
    size: { w: 68, h: 68 },
    size_: el => {
      const { diameter } = polygonScannerState(el.params);
      return { w: diameter + 8, h: diameter + 8 };
    },
    params: [
      { key: 'diameter', label: 'Wheel diameter (mm)', type: 'number', min: 10, max: 200, step: 1, def: 60 },
      { key: 'facets', label: 'Mirror facets', type: 'number', min: 3, max: 72, step: 1, def: 12 },
      { key: 'scanMode', label: 'Rotation', type: 'select', def: 'rotate', options: [['rotate', 'Continuous'], ['static', 'Static phase']] },
      { key: 'rpm', label: 'Rotation speed (RPM)', type: 'number', min: 0, max: 60000, step: 100, def: 1000 },
      { key: 'lineRate', label: 'Facet rate (lines/s)', type: 'readout', readout: p => p.scanMode === 'static' ? '0 (static)' : polygonScannerState(p).lineRateHz.toFixed(2) },
      // The number a beam width has to be judged against: the window is not
      // derived from the beam, so this is what says whether it can be opened.
      { key: 'facetWidth', label: 'Facet width (mm)', type: 'readout', readout: p => polygonScannerFacetWidth(p).toFixed(1) },
      { key: 'scanPhase', label: 'Phase within one facet (%)', type: 'number', min: 0, max: 100, step: 1, def: 50 },
      { key: 'dutyCycle', label: 'Usable scan window (%)', type: 'number', min: 0, max: 100, step: 1, def: 71 },
      { key: 'refl', label: 'Facet reflectivity (%)', type: 'number', min: 0, max: 100, step: 1, def: 98 },
    ],
    svg(el) {
      const time = el._animationTimeS || 0;
      const { active, diameter } = polygonScannerState(el.params, time);
      const points = polygonScannerVertices(el.params, time).map(p => `${p.x},${p.y}`).join(' ');
      return `<polygon points="${points}" fill="#cbd5e1" stroke="#475569" stroke-width="2"/>` +
        `<circle r="${diameter * 0.18}" fill="#64748b" stroke="#334155" stroke-width="1"/>` +
        `<circle r="2.5" fill="${active ? '#16a34a' : '#d97706'}"/>`;
    },
    surfaces: el => polygonScannerSurfaces(el.params, el._animationTimeS || 0),
  },

  retroreflector: {
    label: 'Retroreflector', category: 'Mirrors', paletteOrder: 5, size: { w: 24, h: 56 },
    aliases: ['corner cube', 'roof mirror', 'hollow roof mirror', 'retro', 'delay stage'],
    size_: el => ({ w: el.params.length / 2 + 10, h: el.params.length + 10 }),
    params: [
      { key: 'moveHeading', label: 'Delay-line movement', type: 'section' },
      { key: 'moveMode', label: 'Motion', type: 'select', def: 'static', options: [['static', 'Static'], ['linear', 'Periodic linear']] },
      { key: 'travel', label: 'Travel range (mm)', type: 'number', min: 0, max: 200, step: 1, def: 50, show: p => p.moveMode === 'linear' },
      { key: 'freqHz', label: 'Frequency (Hz)', type: 'number', min: 0.01, max: 10, step: 0.01, def: 0.2, show: p => p.moveMode === 'linear' },
      { key: 'opticalHeading', label: 'Optical behavior', type: 'section' },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
      ...reflectivityParams(),
    ],
    // Apex at the local origin (the element's anchor/pivot point) pointing
    // toward +x, with two mirror arms opening toward -x at exactly 45° each
    // — a right-angle "roof" corner reflector. In 2D this returns any
    // incoming ray exactly antiparallel to its incidence direction
    // (offset in y), independent of incidence angle within its aperture —
    // the defining property of a corner retroreflector, unlike a single
    // flat mirror whose return direction depends on incidence angle.
    svg(el) {
      const L = el.params.length / 2;
      return `<path d="M ${-L},${L} L 0,0 L ${-L},${-L}" fill="#e8eaee" fill-opacity="0.3" stroke="#444" stroke-width="3.5"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      const data = { refl: el.params.refl, showTransmitted: el.params.showTransmitted };
      return [
        { x1: 0, y1: 0, x2: -L, y2: L, kind: 'mirror', data },
        { x1: 0, y1: 0, x2: -L, y2: -L, kind: 'mirror', data },
      ];
    },
  },


  conicmirror: {
    label: 'Conic mirror', category: 'Mirrors', paletteOrder: 3.5, size: { w: 20, h: 56 },
    aliases: ['annular mirror', 'Cassegrain', 'Schwarzschild', 'elliptical mirror', 'hyperbolic mirror', 'reflective objective'],
    params: [
      { key: 'dia', label: 'Outer diameter (mm)', type: 'number', min: 1, max: 500, step: 1, def: 50 },
      { key: 'hole', label: 'Central opening (mm)', type: 'number', min: 0, max: 500, step: 0.5, def: 0 },
      { key: 'radius', label: 'Signed vertex radius (mm)', type: 'number', min: -5000, max: 5000, step: 0.1, def: -100, slider: false },
      { key: 'conic', label: 'Conic constant k', type: 'number', min: -20, max: 20, step: 0.01, def: 0, slider: false },
      { key: 'facing', label: 'Coated side (local axis)', type: 'select', def: 'left', options: [['left', '−x side'], ['right', '+x side']] },
      { key: 'refl', label: 'Reflectivity (%)', type: 'number', min: 0, max: 100, step: 1, def: 98 },
      { key: 'realized', label: 'Geometry used', type: 'readout', readout: params => {
        const g = conicMirrorGeometry(params);
        return `R = ${g.R.toFixed(3)} mm; opening = ${(2 * g.inner).toFixed(2)} mm`;
      } },
    ],
    size_: conicMirrorSize,
    svg: conicMirrorSVG,
    surfaces: conicMirrorSurfaces,
  },

  cmirrorx: {
    label: 'Convex mirror', category: 'Mirrors', paletteOrder: 1, size: { w: 18, h: 56 },
    aliases: ['convex spherical mirror', 'diverging mirror', 'negative mirror', 'curved mirror'],
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
      { key: 'f', label: 'Focal length (mm)', type: 'number', min: 5, max: 2000, step: 5, def: -100, negative: true },
      SPHERICAL_APERTURE_READOUT,
      ...reflectivityParams(),
    ],
    size_: el => sphericalMirrorSize(el, false),
    svg(el) {
      const g = sphericalMirrorGeometry(el, false);
      // bulges toward the incoming beam (from -x)
      return `<path d="${sphericalMirrorPath(el, false)}" fill="none" stroke="#444" stroke-width="3.5" stroke-linejoin="round"/>` + hatch(1, -g.L, g.L - 6, 1, Math.max(2, Math.round(g.L / 4)));
    },
    surfaces(el) { return sphericalMirrorSurfaces(el, false); },
  },

  cmirror: {
    label: 'Concave mirror', category: 'Mirrors', paletteOrder: 2, size: { w: 18, h: 56 },
    aliases: ['spherical mirror', 'focusing mirror', 'curved mirror', 'positive mirror'],
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
      { key: 'f', label: 'Focal length (mm)', type: 'number', min: 5, max: 2000, step: 5, def: 100 },
      SPHERICAL_APERTURE_READOUT,
      ...reflectivityParams(),
    ],
    size_: el => sphericalMirrorSize(el, true),
    svg(el) {
      const g = sphericalMirrorGeometry(el, true);
      // hollow toward the incoming beam (from -x): focuses it
      return `<path d="${sphericalMirrorPath(el, true)}" fill="none" stroke="#444" stroke-width="3.5" stroke-linejoin="round"/>` + hatch(1, -g.L, g.L - 6, 1, Math.max(2, Math.round(g.L / 4)));
    },
    surfaces(el) { return sphericalMirrorSurfaces(el, true); },
  },

  oap: {
    label: 'Parabolic mirror', category: 'Mirrors', paletteOrder: 3, size: { w: 40, h: 90 },
    aliases: ['OAP', 'off-axis parabolic mirror', 'off-axis parabola', 'paraboloid', 'collimating mirror', 'focusing mirror'],
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 80 },
      { key: 'f', label: 'Focal length (mm)', type: 'number', min: 5, max: 2000, step: 5, def: 50 },
      ...reflectivityParams(),
    ],
    size_: el => {
      const L = el.params.length / 2;
      const sag = (L * L) / (4 * Math.max(5, el.params.f));
      return { w: Math.max(20, 2 * sag + 14), h: el.params.length + 6 };
    },
    svg(el) {
      // true parabola x = -y²/(4f): vertex at the origin, opening toward the
      // incoming beam, focus at (-f, 0). Shorter f -> visibly deeper curve.
      const L = el.params.length / 2, f = Math.max(5, el.params.f);
      const N = 26;
      let dp = '';
      for (let i = 0; i <= N; i++) {
        const y = -L + (2 * L * i) / N;
        const x = -(y * y) / (4 * f);
        dp += (i ? ' L ' : 'M ') + x.toFixed(1) + ',' + y.toFixed(1);
      }
      let ticks = '';
      for (let y = -L + 4; y < L - 3; y += 8) {
        const x = -(y * y) / (4 * f);
        ticks += `<line x1="${(x + 1.5).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + 7).toFixed(1)}" y2="${(y + 5).toFixed(1)}" stroke="#888" stroke-width="1"/>`;
      }
      return `<path d="${dp}" fill="none" stroke="#444" stroke-width="3.5" stroke-linejoin="round"/>` + ticks;
    },
    surfaces(el) {
      // real geometry: the parabola as a chain of small plane mirrors, so
      // reflection off the actual curve sends a collimated beam to the focus
      const L = el.params.length / 2, f = Math.max(5, el.params.f);
      // more segments for deeper curves so marginal rays still hit the focus
      const N = Math.min(64, Math.max(16, Math.round(L / 2 + (L * L) / (6 * f))));
      const segs = [];
      // The facets exist to find WHERE a ray lands. Reflecting off the chord
      // itself would then send it off by the angle between chord and curve,
      // which is what stopped a source at the focus from collimating: a
      // parabola's whole defining property is that it does. `parab` carries
      // the true surface into the tracer, which uses it for the normal at the
      // hit point exactly as `arc` already does for circles -- so the facet
      // count now sets only positional accuracy, not angular.
      const rot = ((el.rot || 0) * Math.PI) / 180;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const data = {
        refl: el.params.refl,
        showTransmitted: el.params.showTransmitted,
        parab: { cx: el.x, cy: el.y, ux: { x: cos, y: sin }, uy: { x: -sin, y: cos }, f },
      };
      let py = -L, px = -(py * py) / (4 * f);
      for (let i = 1; i <= N; i++) {
        const y = -L + (2 * L * i) / N;
        const x = -(y * y) / (4 * f);
        segs.push({ x1: px, y1: py, x2: x, y2: y, kind: 'mirror', data });
        px = x; py = y;
      }
      return segs;
    },
  },

  // ---------------- Lenses ----------------
  lens: {
    label: 'Thin convex lens', category: 'Lenses',
    paletteGroup: 'Ideal lenses', paletteOrder: 0, size: { w: 18, h: 56 },
    aliases: ['convex lens', 'thin lens', 'positive lens', 'converging lens', 'ideal lens', 'focusing lens', 'collimating lens'],
    params: [
      { key: 'f', label: 'Focal length (mm)', type: 'number', min: -3000, max: 3000, step: 5, def: 100 },
      { key: 'dia', label: 'Diameter', type: 'optsize', def: 25.4 },
      { key: 'transEff', label: 'Transmission efficiency (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
    ],
    size_: el => ({ w: 18, h: el.params.dia + 6 }),
    svg(el) { return lensShape(0, el.params.dia / 2, el.params.f); },
    surfaces(el) {
      const h = el.params.dia / 2;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'lens',
        data: {
          f: el.params.f, transEff: el.params.transEff,
          gddMaterial: 'nbk7', gddThicknessMm: estimatedThinLensThicknessMm(el.params),
        },
      }];
    },
  },

  metalens: {
    label: 'Metalens', category: 'Lenses',
    paletteGroup: 'Metalenses', paletteOrder: 7, size: { w: 12, h: 20 },
    aliases: ['flat lens', 'metasurface lens', 'meta optic', 'meta-optic', 'diffractive lens'],
    params: [
      {
        key: 'designType', label: 'Spectral design', type: 'select', def: 'chromatic',
        options: [
          ['chromatic', 'Chromatic (diffractive)'],
          ['achromatic', 'Idealized achromatic band'],
        ],
      },
      { key: 'f', label: 'Nominal focal length (mm)', type: 'number', min: -3000, max: 3000, step: 1, def: 20, slider: false },
      {
        key: 'designWavelength', label: 'Design wavelength (nm)', type: 'number',
        min: 100, max: 12000, step: 1, def: 532, show: p => p.designType !== 'achromatic',
      },
      {
        key: 'bandMin', label: 'Achromatic minimum (nm)', type: 'number',
        min: 100, max: 12000, step: 10, def: 450, show: p => p.designType === 'achromatic',
      },
      {
        key: 'bandMax', label: 'Achromatic maximum (nm)', type: 'number',
        min: 100, max: 12000, step: 10, def: 650, show: p => p.designType === 'achromatic',
      },
      { key: 'dia', label: 'Clear aperture', type: 'optsize', def: 12.7 },
      { key: 'focusEff', label: 'Focusing efficiency (%)', type: 'number', min: 1, max: 100, step: 1, def: 70 },
      { key: 'opticalSpec', label: 'Nominal NA · f-number', type: 'readout', readout: p => metalensOpticalReadout(p) },
      { key: 'incidentFocus', label: 'Incident wavelength → focus', type: 'readout', readout: (_p, el) => metalensIncidentReadout(el) },
    ],
    size_: el => ({ w: 12, h: Math.max(1, el.params.dia) + 6 }),
    svg(el) {
      const h = Math.max(0.5, el.params.dia / 2);
      let zones = '';
      // A meridional view of wrapped phase zones: spacing tightens toward
      // the rim, unlike the evenly spaced rules of the grating icon.
      for (let i = 1; i <= 5; i++) {
        const y = h * Math.sqrt(i / 5);
        const halfWidth = 1.5 + 2.5 * i / 5;
        zones += `<line x1="${-halfWidth}" y1="${-y}" x2="${halfWidth}" y2="${-y}"/>`;
        zones += `<line x1="${-halfWidth}" y1="${y}" x2="${halfWidth}" y2="${y}"/>`;
      }
      return `<rect x="-1.5" y="${-h}" width="3" height="${2 * h}" rx="0.8" fill="#c9edf0" stroke="#247d87" stroke-width="1.2"/>`
        + `<g stroke="#247d87" stroke-width="0.9" stroke-linecap="round">${zones}</g>`;
    },
    surfaces(el) {
      const h = Math.max(0.5, el.params.dia / 2);
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'metalens',
        data: {
          designType: el.params.designType,
          f: el.params.f,
          designWavelength: el.params.designWavelength,
          bandMin: el.params.bandMin,
          bandMax: el.params.bandMax,
          focusEff: el.params.focusEff,
        },
      }];
    },
  },

  // A real lens instead of a paraxial one: two spherical surfaces with actual
  // glass between them, refracted by Snell's law at each. Nothing about its
  // focal length is configured — it emerges from the radii, thickness and
  // index, which is exactly why spherical and chromatic aberration come out
  // of it for free rather than being painted on. See thickLensCardinals() for
  // the paraxial summary shown in the inspector.
  thicklens: {
    // Its faces for the paraxial image construction ("Draw image formed" on
    // an Object): vertex positions along local x, radii, index after each.
    paraxialFaces(el, wavelength = 587.6) {
      const g = thickLensGeometry(el.params);
      const n = glassIndex(el.params.glass, wavelength) ?? 1.5;
      return [{ x: g.xv1, R: g.R1, n }, { x: g.xv2, R: g.R2, n: 1 }];
    },
    label: 'Thick spherical lens', category: 'Lenses',
    paletteGroup: 'Real lenses', paletteOrder: 4,
    aliases: ['real lens', 'spherical lens', 'singlet', 'biconvex', 'plano-convex', 'meniscus', 'aberration'],
    params: [
      { key: 'r1', label: 'Front radius R₁ (mm)', type: 'number', min: -2000, max: 2000, step: 1, def: 60, slider: false },
      { key: 'r2', label: 'Rear radius R₂ (mm)', type: 'number', min: -2000, max: 2000, step: 1, def: -60, slider: false },
      { key: 'thickness', label: 'Centre thickness (mm)', type: 'number', min: 0.5, max: 60, step: 0.1, def: 6 },
      { key: 'dia', label: 'Diameter', type: 'optsize', def: 25.4 },
      { key: 'glass', label: 'Glass', type: 'select', def: 'nbk7', options: GLASS_OPTIONS },
      surfaceModelParam(),
      { key: 'transEff', label: 'Per-surface transmission (%)', type: 'number', min: 0, max: 100, step: 1, def: 98, show: usesTransmission },
      { key: 'shape', label: 'Shape', type: 'readout', readout: p => thickLensShapeName(p) },
      {
        key: 'realizedGeometry', label: 'Geometry used', type: 'readout',
        show: p => Boolean(thickLensAdjustment(p)), readout: p => formatRealizedGeometry(p),
      },
      { key: 'efl', label: 'Focal length at 587.6 nm (mm)', type: 'readout', readout: p => formatFocal(thickLensCardinals(p).f) },
      { key: 'bfd', label: 'Back focal distance at 587.6 nm (mm)', type: 'readout', readout: p => formatFocal(thickLensCardinals(p).bfd) },
    ],
    size_: el => { const g = thickLensGeometry(el.params); return { w: g.span + 6, h: 2 * g.h + 6 }; },
    svg(el) {
      const g = thickLensGeometry(el.params);
      return `<path d="${boundaryPathData(g.points)}" fill="${GLASS}" fill-opacity="0.72" stroke="${GLASS_S}" stroke-width="1.5" stroke-linejoin="round"/>`;
    },
    surfaces(el) {
      const g = thickLensGeometry(el.params);
      // The two spherical faces and their closing rim form one glass boundary.
      // Axial rays outside that boundary miss the clear aperture; a ray that
      // actually reaches the physical rim still exits with the correct medium.
      return boundarySegments(g.points).map((segment, i) => ({
        x1: segment.a.x, y1: segment.a.y, x2: segment.b.x, y2: segment.b.y, kind: 'refract',
        data: {
          material: el.params.glass, ...glassSurfaceData(el.params),
          topologyKey: `face-${i}`,
          ...(segment.kind === 'arc' ? { arcPoint: { x: segment.through.x, y: segment.through.y } } : {}),
        },
      }));
    },
    hitTest(el, localPoint, tolerance = 4) {
      const points = thickLensGeometry(el.params).points;
      const sampled = sampleBoundary(points, { maxAngle: Math.PI / 90 });
      return pointInBoundary(localPoint, points)
        || sampled.some((a, i) => distToSegment(localPoint, a, sampled[(i + 1) % sampled.length]) <= tolerance);
    },
    containsLocal(el, localPoint) { return pointInBoundary(localPoint, thickLensGeometry(el.params).points); },
    refractiveIndex(el, wavelength = 550) { return glassIndex(el.params.glass, wavelength) ?? 1.5; },
  },

  // A finite singlet whose two faces follow the standard even-asphere sag
  // equation. The tracer intersects those analytic profiles and uses their
  // exact local derivatives for Snell refraction; the sampled outline is only
  // for drawing and pointer hit testing.
  asphericlens: {
    // Vertex curvature only: the conic and A terms do not change the
    // paraxial cardinal points (see asphericLensCardinals).
    paraxialFaces(el, wavelength = 587.6) {
      const g = asphericLensGeometry(el.params);
      const n = glassIndex(el.params.glass, wavelength) ?? 1.5;
      return [{ x: g.xv1, R: g.front.R, n }, { x: g.xv2, R: g.rear.R, n: 1 }];
    },
    label: 'Aspheric lens', category: 'Lenses',
    paletteGroup: 'Real lenses', paletteOrder: 6,
    aliases: ['asphere', 'aspheric singlet', 'conic lens', 'hyperbolic lens', 'even asphere', 'A4 A6 A8'],
    params: [
      { key: 'r1', label: 'Front radius R₁ (mm)', type: 'number', min: -2000, max: 2000, step: 1, def: 30, slider: false },
      { key: 'k1', label: 'Front conic constant k₁', type: 'number', min: -ASPHERE_LIMITS.conic, max: ASPHERE_LIMITS.conic, step: 0.01, def: -0.58, slider: false },
      { key: 'r2', label: 'Rear radius R₂ (mm)', type: 'number', min: -2000, max: 2000, step: 1, def: 0, slider: false },
      { key: 'k2', label: 'Rear conic constant k₂', type: 'number', min: -ASPHERE_LIMITS.conic, max: ASPHERE_LIMITS.conic, step: 0.01, def: 0, slider: false },
      { key: 'thickness', label: 'Centre thickness (mm)', type: 'number', min: 0.5, max: 60, step: 0.1, def: 6 },
      { key: 'dia', label: 'Diameter', type: 'optsize', def: 25.4 },
      { key: 'glass', label: 'Glass', type: 'select', def: 'nbk7', options: GLASS_OPTIONS },
      surfaceModelParam(),
      { key: 'transEff', label: 'Per-surface transmission (%)', type: 'number', min: 0, max: 100, step: 1, def: 98, show: usesTransmission },
      { key: 'shape', label: 'Surface types', type: 'readout', readout: p => asphericSurfaceSummary(p) },
      {
        key: 'realizedGeometry', label: 'Geometry used', type: 'readout',
        show: p => Boolean(asphericLensAdjustment(p)), readout: p => formatAsphericGeometry(p),
      },
      { key: 'efl', label: 'Paraxial focal length at 587.6 nm (mm)', type: 'readout', readout: p => formatFocal(asphericLensCardinals(p).f) },
      { key: 'bfd', label: 'Paraxial back focal distance at 587.6 nm (mm)', type: 'readout', readout: p => formatFocal(asphericLensCardinals(p).bfd) },
      { key: 'asphere-polynomial', label: 'Higher-order asphere coefficients', type: 'section', open: false },
      { key: 'a4_1', label: 'Front A₄ (mm⁻³)', type: 'number', min: -ASPHERE_LIMITS.a4, max: ASPHERE_LIMITS.a4, step: 0.000001, def: 0, slider: false },
      { key: 'a6_1', label: 'Front A₆ (mm⁻⁵)', type: 'number', min: -ASPHERE_LIMITS.a6, max: ASPHERE_LIMITS.a6, step: 0.00000001, def: 0, slider: false },
      { key: 'a8_1', label: 'Front A₈ (mm⁻⁷)', type: 'number', min: -ASPHERE_LIMITS.a8, max: ASPHERE_LIMITS.a8, step: 0.0000000001, def: 0, slider: false },
      { key: 'a4_2', label: 'Rear A₄ (mm⁻³)', type: 'number', min: -ASPHERE_LIMITS.a4, max: ASPHERE_LIMITS.a4, step: 0.000001, def: 0, slider: false },
      { key: 'a6_2', label: 'Rear A₆ (mm⁻⁵)', type: 'number', min: -ASPHERE_LIMITS.a6, max: ASPHERE_LIMITS.a6, step: 0.00000001, def: 0, slider: false },
      { key: 'a8_2', label: 'Rear A₈ (mm⁻⁷)', type: 'number', min: -ASPHERE_LIMITS.a8, max: ASPHERE_LIMITS.a8, step: 0.0000000001, def: 0, slider: false },
    ],
    size_: el => {
      const geometry = asphericLensGeometry(el.params);
      return { w: geometry.span + 6, h: 2 * geometry.h + 6 };
    },
    svg(el) {
      const geometry = asphericLensGeometry(el.params);
      return `<path d="${boundaryPathData(geometry.points)}" fill="${GLASS}" fill-opacity="0.72" stroke="${GLASS_S}" stroke-width="1.5" stroke-linejoin="round"/>`;
    },
    surfaces(el) {
      const geometry = asphericLensGeometry(el.params);
      const frontTop = geometry.frontPoints[0];
      const frontBottom = geometry.frontPoints.at(-1);
      const rearBottom = geometry.rearPoints[0];
      const rearTop = geometry.rearPoints.at(-1);
      const common = { material: el.params.glass, ...glassSurfaceData(el.params) };
      const worldProfile = (vertexX, profile) => {
        const vertex = toWorld(el, vertexX, 0);
        return {
          ...profile,
          cx: vertex.x, cy: vertex.y,
          ux: rotPt(1, 0, el.rot || 0),
          uy: rotPt(0, 1, el.rot || 0),
          h: geometry.h,
        };
      };
      return [
        {
          x1: frontTop.x, y1: frontTop.y, x2: frontBottom.x, y2: frontBottom.y, kind: 'refract',
          data: { ...common, topologyKey: 'front', asphere: worldProfile(geometry.xv1, geometry.front) },
        },
        {
          x1: frontBottom.x, y1: frontBottom.y, x2: rearBottom.x, y2: rearBottom.y, kind: 'refract',
          data: { ...common, topologyKey: 'rim-bottom' },
        },
        {
          // Keep +h -> -h ordering on both analytic faces so hit.u has one
          // consistent endpoint convention for exact-corner detection.
          x1: rearTop.x, y1: rearTop.y, x2: rearBottom.x, y2: rearBottom.y, kind: 'refract',
          data: { ...common, topologyKey: 'rear', asphere: worldProfile(geometry.xv2, geometry.rear) },
        },
        {
          x1: rearTop.x, y1: rearTop.y, x2: frontTop.x, y2: frontTop.y, kind: 'refract',
          data: { ...common, topologyKey: 'rim-top' },
        },
      ];
    },
    hitTest(el, localPoint, tolerance = 4) {
      const points = asphericLensGeometry(el.params).points;
      return pointInBoundary(localPoint, points)
        || points.some((point, index) => distToSegment(localPoint, point, points[(index + 1) % points.length]) <= tolerance);
    },
    containsLocal(el, localPoint) {
      if (!Number.isFinite(localPoint?.x) || !Number.isFinite(localPoint?.y)) return false;
      const geometry = asphericLensGeometry(el.params);
      const tolerance = 1e-7;
      if (localPoint.y < -geometry.h - tolerance || localPoint.y > geometry.h + tolerance) return false;
      const y = Math.min(geometry.h, Math.max(-geometry.h, localPoint.y));
      const frontX = geometry.xv1 + asphereSag(y, geometry.front);
      const rearX = geometry.xv2 + asphereSag(y, geometry.rear);
      return localPoint.x >= frontX - tolerance && localPoint.x <= rearX + tolerance;
    },
    refractiveIndex(el, wavelength = 550) { return glassIndex(el.params.glass, wavelength) ?? 1.5; },
  },

  // The singlet generalised: a surface table describing any number of glass
  // bodies in a row, which is how real prescriptions are written. Cemented
  // and air-spaced groups are the same data — glass continuing across an
  // interface means cemented — so one element covers a plain singlet, an
  // achromatic doublet and anything else the table can express. Nothing about
  // the focal length is configured; see lensgroup.js.
  lensgroup: {
    // The realized surfaces, cement gaps included, placed as drawn.
    paraxialFaces(el, wavelength = 587.6) {
      const rows = surfaceRowsOf(el.params);
      const { shift } = surfaceTableToBodies(rows, { diameter: el.params.dia });
      return realizedSurfaces(rows, { diameter: el.params.dia }).surfaces.map(sf => ({
        x: sf.x + shift, R: sf.r,
        n: sf.glassAfter === LENSGROUP_AIR ? 1 : (glassIndex(sf.glassAfter, wavelength) ?? 1.5),
      }));
    },
    label: 'Lens group', category: 'Lenses',
    paletteGroup: 'Real lenses', paletteOrder: 5,
    aliases: ['achromat', 'achromatic doublet', 'cemented doublet', 'compound lens', 'prescription', 'surface table', 'doublet', 'triplet', 'multi-element lens'],
    params: [
      { key: 'preset', label: 'Prescription', type: 'select', def: 'doublet', options: PRESET_OPTIONS },
      // Edited by the row editor; a preset overrides it while one is selected.
      { key: 'rows', label: 'Surface table', type: 'surfacetable', def: null },
      // Canvas-only derived control: the purple knob edits the final radius
      // without storing a second source of truth. Its setter materializes an
      // active preset into a custom table on the first drag, exactly like the
      // row editor does on its first edit.
      {
        key: 'lastRadius', label: 'Last surface radius (mm)', type: 'derived', hidden: true,
        min: -2000, max: 2000, step: 1,
        get: p => surfaceRowsOf(p).at(-1)?.r ?? 0,
        set: (p, value) => {
          const rows = surfaceRowsOf(p).map(row => ({ ...row }));
          rows.at(-1).r = value;
          p.rows = normalizeSurfaceTable(rows);
          p.preset = 'custom';
        },
      },
      { key: 'dia', label: 'Clear aperture', type: 'optsize', def: 25.4 },
      surfaceModelParam(),
      { key: 'transEff', label: 'Per-surface transmission (%)', type: 'number', min: 0, max: 100, step: 1, def: 98, show: usesTransmission },
      {
        key: 'assembly', label: 'Assembly', type: 'readout',
        readout: p => {
          const s = surfaceTableSummary(surfaceRowsOf(p));
          return `${s.name} · ${s.surfaces} surfaces${s.stops ? ` · ${s.stops} stop${s.stops === 1 ? '' : 's'}` : ''}`;
        },
      },
      {
        key: 'efl', label: 'Focal length at 587.6 nm (mm)', type: 'readout',
        readout: p => formatFocal(surfaceTableCardinals(surfaceRowsOf(p), 587.6, { diameter: p.dia }).f),
      },
      {
        key: 'bfd', label: 'Back focal distance at 587.6 nm (mm)', type: 'readout',
        readout: p => formatFocal(surfaceTableCardinals(surfaceRowsOf(p), 587.6, { diameter: p.dia }).bfd),
      },
      {
        key: 'colour', label: 'Axial colour, F to C (mm)', type: 'readout',
        readout: p => {
          const c = surfaceTableAxialColour(surfaceRowsOf(p), { diameter: p.dia });
          const f = surfaceTableCardinals(surfaceRowsOf(p), 587.6, { diameter: p.dia }).f;
          if (!Number.isFinite(c)) return '—';
          const ppm = Number.isFinite(f) && f !== 0 ? Math.abs(c / f) * 1e6 : NaN;
          return `${Number(c.toPrecision(3))}${Number.isFinite(ppm) ? ` · ${ppm < 1000 ? `${ppm.toFixed(0)} ppm` : `${(ppm / 1e4).toFixed(2)}%`} of f` : ''}`;
        },
      },
    ],
    size_(el) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      return { w: g.span + 6, h: 2 * g.h + 6 };
    },
    svg(el) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      // One path per body, so a cemented pair reads as two glasses in contact
      // rather than one lump, and the cement line stays visible.
      const bodies = g.bodies.map(body =>
        `<path d="${boundaryPathData(body.points)}" fill="${GLASS}" fill-opacity="0.72" stroke="${GLASS_S}" stroke-width="1.5" stroke-linejoin="round"/>`).join('');
      const stops = g.stops.map(stop => {
        const edge = Math.min(stop.h, stop.aperture / 2);
        return `<g stroke="#3c4652" stroke-width="2.4" stroke-linecap="square">` +
          `<line x1="${stop.x}" y1="${-stop.h}" x2="${stop.x}" y2="${-edge}"/>` +
          `<line x1="${stop.x}" y1="${edge}" x2="${stop.x}" y2="${stop.h}"/></g>`;
      }).join('');
      return bodies + stops;
    },
    surfaces(el) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      const faces = glassSurfaceData(el.params);
      // Every body contributes its own closed boundary. The topology key has
      // to be unique per body AND per face: the tracer uses it to tell one
      // interaction from another, and two bodies of one element would
      // otherwise collide on `face-0`.
      const refracting = g.bodies.flatMap((body, b) => boundarySegments(body.points).map((segment, i) => ({
        x1: segment.a.x, y1: segment.a.y, x2: segment.b.x, y2: segment.b.y, kind: 'refract',
        data: {
          material: body.glass, ...faces,
          topologyKey: `body-${b}-face-${i}`,
          ...(segment.kind === 'arc' ? { arcPoint: { x: segment.through.x, y: segment.through.y } } : {}),
        },
      })));
      const stops = g.stops.flatMap(stop => {
        // Same 0.02 mm edge allowance as the objective pupil: a ray exactly
        // on the configured clear diameter belongs to the opening, not the
        // metal around it.
        const edge = Math.min(stop.h, stop.aperture / 2 + 0.02);
        if (stop.h <= edge + 0.01) return [];
        return [
          { x1: stop.x, y1: edge, x2: stop.x, y2: stop.h, kind: 'absorb', data: { topologyKey: `stop-${stop.row}-upper` } },
          { x1: stop.x, y1: -edge, x2: stop.x, y2: -stop.h, kind: 'absorb', data: { topologyKey: `stop-${stop.row}-lower` } },
        ];
      });
      return [...refracting, ...stops];
    },
    hitTest(el, localPoint, tolerance = 4) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      return g.bodies.some(body => {
        const sampled = sampleBoundary(body.points, { maxAngle: Math.PI / 90 });
        return pointInBoundary(localPoint, body.points)
          || sampled.some((a, i) => distToSegment(localPoint, a, sampled[(i + 1) % sampled.length]) <= tolerance);
      }) || g.stops.some(stop => {
        const edge = Math.min(stop.h, stop.aperture / 2);
        return distToSegment(localPoint, { x: stop.x, y: -stop.h }, { x: stop.x, y: -edge }) <= tolerance
          || distToSegment(localPoint, { x: stop.x, y: edge }, { x: stop.x, y: stop.h }) <= tolerance;
      });
    },
    containsLocal(el, localPoint) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      return g.bodies.some(body => pointInBoundary(localPoint, body.points));
    },
    // A source born inside the group takes the index of whichever body holds
    // it, not the first one in the table.
    refractiveIndex(el, wavelength = 550, localPoint = null) {
      const g = surfaceTableToBodies(surfaceRowsOf(el.params), { diameter: el.params.dia });
      const body = localPoint
        ? g.bodies.find(b => pointInBoundary(localPoint, b.points)) || g.bodies[0]
        : g.bodies[0];
      return body ? (glassIndex(body.glass, wavelength) ?? 1.5) : 1.5;
    },
  },

  telescope: {
    label: 'Conjugated thin lens pair', category: 'Lenses',
    paletteGroup: 'Ideal lenses', paletteOrder: 2, size: { w: 174, h: 62 },
    aliases: ['telescope', 'beam expander', 'lens pair', 'relay', '4f', 'afocal', 'keplerian', 'beam reducer', '4f system', 'relay lens'],
    size_: el => ({ w: Math.max(30, el.params.f1 + el.params.f2) + 26, h: (el.params.dia || 25.4) + 10 }),
    params: [
      { key: 'f1', label: 'Lens 1 focal (mm)', type: 'number', min: -3000, max: 3000, step: 5, def: 100 },
      { key: 'f2', label: 'Lens 2 focal (mm)', type: 'number', min: -3000, max: 3000, step: 5, def: 50 },
      { key: 'dia', label: 'Lens diameter', type: 'optsize', def: 25.4 },
      { key: 'transEff', label: 'Transmission efficiency (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
    ],
    svg(el) {
      const p = el.params, s = Math.max(5, p.f1 + p.f2), h = (p.dia || 25.4) / 2;
      return `<line x1="${-s / 2}" y1="0" x2="${s / 2}" y2="0" stroke="#b6bdc6" stroke-width="1" stroke-dasharray="4 4"/>` +
        lensShape(-s / 2, h, p.f1) + lensShape(s / 2, h, p.f2);
    },
    surfaces(el) {
      // Each lens carries the same shared coating spec, so the pair's
      // overall throughput is transEff² — matching two real lenses with
      // matched AR coatings, consistent with how `dia` is already shared.
      const p = el.params, s = Math.max(5, p.f1 + p.f2), h = (p.dia || 25.4) / 2;
      return [
        {
          x1: -s / 2, y1: -h, x2: -s / 2, y2: h, kind: 'lens',
          data: {
            f: p.f1, transEff: p.transEff,
            gddMaterial: 'nbk7',
            gddThicknessMm: estimatedThinLensThicknessMm({ f: p.f1, dia: p.dia }),
          },
        },
        {
          x1: s / 2, y1: -h, x2: s / 2, y2: h, kind: 'lens',
          data: {
            f: p.f2, transEff: p.transEff,
            gddMaterial: 'nbk7',
            gddThicknessMm: estimatedThinLensThicknessMm({ f: p.f2, dia: p.dia }),
          },
        },
      ];
    },
  },

  objective: {
    // Back (tube-lens/infinity side, where a telescope or scan relay delivers
    // collimated light) is the wide barrel and carries the back pupil; front
    // (sample side) is the narrow tip at local x=+16, the physical boundary
    // the working distance is measured from. The equivalent refracting plane
    // of focal length EFL sits at x = 16 + WD - EFL. This equivalent plane
    // can lie outside the barrel for long-WD designs. It is never drawn — an
    // opaque barrel, not a visible singlet. See objective.js.
    label: 'Objective', category: 'Lenses',
    aliases: ['microscope objective', 'objective lens', 'microscope', 'high NA', 'NA', 'water immersion', 'oil immersion', 'dry objective', 'air objective'],
    paletteGroup: 'Ideal lenses', paletteOrder: 3, size: { w: 36, h: 40 },
    snapPt: { x: OBJECTIVE_FRONT_X, y: 0 }, // physical sample-facing front tip
    // The objective owns the medium; immersion.js derives the disposable
    // relationship from this front tip to a compatible scene contact.
    immersionSource: () => ({ x: OBJECTIVE_FRONT_X, y: 0 }),
    size_: el => ({
      w: (OBJECTIVE_FRONT_X - objectiveBackX(el.params)) + 4,
      h: 2 * objectiveBarrelHalfHeight(el.params) + 6,
    }),
    // the barrel is no longer centred on the element origin once it grows
    boxAnchor: el => ({ x: (OBJECTIVE_FRONT_X + objectiveBackX(el.params)) / 2, y: 0 }),
    params: [
      {
        key: 'objectivePreset', label: 'Objective starting point', type: 'derived-select',
        def: OBJECTIVE_DEFAULT_PRESET,
        options: OBJECTIVE_PRESETS.map(preset => [preset.key, preset.label, false, preset.group]),
        groups: OBJECTIVE_PRESET_GROUPS,
        customOption: ['custom', 'Custom parameters'],
        get: objectivePresetKey,
        set: (params, key) => Object.assign(params, applyObjectivePreset(params, key)),
        note: 'Plausible catalogue-shaped specs, not one manufacturer\u2019s prescriptions. Raising NA at a fixed magnification costs working distance, exactly as it does on real hardware. Open Advanced parameters for exact values.',
      },
      {
        key: 'magnification', label: 'Magnification with a 200 mm tube lens (×)', type: 'readout',
        readout: p => `${objectiveMagnification(p).toFixed(1)}×`,
      },
      // What the rated NA costs you in practice: the back pupil is a real
      // stop, so a beam wider than 2*f*NA loses its overflow to the barrel.
      {
        key: 'pupilFill', label: 'Back-pupil fill', type: 'readout',
        readout: (p, el) => {
          const pupil = objectivePupilDiameter(p);
          const fill = el ? objectivePupilFill(el.id) : null;
          if (!fill) return `${pupil.toFixed(1)} mm pupil · no beam`;
          const ratio = fill.beamDiameter / pupil;
          if (ratio <= 1.001) {
            return `${fill.beamDiameter.toFixed(1)} / ${pupil.toFixed(1)} mm — ${(ratio * 100).toFixed(0)}% filled, all through`;
          }
          // The fraction is a round-pupil area ratio; the 2D tracer clips a
          // line through the pupil instead, so its traced power can differ.
          return `${fill.beamDiameter.toFixed(1)} / ${pupil.toFixed(1)} mm — overfilled, ` +
            `about ${(fill.transmitted * 100).toFixed(0)}% through a round pupil (area estimate; the 2D trace can differ)`;
        },
      },
      // Underfilling the pupil does not just waste the rating — it hands you a
      // smaller NA, and with it a bigger focal spot. That is the number the
      // experiment actually runs at, so report it next to the fill.
      {
        key: 'effectiveNA', label: 'Effective NA in use', type: 'readout',
        readout: (p, el) => {
          const rated = objectiveNumericalAperture(p);
          const fill = el ? objectivePupilFill(el.id) : null;
          if (!fill) return `${rated.toFixed(2)} rated · no beam`;
          const effective = rated * Math.min(1, fill.fill);
          if (fill.fill >= 0.999) return `${rated.toFixed(2)} — the full rated NA`;
          return `${effective.toFixed(2)} of ${rated.toFixed(2)} — the pupil is only ` +
            `${(fill.fill * 100).toFixed(0)}% filled, so the spot is ${(rated / effective).toFixed(1)}× wider`;
        },
      },
      { key: 'objective-advanced', label: 'Advanced parameters', type: 'section', open: false },
      // EFL is the objective's real optical power and the thing the tracer
      // uses. Magnification is what it produces once the user's own tube lens
      // images it, so it is reported rather than set.
      { key: 'efl', label: 'Effective focal length EFL (mm)', type: 'number', min: 2, max: 60, step: 0.1, def: 10, slider: false },
      // A real objective focuses at or inside its own focal length, so WD
      // starts equal to EFL and can only be shortened from there.
      {
        key: 'workingDistance', label: 'Working distance (mm)', type: 'number',
        min: OBJECTIVE_WD_MIN, max: p => objectiveMaximumWorkingDistance(p), step: 0.01, def: 5,
      },
      {
        key: 'immersion', label: 'Objective medium', type: 'select', def: 'air',
        options: [
          ['air', OBJECTIVE_MEDIA.air.label],
          ['water', OBJECTIVE_MEDIA.water.label],
          ['oil', OBJECTIVE_MEDIA.oil.label],
          ['custom', OBJECTIVE_MEDIA.custom.label],
        ],
        // Accepted only when loading an older high-NA sketch. The inspector
        // shows it as a disabled current value, never as a new choice.
        legacyOptions: [['legacy', OBJECTIVE_MEDIA.legacy.label]],
      },
      {
        key: 'immersionIndex', label: 'Medium index (n)', type: 'number', min: 1, max: 2, step: 0.001, def: 1.333,
        show: p => p.immersion === 'custom',
      },
      {
        key: 'na', label: 'Rated numerical aperture (NA)', type: 'number', min: 0.05,
        max: p => objectiveMaximumNA(p), step: 0.01, def: 0.4,
      },
      {
        key: 'acceptanceHalfAngle', label: 'Object-side half-angle θ', type: 'readout',
        readout: p => {
          const angle = objectiveAcceptanceHalfAngleDeg(p);
          return Number.isFinite(angle) ? `${angle.toFixed(1)}°` : 'Resolve medium';
        },
      },
      { key: 'showAcceptance', label: 'Show acceptance angle', type: 'checkbox', def: false },
      { key: 'transEff', label: 'Transmission efficiency (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
      {
        key: 'frontAperture', label: 'Front aperture (mm)', type: 'number', min: 1, max: 100, step: 0.1, def: 11,
      },
    ],
    svg(el) {
      const h = objectiveFrontAperture(el.params) / 2;
      const outer = objectiveBarrelHalfHeight(el.params);
      const back = objectiveBackX(el.params);
      // The nose taper is fixed geometry: only the straight rear section
      // lengthens when a short working distance pushes the lens plane back,
      // so a long objective still reads as an objective.
      const shoulder = OBJECTIVE_SHOULDER_X;
      const pupilHalf = Math.min(outer - 1, Math.max(0.8, objectivePupilRadius(el.params)));
      const barrel = `M 16,${-h} L ${shoulder},${-outer} L ${back},${-outer} L ${back},${outer} L ${shoulder},${outer} L 16,${h}`;
      // The body is filled with no outline, and only the straight rear section
      // is stroked. Strokes are screen-space: at 100% zoom a 1.5 px contour is
      // 1.5 mm of world, so an outlined nose swallows the working distance of
      // any real high-NA objective. Leaving the front face AND both tapers
      // unstroked is what makes a sub-millimetre clearance readable.
      return `<path d="${barrel} Z" fill="#8d98a5" stroke="none"/>` +
        `<path d="M ${shoulder},${-outer} L ${back},${-outer} L ${back},${outer} L ${shoulder},${outer}" fill="none" stroke="#4d565f" stroke-width="1.5" stroke-linejoin="round"/>` +
        `<line x1="${shoulder}" y1="${-outer}" x2="${shoulder}" y2="${outer}" stroke="#4d565f" stroke-width="1"/>` +
        // No lens is drawn: an objective is an opaque barrel. What IS visible
        // at the back is the iris the rated NA leaves open — the dark bars
        // are the metal a beam overfilling the pupil is lost to.
        `<rect x="${back}" y="${-outer}" width="2.4" height="${(outer - pupilHalf).toFixed(2)}" fill="#2f3e4d"/>` +
        `<rect x="${back}" y="${pupilHalf.toFixed(2)}" width="2.4" height="${(outer - pupilHalf).toFixed(2)}" fill="#2f3e4d"/>`;
    },
    surfaces(el) {
      const lensX = objectiveLensPlaneX(el.params);
      const outer = objectiveBarrelHalfHeight(el.params);
      const pupil = Math.min(outer, objectivePupilRadius(el.params));
      // The stop sits at the back focal plane, which for an infinity objective
      // is where its entrance pupil is — see objectiveStopX. Its outer extent
      // follows the barrel at that point so it cannot swallow light that
      // visually passes outside the housing.
      const stopX = objectiveStopX(el.params);
      // The stop is seated in the straight rear section, so its blocking
      // annulus spans the full barrel radius. Anything inside the housing is
      // either refracted through the pupil or absorbed by the metal; only
      // light that genuinely passes outside the barrel goes by untouched.
      const stopOuter = Math.max(objectiveBarrelHalfHeightAt(el.params, stopX), outer);
      // The stop starts a hair outside the rated pupil, and the clear bore
      // matches it. A beam sized to exactly fill the pupil lands its edge rays
      // right on the boundary, and without this margin the stop — which the
      // ray reaches first — would swallow them and report a full beam as lost.
      const edge = Math.min(outer, pupil + 0.02);
      const shared = {
        effectiveFocalLength: objectiveEffectiveFocalLength(el.params),
        workingDistance: objectiveWorkingDistance(el.params),
        objectiveMediumIndex: objectiveMediumIndex(el.params),
        // A legacy >1 NA is kept in the editor so old sketches are not
        // rewritten with an invented medium. Until the author resolves
        // that medium, however, it is not a configured NA that downstream
        // sample calculations or handoffs may rely on.
        ...(objectiveMediumKey(el.params) === 'legacy'
          ? {}
          : { objectiveNA: objectiveNumericalAperture(el.params) }),
      };
      // `pupilSpan` is the segment's local y-range, so the tracer can turn a
      // hit into a distance from the barrel axis for the overfill readout.
      return [{
        // The equivalent refracting plane carries the objective's REAL focal
        // length, positioned so that collimated light focuses exactly one
        // working distance beyond the front tip. That is what makes the back
        // focal plane a true conjugate and the magnification honest. Its
        // clear aperture is the rated pupil, so NA really does set the
        // convergence angle of a beam that fills it.
        x1: lensX, y1: -edge, x2: lensX, y2: edge, kind: 'lens',
        data: {
          ...shared, f: shared.effectiveFocalLength, transEff: el.params.transEff,
          pupilRadius: pupil, pupilSpan: [-edge, edge],
          // Class-typical equivalent glass path. Real objectives vary by
          // roughly a factor of two; this is a reported estimate only and
          // never changes the equivalent-lens geometry.
          gddMaterial: 'nbk7', gddThicknessMm: 30,
        },
      },
      // The metal around the pupil. Overfilling it is normal practice — you do
      // it to reach the full rated NA — and the light that lands outside is
      // genuinely lost, so it stops here rather than sailing through as if the
      // housing were not there.
      ...(stopOuter > edge + 0.01 ? [
        { x1: stopX, y1: edge, x2: stopX, y2: stopOuter, kind: 'absorb', data: { ...shared, pupilRadius: pupil, pupilSpan: [edge, stopOuter] } },
        { x1: stopX, y1: -edge, x2: stopX, y2: -stopOuter, kind: 'absorb', data: { ...shared, pupilRadius: pupil, pupilSpan: [-edge, -stopOuter] } },
      ] : [])];
    },
  },

  // ---------------- Filters & splitters ----------------
  dichroic: {
    label: 'Dichroic mirror', category: 'Filters & Splitters', paletteOrder: 3, size: { w: 14, h: 56 },
    aliases: ['dichroic beamsplitter', 'DM', 'hot mirror', 'cold mirror', 'harmonic separator', 'wavelength splitter', 'longpass mirror', 'shortpass mirror'],
    params: [
      { key: 'dtype', label: 'Type', type: 'select', def: 'longpass', options: [['longpass', 'Longpass (transmit long λ)'], ['shortpass', 'Shortpass (transmit short λ)'], ['bandpass', 'Bandpass'], ['notch', 'Band reflector (reflect one band)']] },
      { key: 'cutoff', label: 'Cutoff (nm)', type: 'number', min: 150, max: 8000, step: 5, def: 550, show: p => p.dtype !== 'bandpass' && p.dtype !== 'notch' },
      { key: 'center', label: 'Band center (nm)', type: 'number', min: 150, max: 8000, step: 5, def: 550, show: p => p.dtype === 'bandpass' || p.dtype === 'notch' },
      { key: 'band', label: 'Band width (nm)', type: 'number', min: 1, max: 2000, step: 5, def: 50, show: p => p.dtype === 'bandpass' || p.dtype === 'notch' },
      // An output coupler's coating reflects most of the resonant band and
      // transmits the rest; 100 % is a high reflector.
      { key: 'bandRefl', label: 'Reflectivity in band (%)', type: 'number', min: 0, max: 100, step: 1, def: 100, show: p => p.dtype === 'notch' },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    size_: el => ({ w: 14, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2;
      return `<rect x="-3" y="${-L}" width="6" height="${el.params.length}" fill="#dfeef7" stroke="#5d7f96" stroke-width="1.5"/>` +
        `<line x1="-3" y1="${-L}" x2="-3" y2="${L}" stroke="#b04ad0" stroke-width="2"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2, p = el.params;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'dichroic', data: { dtype: p.dtype, cutoff: p.cutoff, center: p.center, band: p.band, bandRefl: p.bandRefl } }];
    },
  },

  filter: {
    label: 'Filter', category: 'Filters & Splitters', paletteOrder: 2, size: { w: 12, h: 42 },
    aliases: ['ND', 'ND filter', 'neutral density', 'attenuator', 'OD', 'bandpass filter', 'longpass filter', 'shortpass filter', 'notch filter', 'colour filter', 'color filter', 'interference filter', 'emission filter', 'excitation filter'],
    params: [
      { key: 'ftype', label: 'Type', type: 'select', def: 'bandpass', options: [['bandpass', 'Bandpass'], ['longpass', 'Longpass'], ['shortpass', 'Shortpass'], ['notch', 'Notch (block one band)'], ['nd', 'Neutral density']] },
      { key: 'cutoff', label: 'Cutoff (nm)', type: 'number', min: 150, max: 8000, step: 5, def: 500, show: p => p.ftype === 'longpass' || p.ftype === 'shortpass' },
      { key: 'center', label: 'Band center (nm)', type: 'number', min: 150, max: 8000, step: 5, def: 525, show: p => p.ftype === 'bandpass' || p.ftype === 'notch' },
      { key: 'band', label: 'Band width (nm)', type: 'number', min: 1, max: 2000, step: 5, def: 40, show: p => p.ftype === 'bandpass' || p.ftype === 'notch' },
      { key: 'trans', label: 'Transmission (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 0.5, show: p => p.ftype === 'nd' },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    size_: el => ({ w: 12, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2;
      const fill = el.params.ftype === 'nd' ? '#9aa0a6' : '#bfe3c9';
      return `<rect x="-2.5" y="${-L}" width="5" height="${el.params.length}" fill="${fill}" stroke="#557" stroke-width="1.5"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2, p = el.params;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'filter', data: { ftype: p.ftype, cutoff: p.cutoff, center: p.center, band: p.band, trans: p.trans } }];
    },
  },

  bs: {
    label: 'Beamsplitter', category: 'Filters & Splitters', paletteOrder: 1, size: { w: 30, h: 30 },
    aliases: ['BS', 'beam splitter', 'non-polarizing beamsplitter', 'NPBS', 'cube beamsplitter', 'plate beamsplitter', 'pellicle', '50:50', 'partial mirror'],
    size_: el => ({ w: (el.params.size || 26) + 4, h: (el.params.size || 26) + 4 }),
    params: [
      { key: 'ratio', label: 'Transmission (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 0.5 },
      { key: 'size', label: 'Cube size', type: 'optsize', def: 25.4 },
    ],
    svg(el) {
      const s = (el.params.size || 26) / 2;
      return `<rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="1.5"/>` +
        `<line x1="${-s}" y1="${s}" x2="${s}" y2="${-s}" stroke="${GLASS_S}" stroke-width="1.5"/>`;
    },
    surfaces(el) {
      const s = (el.params.size || 26) / 2;
      return [{ x1: -s, y1: s, x2: s, y2: -s, kind: 'split', data: { ratio: el.params.ratio } }];
    },
  },

  // ---------------- Polarization ----------------
  polarizer: {
    label: 'Polarizer', category: 'Polarization', size: { w: 24, h: 56 },
    aliases: ['polariser', 'linear polarizer', 'analyzer', 'analyser', 'Glan-Taylor', 'Glan-Thompson', 'wire grid polarizer', 'polarization filter', 'Malus'],
    size_: el => ({ w: 24, h: el.params.length + 6 }),
    params: [
      { key: 'pangle', label: 'Axis angle (°)', type: 'number', min: 0, max: 180, step: 5, def: 0, note: AXIS_CROSSING_NOTE },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    svg(el) {
      const L = el.params.length / 2, a = el.params.pangle;
      // The transmission axis is drawn along the lab horizontal at 0° and
      // sweeps to vertical at 90°, matching how every polarization readout in
      // the app (probe glyph, detector "Linear N°") already draws that angle.
      return `<rect x="-2.5" y="${-L}" width="5" height="${el.params.length}" fill="#cfd8e3" stroke="#54606e" stroke-width="1.4"/>` +
        `<g transform="rotate(${-a})"><circle r="8.5" fill="#fff" stroke="#54606e" stroke-width="1.2"/>` +
        `<line x1="-6" y1="0" x2="6" y2="0" stroke="#54606e" stroke-width="1.6"/>` +
        `<path d="M -8,0 L -4,-2.4 L -4,2.4 Z M 8,0 L 4,-2.4 L 4,2.4 Z" fill="#54606e"/></g>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'polarizer', data: { a: el.params.pangle } }];
    },
  },

  hwp: {
    label: 'λ/2 waveplate', category: 'Polarization', size: { w: 18, h: 56 },
    aliases: ['HWP', 'half-wave plate', 'lambda/2', 'λ/2 plate', 'waveplate', 'wave plate', 'retarder', 'polarization rotator', 'polarisation rotator'],
    size_: el => ({ w: 18, h: el.params.length + 6 }),
    params: [
      { key: 'a', label: 'Fast axis (°)', type: 'number', min: 0, max: 180, step: 5, def: 22.5, note: AXIS_CROSSING_NOTE },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    svg(el) {
      const L = el.params.length / 2;
      return `<rect x="-2.5" y="${-L}" width="5" height="${el.params.length}" fill="#f3e3c3" stroke="#a08340" stroke-width="1.4"/>` +
        `<text x="0" y="${-L - 6}" text-anchor="middle" dominant-baseline="central" font-size="8.5" fill="#7a6430" ${isFlipped(el) ? `transform="rotate(180 0 ${-L - 6})"` : ''}>λ/2</text>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'wp', data: { a: el.params.a, half: true } }];
    },
  },

  qwp: {
    label: 'λ/4 waveplate', category: 'Polarization', size: { w: 18, h: 56 },
    aliases: ['QWP', 'quarter-wave plate', 'lambda/4', 'λ/4 plate', 'waveplate', 'wave plate', 'retarder', 'circular polarization', 'circular polarisation'],
    size_: el => ({ w: 18, h: el.params.length + 6 }),
    params: [
      { key: 'a', label: 'Fast axis (°)', type: 'number', min: 0, max: 180, step: 5, def: 45, note: AXIS_CROSSING_NOTE },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    svg(el) {
      const L = el.params.length / 2;
      return `<rect x="-2.5" y="${-L}" width="5" height="${el.params.length}" fill="#e8d5ef" stroke="#8a5fa8" stroke-width="1.4"/>` +
        `<text x="0" y="${-L - 6}" text-anchor="middle" dominant-baseline="central" font-size="8.5" fill="#6a4a80" ${isFlipped(el) ? `transform="rotate(180 0 ${-L - 6})"` : ''}>λ/4</text>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'wp', data: { a: el.params.a, half: false } }];
    },
  },

  pbs: {
    label: 'Polarizing BS', category: 'Polarization', size: { w: 30, h: 30 },
    aliases: ['PBS', 'polarizing beamsplitter', 'polarizing beam splitter', 'polarising beam splitter', 'PBS cube', 'thin film polarizer', 'TFP'],
    size_: el => ({ w: (el.params.size || 26) + 4, h: (el.params.size || 26) + 4 }),
    params: [{ key: 'size', label: 'Cube size', type: 'optsize', def: 25.4 }],
    svg(el) {
      const s = (el.params.size || 26) / 2;
      return `<rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" fill="#d5e3f0" stroke="#3f6a92" stroke-width="1.6"/>` +
        `<line x1="${-s}" y1="${s}" x2="${s}" y2="${-s}" stroke="#3f6a92" stroke-width="1.6"/>` +
        `<text x="${-s}" y="${s + 8}" text-anchor="start" dominant-baseline="central" font-size="8.5" fill="#3f6a92" font-weight="600" ${isFlipped(el) ? `transform="rotate(180 ${-s} ${s + 8})"` : ''}>PBS</text>`;
    },
    surfaces(el) {
      const s = (el.params.size || 26) / 2;
      return [{ x1: -s, y1: s, x2: s, y2: -s, kind: 'pbs' }];
    },
  },

  isolator: {
    label: 'Optical isolator', category: 'Polarization', size: { w: 50, h: 26 },
    aliases: ['Faraday isolator', 'optical diode', 'back reflection protection', 'isolation', 'TGG isolator'],
    size_: el => ({ w: 50, h: (el.params.aperture || 22) + 4 }),
    params: [
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 8, max: 100, step: 2, def: 22 },
      // Step P2: the one-way gate stays the default; the physical model is
      // the device itself, an input polarizer, a 45° Faraday rotator and an
      // output polarizer (sketch/js/faraday.js).
      {
        key: 'isolatorModel', label: 'Model', type: 'select', def: 'ideal',
        options: [['ideal', 'Ideal one-way gate'], ['physical', 'Polarizers and a Faraday rotator']],
      },
      { key: 'material', label: 'Rotator material', type: 'select', def: 'tgg', options: FARADAY_MATERIAL_OPTIONS, show: p => p.isolatorModel === 'physical' },
      { key: 'verdetCustom', label: 'Verdet constant (rad/(T·m), the same at every wavelength)', type: 'number', min: -2000, max: 2000, step: 1, def: -40, show: p => p.isolatorModel === 'physical' && p.material === 'custom' },
      { key: 'designWl', label: 'Design wavelength (nm): 45° of rotation here', type: 'number', min: 200, max: 3000, step: 1, def: 1064, show: p => p.isolatorModel === 'physical' },
      { key: 'inputAxis', label: 'Input polarizer axis (°)', type: 'number', min: 0, max: 180, step: 5, def: 0, note: AXIS_CROSSING_NOTE, show: p => p.isolatorModel === 'physical' },
      { key: 'extinctionDb', label: 'Polarizer extinction ratio (dB)', type: 'number', min: 10, max: 50, step: 1, def: 40, show: p => p.isolatorModel === 'physical' },
      { key: 'isolation', label: 'Isolation', type: 'readout', wide: true, show: p => p.isolatorModel === 'physical', readout: (p, el) => isolatorReadoutText(p, el) },
    ],
    svg(el) {
      const h = (el.params.aperture || 22) / 2;
      // The physical model draws its two polarizers at the faces.
      const polarizers = el.params.isolatorModel === 'physical'
        ? `<line x1="-19" y1="${-h + 3}" x2="-19" y2="${h - 3}" stroke="#e5e7eb" stroke-width="1.6"/><line x1="19" y1="${-h + 3}" x2="19" y2="${h - 3}" stroke="#e5e7eb" stroke-width="1.6"/>`
        : '';
      return `<rect x="-23" y="${-h}" width="46" height="${2 * h}" rx="${Math.min(11, h)}" fill="#6b7280" stroke="#3f4650" stroke-width="1.5"/>` + polarizers +
        `<path d="M -12,0 L 10,0 M 10,0 L 3,-5 M 10,0 L 3,5" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    },
    surfaces: el => {
      const h = (el.params.aperture || 22) / 2;
      const p = el.params;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'isolator',
        data: p.isolatorModel === 'physical' ? {
          model: 'physical', material: p.material, verdetCustom: p.verdetCustom, designWl: p.designWl,
          inputAxis: p.inputAxis, extinctionDb: p.extinctionDb,
        } : { model: 'ideal' },
      }];
    },
  },

  // Step P2: a magneto-optic rod in an axial field. It turns the
  // polarization by θ = V·B·L, in a sense fixed by the field rather than by
  // the direction the light travels (sketch/js/faraday.js).
  faraday: {
    label: 'Faraday rotator', category: 'Polarization', size: { w: 32, h: 22 },
    aliases: ['Faraday rotator', 'magneto-optic rotator', 'magneto optic', 'Faraday effect', 'Verdet constant', 'TGG', 'terbium gallium garnet', 'non-reciprocal rotator', 'Faraday mirror'],
    size_: el => ({ w: Math.max(12, el.params.lengthMm || 20) + 12, h: (el.params.aperture || 10) + 12 }),
    params: [
      { key: 'material', label: 'Material', type: 'select', def: 'tgg', options: FARADAY_MATERIAL_OPTIONS },
      { key: 'verdetCustom', label: 'Verdet constant (rad/(T·m), the same at every wavelength)', type: 'number', min: -2000, max: 2000, step: 1, def: -40, show: p => p.material === 'custom' },
      { key: 'fieldT', label: 'Magnetic field B (T)', type: 'number', min: 0, max: 20, step: 0.05, def: 1 },
      { key: 'fieldDir', label: 'Field direction', type: 'select', def: 'along', options: [['along', 'Along the arrow'], ['against', 'Against the arrow']] },
      { key: 'lengthMm', label: 'Length L (mm)', type: 'number', min: 1, max: 200, step: 1, def: 20 },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 2, max: 60, step: 1, def: 10 },
      { key: 'rotation', label: 'Rotation θ = V·B·L', type: 'readout', wide: true, readout: (p, el) => faradayReadoutText(p, el) },
    ],
    svg(el) {
      const L = Math.max(12, el.params.lengthMm || 20) / 2, h = (el.params.aperture || 10) / 2;
      const ring = x => `<rect x="${x - 2.5}" y="${-h - 5}" width="5" height="${2 * h + 10}" rx="1.5" fill="#475569" stroke="#334155" stroke-width="1"/>`;
      const sign = el.params.fieldDir === 'against' ? -1 : 1;
      const tip = sign * (L - 6), tail = -tip;
      return `<rect x="${-L}" y="${-h}" width="${2 * L}" height="${2 * h}" fill="#d9f99d" stroke="#4d7c0f" stroke-width="1.3"/>` +
        ring(-L + 2.5) + ring(L - 2.5) +
        `<path d="M ${tail},0 L ${tip},0 M ${tip},0 L ${tip - sign * 3.5},-2.6 M ${tip},0 L ${tip - sign * 3.5},2.6" stroke="#3f6212" stroke-width="1.4" fill="none" stroke-linecap="round"/>` +
        `<text x="0" y="${-h - 9}" text-anchor="middle" dominant-baseline="central" font-size="8.5" fill="#3f6212" font-style="italic" ${isFlipped(el) ? `transform="rotate(180 0 ${-h - 9})"` : ''}>B</text>`;
    },
    surfaces(el) {
      const h = (el.params.aperture || 10) / 2;
      const p = el.params;
      return [{ x1: 0, y1: -h, x2: 0, y2: h, kind: 'faraday', data: { material: p.material, verdetCustom: p.verdetCustom, fieldT: p.fieldT, fieldDir: p.fieldDir, lengthMm: p.lengthMm } }];
    },
  },

  beamdisplacer: {
    label: 'Beam displacer', category: 'Polarization', size: { w: 34, h: 26 },
    aliases: ['beam displacer', 'polarizing beam displacer', 'calcite displacer', 'calcite beam displacer', 'YVO4', 'yttrium orthovanadate', 'walk-off', 'birefringence', 'birefringent crystal', 'uniaxial crystal', 'double refraction', 'ordinary ray', 'extraordinary ray', 'calcite'],
    size_: el => ({ w: displacerLengthMm(el.params) + 8, h: (el.params.aperture || 12) + 8 }),
    params: [
      { key: 'material', label: 'Crystal', type: 'select', def: 'calcite', options: DISPLACER_MATERIAL_OPTIONS },
      { key: 'noCustom', label: 'Ordinary index n_o (the same at every wavelength)', type: 'number', min: CUSTOM_INDEX_RANGE[0], max: CUSTOM_INDEX_RANGE[1], step: 0.001, def: 1.6557, show: p => p.material === 'custom' },
      { key: 'neCustom', label: 'Extraordinary index n_e (the same at every wavelength)', type: 'number', min: CUSTOM_INDEX_RANGE[0], max: CUSTOM_INDEX_RANGE[1], step: 0.001, def: 1.4849, show: p => p.material === 'custom' },
      { key: 'axisPlane', label: 'Optic axis', type: 'select', def: 'plane', options: [['plane', 'In the drawing plane'], ['normal', 'Perpendicular to the drawing plane']] },
      { key: 'axisDeg', label: 'Optic axis angle to the face normal (°)', type: 'number', min: -90, max: 90, step: 1, def: 45, show: p => p.axisPlane !== 'normal' },
      { key: 'lengthMm', label: 'Length L (mm)', type: 'number', min: 1, max: 100, step: 0.5, def: 10 },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 2, max: 60, step: 1, def: 12 },
      { key: 'transEff', label: 'Transmission per face (%)', type: 'number', min: 0, max: 100, step: 0.5, def: 100 },
      { key: 'walkoff', label: 'Walk-off and displacement', type: 'readout', wide: true, readout: (p, el) => displacerReadoutText(p, el) },
    ],
    svg(el) {
      const L = displacerLengthMm(el.params) / 2, h = (el.params.aperture || 12) / 2;
      const block = `<rect x="${-L}" y="${-h}" width="${2 * L}" height="${2 * h}" fill="#bae6fd" fill-opacity="0.35" stroke="#0369a1" stroke-width="1.3"/>`;
      if (el.params.axisPlane === 'normal') {
        return block + `<circle cx="0" cy="0" r="3.2" fill="none" stroke="#0c4a6e" stroke-width="1.1"/><circle cx="0" cy="0" r="1" fill="#0c4a6e"/>`;
      }
      // The optic axis, drawn at its angle to the face normal (local x),
      // clipped to the block.
      const a = (Number(el.params.axisDeg) || 0) * Math.PI / 180;
      const ux = Math.cos(a), uy = Math.sin(a);
      const reach = Math.min(Math.abs(ux) > 1e-9 ? L / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? h / Math.abs(uy) : Infinity) * 0.85;
      return block + `<line x1="${(-ux * reach).toFixed(2)}" y1="${(-uy * reach).toFixed(2)}" x2="${(ux * reach).toFixed(2)}" y2="${(uy * reach).toFixed(2)}" stroke="#0c4a6e" stroke-width="1.1" stroke-dasharray="2.5 1.8"/>`;
    },
    surfaces(el) {
      const p = el.params;
      const x = displacerLengthMm(p) / 2, y = (p.aperture || 12) / 2;
      const a = (Number(p.axisDeg) || 0) * Math.PI / 180;
      const data = {
        material: p.material, noCustom: p.noCustom, neCustom: p.neCustom,
        axisInPlane: p.axisPlane !== 'normal',
        ...(p.axisPlane !== 'normal' ? { axisLocal: { x: 10 * Math.cos(a), y: 10 * Math.sin(a) } } : {}),
        transmission: surfaceTransmission({ transEff: p.transEff ?? 100 }),
      };
      return [
        { x1: -x, y1: -y, x2: x, y2: -y, kind: 'uniaxial', data: { ...data, topologyKey: 'edge-0' } },
        { x1: x, y1: -y, x2: x, y2: y, kind: 'uniaxial', data: { ...data, topologyKey: 'edge-1' } },
        { x1: x, y1: y, x2: -x, y2: y, kind: 'uniaxial', data: { ...data, topologyKey: 'edge-2' } },
        { x1: -x, y1: y, x2: -x, y2: -y, kind: 'uniaxial', data: { ...data, topologyKey: 'edge-3' } },
      ];
    },
  },

  // ---------------- Dispersive elements ----------------
  grating: {
    label: 'Diffraction grating', category: 'Dispersive elements', size: { w: 16, h: 56 },
    aliases: ['ruled grating', 'holographic grating', 'blazed grating', 'reflection grating', 'transmission grating', 'grating equation', 'lines per mm'],
    params: [
      { key: 'lines', label: 'Lines / mm', type: 'number', min: 50, max: 3600, step: 50, def: 600 },
      { key: 'orders', label: 'Orders (e.g. -1,0,1)', type: 'text', def: '1' },
      { key: 'transmissive', label: 'Transmissive', type: 'checkbox', def: false },
      // What a diffracted order keeps of the power its share brings, per
      // bounce: a compressor's four bounces at 90 % pass 66 %. The rest is
      // lost (absorbed or sent to orders not traced). 100 % keeps scenes
      // saved before the setting existed as they were.
      { key: 'efficiency', label: 'Diffraction efficiency per order (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    size_: el => ({ w: 16, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2;
      let ticks = '';
      for (let y = -L + 3; y <= L - 3; y += 5) ticks += `<line x1="0" y1="${y}" x2="4" y2="${y}" stroke="#333" stroke-width="1"/>`;
      return `<rect x="0" y="${-L}" width="6" height="${el.params.length}" fill="#e8e0f0" stroke="#5d5575" stroke-width="1.5"/>` + ticks;
    },
    surfaces(el) {
      const L = el.params.length / 2, p = el.params;
      const orders = [...new Set(String(p.orders).split(',').map(s => parseInt(s.trim(), 10)).filter(n => Number.isFinite(n)))].slice(0, 21);
      const efficiency = Math.min(1, Math.max(0.01, (Number(p.efficiency) || 100) / 100));
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'grating', data: { d: 1e6 / p.lines, orders: orders.length ? orders : [1], transmissive: p.transmissive, efficiency } }];
    },
  },

  slit: {
    label: 'Slit', category: 'Beam Block', size: { w: 10, h: 56 },
    aliases: ['aperture', 'iris', 'iris diaphragm', 'diaphragm', 'pinhole', 'aperture stop', 'spatial filter'],
    params: [
      { key: 'gap', label: 'Gap (mm)', type: 'number', min: 0.5, max: 60, step: 0.5, def: 8 },
      { key: 'length', label: 'Plate size', type: 'optsize', def: 50.8 },
    ],
    size_: el => ({ w: 10, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2, g = Math.min(L, el.params.gap / 2);
      if (g >= L) return '';
      return `<rect x="-2.5" y="${-L}" width="5" height="${L - g}" fill="#333"/>` +
        `<rect x="-2.5" y="${g}" width="5" height="${L - g}" fill="#333"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2, g = Math.min(L, el.params.gap / 2);
      if (g >= L) return [];
      return [
        { x1: 0, y1: -L, x2: 0, y2: -g, kind: 'absorb' },
        { x1: 0, y1: g, x2: 0, y2: L, kind: 'absorb' },
      ];
    },
  },

  prism: {
    label: 'Prism', category: 'Dispersive elements', size: { w: 44, h: 44 },
    aliases: ['dispersive prism', 'dispersing prism', 'equilateral prism', 'Brewster prism', 'glass prism'],
    size_: el => { const g = prismGeometry(el); return { w: g.width + 6, h: g.height + 6 }; },
    params: [
      { key: 'apex', label: 'Apex angle (°)', type: 'number', min: 10, max: 80, step: 5, def: 60 },
      { key: 'psize', label: 'Size', type: 'optsize', def: 25.4 },
      { key: 'material', label: 'Glass', type: 'select', def: 'nbk7', options: GLASS_OPTIONS },
    ],
    svg(el) {
      const g = prismGeometry(el);
      return `<path d="M ${g.top.x},${g.top.y} L ${g.left.x},${g.left.y} L ${g.right.x},${g.right.y} Z" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="1.5"/>`;
    },
    surfaces(el) {
      const { left, top, right } = prismGeometry(el);
      // Fresnel at each face, from its real angle and the light's
      // polarization (docs/physics/prism-fresnel.md).
      const data = { material: el.params.material, fresnel: true };
      return [
        { x1: left.x, y1: left.y, x2: top.x, y2: top.y, kind: 'refract', data: { ...data, topologyKey: 'edge-0' } },
        { x1: top.x, y1: top.y, x2: right.x, y2: right.y, kind: 'refract', data: { ...data, topologyKey: 'edge-1' } },
        { x1: right.x, y1: right.y, x2: left.x, y2: left.y, kind: 'refract', data: { ...data, topologyKey: 'edge-2' } },
      ];
    },
  },

  freeglass: {
    label: 'Freeform glass', category: 'Dispersive elements', paletteOrder: 3,
    aliases: ['custom prism', 'polygon glass', 'arbitrary glass', 'glass polygon', 'curved glass', 'circular arc glass'],
    construction: { kind: 'polygon', pointsKey: 'vertices', minPoints: 3, circularArcs: true },
    size_(el) {
      const b = boundaryBounds(freeglassPoints(el));
      return { w: b.x1 - b.x0 + 6, h: b.y1 - b.y0 + 6 };
    },
    params: [
      { key: 'vertices', label: 'Boundary points', type: 'boundary', def: FREEGLASS_DEFAULT, hidden: true },
      { key: 'scale', label: 'Overall scale', type: 'number', min: 0.1, max: 10, step: 0.05, def: 1 },
      { key: 'material', label: 'Glass model', type: 'select', def: 'constant', options: [['constant', 'Constant index'], ...GLASS_OPTIONS] },
      { key: 'ior', label: 'Refractive index', type: 'number', min: 1.01, max: 2.5, step: 0.01, def: 1.5, show: p => p.material === 'constant' },
      surfaceModelParam(),
      { key: 'transEff', label: 'Per-surface transmission (%)', type: 'number', min: 0, max: 100, step: 1, def: 98, show: usesTransmission },
    ],
    svg(el) {
      const path = boundaryPathData(freeglassPoints(el));
      return `<path d="${path}" fill="${GLASS}" fill-opacity="0.72" stroke="${GLASS_S}" stroke-width="1.5" stroke-linejoin="round"/>`;
    },
    surfaces(el) {
      const points = freeglassPoints(el);
      const material = isDispersiveGlass(el.params.material) ? el.params.material : undefined;
      return boundarySegments(points).map((segment, i) => ({
        x1: segment.a.x, y1: segment.a.y, x2: segment.b.x, y2: segment.b.y, kind: 'refract',
        data: {
          material, ior: el.params.ior, ...glassSurfaceData(el.params),
          topologyKey: `edge-${i}`,
          ...(segment.kind === 'arc'
            ? { arcPoint: { x: segment.through.x, y: segment.through.y } }
            : {}),
        },
      }));
    },
    editPoints: {
      get: freeglassPoints,
      candidate: freeglassEditCandidate,
      hint: 'blue anchors and purple curve nodes reshape the boundary',
    },
    hitTest(el, localPoint, tolerance = 4) {
      const points = freeglassPoints(el);
      const sampled = sampleBoundary(points, { maxAngle: Math.PI / 90 });
      return pointInBoundary(localPoint, points)
        || sampled.some((a, i) => distToSegment(localPoint, a, sampled[(i + 1) % sampled.length]) <= tolerance);
    },
    containsLocal(el, localPoint) { return pointInBoundary(localPoint, freeglassPoints(el)); },
    refractiveIndex(el, wavelength = 550) {
      return glassIndex(el.params.material, wavelength)
        ?? Math.min(2.5, Math.max(1.01, el.params.ior || 1.5));
    },
  },

  diffuser: {
    label: 'Diffuser', category: 'Dispersive elements', size: { w: 14, h: 56 },
    aliases: ['diffusor', 'ground glass', 'scattering plate', 'engineered diffuser', 'scatterer'],
    scattering: true,
    size_: el => ({ w: 14, h: el.params.length + 6 }),
    params: [
      { key: 'div', label: 'Divergence (°)', type: 'number', min: 0.5, max: 40, step: 0.5, def: 8 },
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
    ],
    svg(el) {
      const L = el.params.length / 2;
      let rough = `M -3,${-L}`;
      for (let y = -L; y < L - 1; y += 3) rough += ` L ${-3 - (y % 6 === 0 ? 1.8 : 0.4)},${y + 1.5}`;
      rough += ` L -3,${L}`;
      return `<rect x="-3" y="${-L}" width="6" height="${el.params.length}" fill="#eceef1" stroke="#6b7280" stroke-width="1.3"/>` +
        `<path d="${rough}" fill="none" stroke="#6b7280" stroke-width="1"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{ x1: 0, y1: -L, x2: 0, y2: L, kind: 'diffuser', data: { div: el.params.div } }];
    },
  },

  // ---------------- Wavefront shaping ----------------
  slm: {
    label: 'SLM', category: 'Wavefront Shaping', size: { w: 30, h: 50 },
    aliases: ['spatial light modulator', 'LCOS', 'liquid crystal', 'hologram', 'holographic beam shaping', 'beam shaping'],
    scattering: true,
    snapPt: { x: -9, y: 0 }, // active face
    params: [
      { key: 'transmissive', label: 'Transmissive', type: 'checkbox', def: false },
      { key: 'length', label: 'Active size (mm)', type: 'number', min: 10, max: 100, step: 2, def: 40 },
      { key: 'zeroOrder', label: '0th-order reflection', type: 'checkbox', def: false },
      { key: 'zeroFrac', label: '0th-order fraction (0–1)', type: 'number', min: 0.01, max: 0.9, step: 0.01, def: 0.1, show: p => p.zeroOrder },
      layersParam,
    ],
    size_: el => ({ w: 30, h: el.params.length + 10 }),
    svg(el) {
      const L = el.params.length / 2;
      let px = '';
      for (let y = -L + 2; y < L - 1; y += 5) px += `<line x1="-11" y1="${y}" x2="-7" y2="${y}" stroke="#4ac0b0" stroke-width="2.5"/>`;
      return `<rect x="-9" y="${-L - 3}" width="20" height="${el.params.length + 6}" rx="2" fill="#3a4750" stroke="#222b31" stroke-width="1.5"/>` + px +
        `<text x="3" y="0" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="600" fill="#fff" transform="rotate(${sideTextRot(el)} 3 0)">SLM</text>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      const body = el.params.transmissive ? [] : shaperBody(-9, 11, L, L + 3);
      return [{
        x1: -9, y1: -L, x2: -9, y2: L, kind: 'shaper',
        data: {
          layers: el.params.layers || [], length: el.params.length, transmissive: !!el.params.transmissive,
          zeroOrder: !!el.params.zeroOrder, zeroFrac: el.params.zeroFrac || 0.1,
        },
      }, ...body];
    },
  },

  // The same phase-shaping engine as the SLM, but built the way a metasurface
  // actually is: a patterned layer on a thin transparent carrier, working in
  // transmission. The optics are shared deliberately -- a metasurface and an
  // LCOS panel differ in how the phase is fixed, not in what a phase profile
  // does to a ray.
  metasurface: {
    label: 'Metasurface', category: 'Wavefront Shaping', size: { w: 10, h: 50 },
    scattering: true,
    aliases: ['meta-optic', 'metasurface phase plate', 'flat optic', 'nanostructured surface'],
    snapPt: { x: 0, y: 0 },
    params: [
      { key: 'transmissive', label: 'Transmissive', type: 'checkbox', def: true },
      { key: 'length', label: 'Active size (mm)', type: 'number', min: 4, max: 100, step: 2, def: 30 },
      { key: 'zeroOrder', label: 'Undiffracted 0th order', type: 'checkbox', def: false },
      { key: 'zeroFrac', label: '0th-order fraction (0–1)', type: 'number', min: 0.01, max: 0.9, step: 0.01, def: 0.1, show: p => p.zeroOrder },
      layersParam,
    ],
    size_: el => ({ w: 10, h: el.params.length + 8 }),
    svg(el) {
      const L = el.params.length / 2;
      // A thin transparent carrier with the patterned layer sitting on its
      // input face -- the way these are made, and what tells it apart from
      // the SLM's opaque panel at a glance.
      const substrate = `<rect x="-1.4" y="${-L}" width="2.8" height="${2 * L}" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="0.9"/>`;
      const layer = `<rect x="-2.9" y="${-L}" width="1.5" height="${2 * L}" fill="#f2c230" stroke="#a67c06" stroke-width="0.7"/>`;
      // Meta-atom ticks: dense, and finer than any drawn feature elsewhere,
      // because subwavelength structure is the whole point of the surface.
      let atoms = '';
      for (let y = -L + 1.2; y < L - 0.6; y += 2.2) {
        atoms += `<line x1="-2.6" y1="${y.toFixed(2)}" x2="-1.7" y2="${y.toFixed(2)}" stroke="#7a5a04" stroke-width="0.5"/>`;
      }
      return substrate + layer + atoms;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      // Reflective mode needs a body behind the surface, exactly as the SLM
      // does; in transmission the carrier is clear and nothing blocks.
      const body = el.params.transmissive ? [] : shaperBody(-2.9, 1.4, L, L + 2);
      return [{
        x1: 0, y1: -L, x2: 0, y2: L, kind: 'shaper',
        data: {
          layers: el.params.layers || [], length: el.params.length,
          transmissive: el.params.transmissive !== false,
          zeroOrder: !!el.params.zeroOrder, zeroFrac: el.params.zeroFrac || 0.1,
        },
      }, ...body];
    },
  },
  dmd: {
    label: 'DMD', category: 'Wavefront Shaping', size: { w: 30, h: 50 },
    aliases: ['digital micromirror device', 'micromirror array', 'DLP', 'binary pattern', 'structured illumination'],
    snapPt: { x: -9, y: 0 }, // active face
    params: [
      { key: 'length', label: 'Active size (mm)', type: 'number', min: 10, max: 100, step: 2, def: 40 },
      { key: 'tilt', label: 'Micromirror tilt (°)', type: 'number', min: 1, max: 20, step: 0.5, def: 12 },
      { key: 'pitch', label: 'Pattern pitch (mm)', type: 'number', min: 1, max: 40, step: 0.5, def: 8 },
      { key: 'duty', label: 'ON fraction (0–1)', type: 'number', min: 0.05, max: 0.95, step: 0.05, def: 0.5 },
      { key: 'routeOff', label: 'Show OFF order', type: 'checkbox', def: false },
    ],
    size_: el => ({ w: 30, h: el.params.length + 10 }),
    svg(el) {
      const L = el.params.length / 2;
      let mm = '';
      for (let y = -L + 4; y < L - 2; y += 6) mm += `<line x1="-11" y1="${y + 2}" x2="-7" y2="${y - 2}" stroke="#cfd6dd" stroke-width="1.6"/>`;
      return `<rect x="-9" y="${-L - 3}" width="20" height="${el.params.length + 6}" rx="2" fill="#2e3a42" stroke="#1b2329" stroke-width="1.5"/>` + mm +
        `<text x="3" y="0" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="600" fill="#fff" transform="rotate(${sideTextRot(el)} 3 0)">DMD</text>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{
        x1: -9, y1: -L, x2: -9, y2: L, kind: 'dmd',
        data: {
          length: el.params.length, tilt: el.params.tilt, pitch: el.params.pitch,
          duty: el.params.duty, routeOff: el.params.routeOff,
        },
      }, ...shaperBody(-9, 11, L, L + 3)];
    },
  },

  dm: {
    label: 'Deformable mirror', category: 'Wavefront Shaping', size: { w: 22, h: 56 },
    aliases: ['DM', 'adaptive optics', 'AO', 'tip tilt', 'tip-tilt mirror', 'defocus', 'wavefront correction'],
    params: [
      { key: 'length', label: 'Aperture (mm)', type: 'number', min: 10, max: 100, step: 2, def: 50 },
      { key: 'f', label: 'Defocus focal length (mm)', type: 'number', min: -3000, max: 3000, step: 5, def: 200 },
      { key: 'steer', label: 'Tip / tilt (°)', type: 'number', min: -30, max: 30, step: 0.5, def: 0 },
    ],
    size_: el => ({ w: 22, h: el.params.length + 6 }),
    svg(el) {
      const L = el.params.length / 2;
      // wavy membrane
      const nW = Math.max(3, Math.round(el.params.length / 12));
      const step = el.params.length / nW;
      let d = `M 0,${-L}`, side = 1;
      for (let i = 0; i < nW; i++) {
        const y = -L + i * step;
        d += ` Q ${3 * side},${y + step / 2} 0,${y + step}`;
        side = -side;
      }
      let act = '';
      for (let y = -L + 2; y < L - 4; y += 7) act += `<rect x="4" y="${y}" width="4" height="4" fill="#8d98a5"/>`;
      return `<rect x="8" y="${-L}" width="4" height="${el.params.length}" fill="#4d565f"/>` + act +
        `<path d="${d}" fill="none" stroke="#444" stroke-width="2.5"/>`;
    },
    surfaces(el) {
      const L = el.params.length / 2;
      return [{
        x1: 0, y1: -L, x2: 0, y2: L, kind: 'dm',
        data: { f: el.params.f, steer: el.params.steer },
      }, ...shaperBody(0, 12, L, L)];
    },
  },

  // ---------------- Detectors ----------------
  detector: {
    label: 'Photodetector', category: 'Detectors', readoutKind: 'detector', size: { w: 40, h: 30 },
    snapPt: { x: -19, y: 0 }, // entrance window
    dataPort: { x: 20, y: 0 },
    size_: el => ({ w: 40, h: (el.params.aperture || 26) + 4 }),
    params: [{ key: 'aperture', label: 'Sensor height (mm)', type: 'number', min: 6, max: 120, step: 2, def: 26 }],
    svg(el) {
      const h = el.params.aperture || 26, bar = Math.max(2, h - 8); // aperture min 6 would give a negative bar
      return boxSVG(36, h, '#4b5563', '#2b333d', 'PD', null, isFlipped(el)) +
        `<rect x="-19.5" y="${-bar / 2}" width="3" height="${bar}" fill="#93c5fd" stroke="#2b333d" stroke-width="1"/>` +
        signalLamp(el, 11, -h / 2 + 5);
    },
    surfaces: el => detectorSurfaces(38, el.params.aperture || 26, 'Photodetector'),
  },

  pmt: {
    label: 'PMT', category: 'Detectors', readoutKind: 'pmt', size: { w: 54, h: 30 },
    snapPt: { x: -25, y: 0 }, // entrance window
    dataPort: { x: 27, y: 0 },
    size_: el => ({ w: 54, h: (el.params.aperture || 26) + 4 }),
    // Gain and the dark floor both span decades, so each stores a plain
    // multiplier (unchanged on disk, so old sketches keep their exact values)
    // and is edited through a base-10 exponent slider — the axis a real PMT
    // datasheet plots them on, and the only one a 1..10⁷ range is usable at.
    params: [
      { key: 'aperture', label: 'Photocathode height (mm)', type: 'number', min: 6, max: 120, step: 2, def: 26 },
      { key: 'gain', label: 'Electron gain', type: 'number', min: 1, max: PMT_MAX_GAIN, step: 1, def: 1e4, hidden: true },
      {
        key: 'gainLog', label: 'Gain (×10ⁿ)', type: 'derived', min: 0, max: 7, step: 0.1,
        get: p => Math.round(Math.log10(pmtGain(p)) * 10) / 10,
        set: (p, value) => { p.gain = pmtGainFromLog(value); },
      },
      { key: 'gainReadout', label: 'Electron gain', type: 'readout', readout: p => `×${formatSignal(pmtGain(p))}` },
      { key: 'darkInput', label: 'Equivalent dark input', type: 'number', min: 0, max: 1, step: 1e-9, def: 1e-5, hidden: true },
      {
        key: 'darkLog', label: 'Dark floor (10ⁿ a.u.)', type: 'derived', min: -8, max: -2, step: 0.1,
        get: p => Math.round(Math.log10(pmtDarkInput(p)) * 10) / 10,
        set: (p, value) => { p.darkInput = pmtDarkFromLog(value); },
      },
      { key: 'saturation', label: 'Max output (a.u.)', type: 'number', min: 1, max: 1e7, step: 10, def: 1e4 },
    ],
    svg(el) {
      const h = el.params.aperture || 26, bar = Math.max(2, h - 8); // aperture min 6 would give a negative bar
      return `<rect x="-25" y="${-h / 2}" width="50" height="${h}" rx="${Math.min(13, h / 2)}" fill="#4b5563" stroke="#2b333d" stroke-width="1.5"/>` +
        `<rect x="-27" y="${-bar / 2}" width="4" height="${bar}" fill="#93c5fd" stroke="#2b333d" stroke-width="1"/>` +
        `<text x="2" y="0" ${isFlipped(el) ? 'transform="rotate(180 2 0)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="600" fill="#fff">PMT</text>` +
        signalLamp(el, 16, -h / 2 + 6);
    },
    surfaces: el => detectorSurfaces(52, el.params.aperture || 26, 'PMT', {
      gain: pmtGain(el.params), saturation: el.params.saturation, darkInput: pmtDarkInput(el.params),
    }),
  },

  camera: {
    label: 'Camera', category: 'Detectors', readoutKind: 'camera', size: { w: 44, h: 34 },
    snapPt: { x: -22, y: 0 }, // sensor face
    dataPort: { x: 22, y: 0 },
    size_: el => ({ w: 44, h: (el.params.ch || 30) + 4 }),
    params: [
      { key: 'ch', label: 'Sensor height (mm)', type: 'number', min: 20, max: 150, step: 2, def: 30 },
      { key: 'pixels', label: 'Sensor pixels (1D)', type: 'number', min: 8, max: 64, step: 1, def: 24 },
      { key: 'interference', label: 'Coherent interference', type: 'checkbox', def: true },
      // Auto-fit shows the profile's shape whatever its magnitude, which
      // hides the magnitude entirely: a port carrying 1% of the light draws
      // the same curve as one carrying all of it. Absolute scales the curve
      // by the total reading instead, so a weak port looks weak -- the whole
      // point when two ports are meant to be compared against each other.
      {
        key: 'profileScale', label: 'Profile height', type: 'select', def: 'absolute',
        options: [['absolute', 'Absolute — height tracks the reading'], ['fit', 'Auto-fit — normalize to this profile\u2019s peak']],
      },
    ],
    svg(el) {
      const h = el.params.ch || 30;
      return boxSVG(40, h, '#4b5563', '#2b333d', 'CAM', null, isFlipped(el)) +
        `<rect x="-24" y="${-Math.max(2, h - 16) / 2}" width="5" height="${Math.max(2, h - 16)}" fill="#333" stroke="#2b333d"/>` +
        signalLamp(el, 13, -h / 2 + 7);
    },
    surfaces: el => detectorSurfaces(44, el.params.ch || 30, 'Camera sensor', {
      pixels: el.params.pixels,
      interference: el.params.interference !== false,
      profileScale: el.params.profileScale === 'fit' ? 'fit' : 'absolute',
    }),
  },

  eye: {
    label: 'Human eye', category: 'Detectors', readoutKind: 'retina', size: { w: 36, h: 36 },
    aliases: ['eye', 'retina', 'eye model', 'cornea', 'vision', 'observer'],
    snapPt: { x: -15, y: 0 }, // pupil
    dataPort: el => ({ x: (el.params.diameter || 30) / 2 + 3, y: 0 }),
    size_: el => ({ w: (el.params.diameter || 30) + 6, h: (el.params.diameter || 30) + 6 }),
    params: [
      // A reduced eye in air: one thin lens at the pupil, the retina one eye
      // length behind it. The defaults are the textbook 60 D eye, whose
      // air-equivalent length is 1000/60 = 16.7 mm. Sketches saved before
      // these defaults (30 mm eye, 12 mm pupil, 30 mm focal length) load at
      // the values they were drawn with.
      { key: 'diameter', label: 'Eye length (mm)', type: 'number', min: EYE_MIN_LENGTH_MM, max: 60, step: 0.1, slider: true, def: EYE_DEFAULT_LENGTH_MM, migrate: () => 30 },
      { key: 'pupil', label: 'Pupil diameter (mm)', type: 'number', min: 1, max: EYE_MAX_PUPIL_MM, step: 0.5, def: 4, migrate: () => 12 },
      {
        key: 'powerUnit', label: 'Optical power as', type: 'select', def: 'mm',
        options: [['mm', 'Focal length (mm)'], ['D', 'Dioptres (D)']],
      },
      {
        key: 'focus', label: 'Lens focal length (mm)', type: 'number', min: EYE_MIN_FOCUS_MM, max: EYE_MAX_FOCUS_MM, step: 0.1, slider: true,
        def: EYE_DEFAULT_LENGTH_MM, migrate: () => 30, show: p => p.powerUnit !== 'D',
      },
      // The dioptre field is a view of the same focal length, so a sketch
      // stores one number whichever unit it was edited in.
      {
        key: 'powerD', label: 'Eye power (D)', type: 'derived',
        min: Math.round(1000 / EYE_MAX_FOCUS_MM * 4) / 4, max: Math.round(1000 / EYE_MIN_FOCUS_MM * 4) / 4, step: 0.25, slider: true,
        get: p => Math.round(eyePowerD(p) * 100) / 100,
        set: (p, value) => {
          const D = Number(value);
          if (Number.isFinite(D) && D > 0) p.focus = Math.min(EYE_MAX_FOCUS_MM, Math.max(EYE_MIN_FOCUS_MM, 1000 / D));
        },
        show: p => p.powerUnit === 'D',
      },
      { key: 'refraction', label: 'Refractive error', type: 'readout', wide: true, readout: p => eyeRefractionLabel(p) },
      { key: 'retinalReflectivity', label: 'Retinal reflectivity (%)', type: 'number', min: 0, max: 100, step: 0.1, slider: true, def: 0 },
      {
        key: 'retinalDiffuse', label: 'Diffuse share of reflection (%)', type: 'number', min: 0, max: 100, step: 1, def: 0,
        show: p => Number(p.retinalReflectivity) > 0,
      },
    ],
    svg(el) {
      const scale = (el.params.diameter || 30) / 30;
      return `<g transform="scale(${scale})"><circle r="15" fill="#fff" stroke="#4d565f" stroke-width="1.5"/>` +
        // cornea bulge over the pupil
        `<path d="M -14.2,-7 Q -21,0 -14.2,7" fill="rgba(160,200,240,0.45)" stroke="#4a7fa8" stroke-width="1.2"/>` +
        // iris above and below the pupil
        `<path d="M -14.5,-9 L -10.5,-5.5" stroke="#7a5230" stroke-width="2.4" stroke-linecap="round"/>` +
        `<path d="M -14.5,9 L -10.5,5.5" stroke="#7a5230" stroke-width="2.4" stroke-linecap="round"/>` +
        // crystalline lens
        `<ellipse cx="-8.5" cy="0" rx="3" ry="6.5" fill="#cfe4f5" stroke="#4a7fa8" stroke-width="1"/>` +
        // retina
        `<path d="M 7,-13 A 15 15 0 0 1 7,13" fill="none" stroke="#c86a6a" stroke-width="2.5"/></g>`;
    },
    surfaces(el) {
      // the pupil acts as an ideal lens that focuses collimated light onto
      // the retina; the rest of the eyeball absorbs. The retina may send part
      // of the light back towards the pupil, so the outside of the back wall
      // is a separate absorber just behind it: light arriving from behind the
      // eye stops there instead of reaching (and reflecting off) the retina.
      const scale = (el.params.diameter || 30) / 30;
      const radius = 15 * scale, retina = 13 * scale, back = radius + 0.5 * scale;
      // The traced pupil is the one the control sets: the shortest eye
      // (EYE_MIN_LENGTH_MM) still leaves room for the largest pupil inside the
      // front wall, so the cap below only guards malformed input.
      const h = Math.min(radius * 0.8, Math.max(0.05, Number(el.params.pupil) / 2 || 0.05));
      return [
        { x1: -radius, y1: -h, x2: -radius, y2: h, kind: 'lens', data: { f: el.params.focus } },
        { x1: -radius, y1: -radius, x2: -radius, y2: -h, kind: 'absorb' },
        { x1: -radius, y1: h, x2: -radius, y2: radius, kind: 'absorb' },
        { x1: -radius, y1: -radius, x2: back, y2: -radius, kind: 'absorb' },
        { x1: -radius, y1: radius, x2: back, y2: radius, kind: 'absorb' },
        {
          x1: radius, y1: -retina, x2: radius, y2: retina, kind: 'retina',
          data: {
            aperture: 2 * retina, detectorType: 'Retina',
            refl: el.params.retinalReflectivity ?? 0, diffuse: el.params.retinalDiffuse ?? 0,
            // where the pupil is, seen from the retina: diffusely scattered
            // light is only sent towards the part of the eye it can leave by
            pupilDistance: 2 * radius, pupilHalf: h,
          },
        },
        { x1: back, y1: -radius, x2: back, y2: radius, kind: 'absorb' },
      ];
    },
  },

  display: {
    label: 'Sensor display', category: 'Detectors', paletteOrder: 10, size: { w: 98, h: 72 },
    aliases: ['screen', 'monitor', 'readout', 'oscilloscope', 'data acquisition', 'DAQ'],
    rotatable: false,
    paramsTitle: 'Signal connection',
    size_: el => {
      const scale = displayRenderScale(el.params.displayScale);
      return { w: 98 * scale, h: 72 * scale };
    },
    params: [
      { key: 'sensorId', label: 'Sensor input', type: 'sensor', def: '' },
      { key: 'displayScale', label: 'Display scale', type: 'number', min: 0.25, max: 1.5, step: 0.05, def: 1 },
      { key: 'screenOn', label: 'Power', type: 'checkbox', def: true, hidden: true },
      { key: 'displayView', label: 'View', type: 'select', def: 'main', options: [['main', 'Primary'], ['spectrum', 'Wavelength samples'], ['detail', 'Detail']], hidden: true },
    ],
    directHint: 'Use the blue handles to resize · PWR, INPUT, and VIEW operate directly on the display.',
    svg: displayScreenSVG,
    surfaces: () => [],
  },

  beamdump: {
    label: 'Beam dump', category: 'Beam Block', size: { w: 24, h: 26 },
    aliases: ['beam stop', 'beam block', 'beam trap', 'absorber', 'dump'],
    size_: el => ({ w: 24, h: (el.params.aperture || 22) + 4 }),
    params: [{ key: 'aperture', label: 'Absorber height (mm)', type: 'number', min: 6, max: 120, step: 2, def: 22 }],
    svg(el) {
      const h = (el.params.aperture || 22) / 2;
      return `<path d="M -10,${-h} L 10,${-h} L 10,${h} L -10,${h} Z M -10,${-h} L 4,0 L -10,${h}" fill="#26292e" stroke="#111" stroke-width="1.5"/>`;
    },
    surfaces: el => rectAbsorb(20, el.params.aperture || 22),
  },

  // ---------------- Modulators & misc ----------------
  aom: {
    label: 'AOM', category: 'Modulators', paletteGroup: 'Acousto-optic', paletteOrder: 0, size: { w: 44, h: 30 },
    aliases: ['acousto-optic modulator', 'acousto optic modulator', 'Bragg cell', 'RF modulator', 'shutter', 'pulse picker'],
    size_: el => ({ w: 44, h: (el.params.aperture || 26) + 4 }),
    params: [
      { key: 'aperture', label: 'Active aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 26 },
      { key: 'deflect', label: 'Deflection (°)', type: 'number', min: -45, max: 45, step: 0.5, def: 4 },
      { key: 'zero', label: 'Keep 0th order', type: 'checkbox', def: false },
      // The crystal's diffraction efficiency, named for what it does to the
      // beam you watch: it is the fraction that can be switched, so it sets
      // how completely each order turns on and off. At 1 both orders swing
      // the full way; at 0.5 the diffracted order only reaches half height
      // and the undiffracted one only falls to half.
      { key: 'eff', label: 'Modulation efficiency (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 0.85 },
      { key: 'modulate', label: 'Modulate RF drive', type: 'checkbox', def: false },
      // Named for the waveform driving the RF, the way a function generator
      // labels them. A square drive switches the diffracted order fully on and
      // off, so it alone has an on fraction; the two continuous shapes sweep
      // the drive amplitude instead and are described by a depth.
      {
        key: 'modShape', label: 'Modulation waveform', type: 'select', def: 'square',
        options: [['square', 'Square'], ['sine', 'Sine'], ['sawtooth', 'Sawtooth / triangle']],
        show: p => p.modulate,
      },
      { key: 'modFreqMHz', label: 'Modulation frequency (MHz)', type: 'number', min: 0.000001, max: 1000, step: 0.001, def: 1, show: p => p.modulate },
      // Duty cycle is a square-wave property: the fraction of the period the
      // drive is on. A sine has no such thing, and a ramp's shape is set by
      // how much of the period it spends rising instead.
      { key: 'chopDuty', label: 'Duty cycle (0–1)', type: 'number', min: 0.05, max: 0.95, step: 0.05, def: 0.5, show: p => p.modulate && p.modShape === 'square' },
      // The symmetry knob a function generator puts on its ramp output:
      // 1 is the rising sawtooth, 0 the falling one, 0.5 a triangle.
      { key: 'modSymmetry', label: 'Rise fraction (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 1, show: p => p.modulate && p.modShape === 'sawtooth' },
      { key: 'modDepth', label: 'Modulation depth (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 1, show: p => p.modulate && p.modShape !== 'square' },
      { key: 'phaseNs', label: 'Modulation offset (ns)', type: 'number', min: -1000000, max: 1000000, step: 0.1, def: 0, show: p => p.modulate },
      // A beam drawn as a steady line says nothing about an RF drive being
      // switched on and off -- the gating is real, but at megahertz it lives
      // entirely in the temporal model. Drawing the diffracted order in
      // chunks is the same schematic footprint the chopper already uses for
      // gated CW light, and it only affects the drawing: the traced power and
      // every detector reading are untouched either way. Square gating only;
      // the continuous shapes sweep the drive smoothly and have no on/off
      // edges to chunk.
      {
        key: 'drawChopped', label: 'Draw gated beam chopped', type: 'checkbox', def: true,
        show: p => p.modulate && p.modShape === 'square',
      },
    ],
    svg(el) { return boxSVG(40, el.params.aperture || 26, '#c9b458', '#8a7a2e', 'AOM', '#3d3616', isFlipped(el)); },
    surfaces(el) {
      const p = el.params;
      return [{
        x1: 0, y1: -(p.aperture || 26) / 2, x2: 0, y2: (p.aperture || 26) / 2, kind: 'aom',
        data: {
          deflect: p.deflect, zero: p.zero, eff: p.eff,
          gate: p.modulate ? {
            frequencyMHz: p.modFreqMHz, duty: p.chopDuty, phaseNs: p.phaseNs,
            shape: p.modShape, depth: p.modDepth, symmetry: p.modSymmetry,
            drawChopped: p.drawChopped !== false,
          } : null,
        },
      }];
    },
  },

  aod: {
    label: 'AOD', category: 'Modulators', paletteGroup: 'Acousto-optic', paletteOrder: 1, size: { w: 44, h: 30 },
    aliases: ['acousto-optic deflector', 'acousto optic deflector', 'beam scanner', 'non-mechanical scanner'],
    size_: el => ({ w: 44, h: (el.params.aperture || 10) + 4 }),
    params: [
      { key: 'aperture', label: 'Active aperture (mm)', type: 'number', min: 2, max: 100, step: 1, def: 10 },
      { key: 'designWavelength', label: 'Design wavelength (nm)', type: 'number', min: 200, max: 12000, step: 1, def: 532 },
      // theta = lambda f / v puts real deflections in the single degrees: a
      // TeO2 slow-shear deflector, the usual choice for the visible and near
      // infrared, gives 3.9 deg at 532 nm on an 80 MHz drive, and the same
      // device sweeps about 2 deg across a 40 MHz bandwidth. Fused silica in
      // the ultraviolet manages a few tenths of a degree. The maxima here are
      // deliberately looser than any real device so an illustrative sketch
      // can still be read at a glance, but the defaults are a real deflector.
      { key: 'centerDeflect', label: 'Centre deflection (°)', type: 'number', min: 0, max: 30, step: 0.1, def: 4 },
      { key: 'scanRange', label: 'Total scan angle (°)', type: 'number', min: 0, max: 15, step: 0.1, def: 2, show: p => p.scanMode && p.scanMode !== 'static' },
      {
        key: 'order', label: 'Diffraction order', type: 'select', def: '1',
        options: [['1', '+1'], ['-1', '−1']],
      },
      {
        key: 'scanMode', label: 'Scan drive', type: 'select', def: 'static',
        options: [
          ['static', 'Static — hold one angle'],
          ['triangle', 'Triangle — sweep and retrace'],
          ['sawtooth', 'Sawtooth — sweep and fly back'],
          ['random', 'Random step — address spots in any order'],
        ],
      },
      // Published random-access cycle rates run 40-170 kHz, set by how long
      // sound takes to cross the aperture. 200 is a generous ceiling on that.
      { key: 'scanFreqKHz', label: 'Scan rate (kHz)', type: 'number', min: 0.001, max: 200, step: 1, def: 10, show: p => p.scanMode && p.scanMode !== 'static' },
      {
        key: 'aodAccess', label: 'Access time', type: 'readout',
        show: p => p.scanMode && p.scanMode !== 'static',
        readout: params => {
          const access = aodAccessTimeUs(params.aperture);
          const ceiling = aodMaxScanRateKHz(params.aperture);
          const rate = Math.max(0, Number(params.scanFreqKHz) || 0);
          const summary = `${access.toFixed(1)} µs — up to ${ceiling.toFixed(0)} kHz`;
          // Sound has to cross the whole aperture before the beam has finished
          // moving, so asking for steps faster than that is asking for a scan
          // the crystal cannot settle into.
          return rate > ceiling
            ? `${summary} · ${rate} kHz outruns it`
            : summary;
        },
      },
      { key: 'scanPhaseDeg', label: 'Scan phase (°)', type: 'number', min: -360, max: 360, step: 5, def: 0, show: p => p.scanMode === 'triangle' || p.scanMode === 'sawtooth' },
      { key: 'zero', label: 'Keep 0th order', type: 'checkbox', def: true },
      // Real deflectors run 50-80%, occasionally 90%, and always less at the
      // edges of the scan than at its centre.
      { key: 'eff', label: 'Efficiency (0–1)', type: 'number', min: 0, max: 1, step: 0.05, def: 0.7 },
    ],
    svg(el) {
      const active = el.params.scanMode !== 'static';
      const scanIndicatorY = -(el.params.aperture || 10) / 2 + 5;
      return boxSVG(40, el.params.aperture || 10, '#d7bd68', '#8a6f24', 'AOD', '#3d3012', isFlipped(el)) +
        (active ? `<path d="M -8,${scanIndicatorY} H 8 M 5,${scanIndicatorY - 3} l 3,3 l -3,3" fill="none" stroke="#684f0f" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>` : '');
    },
    surfaces(el) {
      const p = el.params;
      const timeSeconds = Number.isFinite(el._simulationTimeNs) ? el._simulationTimeNs / 1e9 : 0;
      return [{
        x1: 0, y1: -(p.aperture || 10) / 2, x2: 0, y2: (p.aperture || 10) / 2, kind: 'aod',
        data: {
          designWavelength: p.designWavelength,
          centerDeflect: p.centerDeflect,
          scanRange: p.scanRange,
          order: p.order,
          position: aodScanPosition(p, timeSeconds),
          zero: p.zero,
          eff: p.eff,
        },
      }];
    },
  },

  aotf: {
    label: 'AOTF', category: 'Modulators', paletteGroup: 'Acousto-optic', paletteOrder: 2, size: { w: 56, h: 30 },
    aliases: ['acousto-optic tunable filter', 'acousto optic tunable filter', 'tunable filter', 'wavelength selector', 'line selector'],
    size_: el => ({ w: 56, h: (el.params.aperture || 26) + 4 }),
    params: [
      { key: 'aperture', label: 'Active aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 26 },
      // The passband is set by the crystal and its interaction length, so it
      // belongs to the device rather than to any one RF tone: every selected
      // line is filtered through the same width.
      {
        key: 'passband', label: 'Passband FWHM (nm)', type: 'number',
        min: AOTF_BAND_MIN, max: AOTF_BAND_MAX, step: 0.1, def: AOTF_BAND_DEFAULT,
        // Sketches written before this was a device property recorded a width
        // on every channel, and older ones still a single flat center/band
        // pair. Recover the device's width from whichever the file carries.
        migrate: (p, raw = {}) => legacyAotfPassband(raw.channels, raw.band),
      },
      {
        key: 'channels', label: 'Selected lines', type: 'aotfchannels',
        def: [{ wl: 532, eff: 0.8 }],
        // Older sketches selected exactly one line through flat center/band/eff
        // params. Those keys are gone from the schema, so they survive only in
        // the raw saved object — carry that line across rather than dropping
        // the author's selection for the default.
        migrate: (p, raw = {}) => normalizeAotfChannels(Number.isFinite(+raw.center)
          ? [{ wl: +raw.center, eff: +raw.eff }]
          : null),
      },
      {
        key: 'modMode', label: 'Line drive', type: 'select', def: 'static',
        options: [
          ['static', 'Multiplexed — every line at once'],
          ['cycle', 'Sequential — one line at a time'],
        ],
      },
      {
        key: 'modFreqHz', label: 'Sequence rate (Hz)', type: 'number', min: 0.1, max: 1000000, step: 10, def: 1000,
        show: p => p.modMode === 'cycle',
      },
      { key: 'showDepleted', label: 'Show depleted beam', type: 'checkbox', def: false },
      {
        key: 'deflect', label: 'Depleted-beam deflection (°)', type: 'number', min: -45, max: 45, step: 0.5, def: 6,
        show: p => p.showDepleted === true,
      },
    ],
    svg(el) {
      return boxSVG(52, el.params.aperture || 26, '#7fc7c4', '#397b78', 'AOTF', '#153b39', isFlipped(el));
    },
    surfaces(el) {
      const p = el.params, h = (p.aperture || 26) / 2;
      // One surface, not a filter plus a deflector: the selected lines and the
      // beam depleted of them leave the same face along different paths, and
      // splitting that across two surfaces would let the second one act on
      // light the first had already routed away.
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'aotf',
        data: {
          // Only the lines open at this instant are handed to the tracer, so a
          // sequential drive really does show one line at a time and steps to
          // the next as the animation clock advances.
          channels: aotfOpenChannels(p, el._animationTimeS || 0),
          passband: normalizeAotfPassband(p.passband),
          deflect: Number(p.deflect) || 0,
          showDepleted: p.showDepleted === true,
        },
      }];
    },
  },

  // A Pockels cell driven as a pure phase modulator: the whole beam, one
  // optical path, moved by a voltage.
  phasemodulator: {
    label: 'Phase modulator', category: 'Modulators',
    paletteGroup: 'Electro-optic', paletteOrder: 4, size: { w: 40, h: 28 },
    aliases: ['electro-optic phase modulator', 'EOM phase', 'pockels cell', 'phase shifter',
      'mach-zehnder modulator', 'sideband', 'pound-drever-hall', 'PDH'],
    size_: el => ({ w: 40, h: (el.params.aperture || 12) + 4 }),
    params: [
      { key: 'aperture', label: 'Active aperture (mm)', type: 'number', min: 2, max: 100, step: 1, def: 12 },
      { key: 'designWavelength', label: 'Design wavelength (nm)', type: 'number', min: 200, max: 12000, step: 1, def: 532 },
      // Quoted the way a modulator is chosen: how much phase a full drive
      // writes. Half a wave is the usual specification.
      { key: 'depthDeg', label: 'Drive depth (° at design λ)', type: 'number', min: -1440, max: 1440, step: 5, def: 180 },
      {
        key: 'driveMode', label: 'Drive', type: 'select', def: 'static',
        options: [
          ['static', 'Static — hold the phase'],
          ['sine', 'Sine'],
          ['square', 'Square'],
        ],
      },
      { key: 'freqMHz', label: 'Drive frequency (MHz)', type: 'number', min: 0.000001, max: 40000, step: 0.001, def: 1, show: p => p.driveMode !== 'static' },
      { key: 'phaseDeg', label: 'Drive phase (°)', type: 'number', min: -360, max: 360, step: 5, def: 0, show: p => p.driveMode !== 'static' },
      {
        key: 'pmOpd', label: 'Path written', type: 'readout',
        readout: params => {
          const peak = phaseModulatorPeakOpdMm(params) * 1e6;   // nm
          if (!(Math.abs(peak) > 1e-9)) return 'None — no drive set';
          const design = Math.max(1, Number(params.designWavelength) || 532);
          return `${peak.toFixed(1)} nm peak · ${(Math.abs(peak) / design).toFixed(3)} waves at ${design} nm`;
        },
      },
    ],
    svg(el) {
      const h = el.params.aperture || 12;
      const driven = el.params.driveMode !== 'static';
      return boxSVG(34, h, '#c9b3d8', '#6b4f85', 'φ~', '#33224a', isFlipped(el)) +
        `<path d="M -20,${-h / 2 - 4} h 4 v -3 h 4 v 3 h 4" fill="none" stroke="#6b4f85" stroke-width="1.1" stroke-linecap="round"/>` +
        (driven ? `<path d="M -7,${h / 2 + 5} q 3.5,-4 7,0 q 3.5,4 7,0" fill="none" stroke="#6b4f85" stroke-width="1.2" stroke-linecap="round"/>` : '');
    },
    surfaces(el) {
      const p = el.params;
      const timeSeconds = Number.isFinite(el._simulationTimeNs) ? el._simulationTimeNs / 1e9 : 0;
      const h = (p.aperture || 12) / 2;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'phasemod',
        data: { opdMm: phaseModulatorOpdMm(p, timeSeconds) },
      }];
    },
  },

  // A transparent object that retards one part of the beam more than another.
  // It never bends a ray -- that is the whole point of a phase object, and
  // also what lets it work inside the coherent path: recombination matches
  // arrivals on position and direction, both of which this leaves alone, so
  // each sampled ray simply arrives with its own optical path and the camera
  // resolves the resulting fringes across the sensor.
  phaseplate: {
    label: 'Phase object', category: 'Specimens', paletteOrder: 3, size: { w: 14, h: 40 },
    aliases: ['phase plate', 'phase mask', 'phase contrast', 'wedge', 'phase step', 'optical path difference'],
    params: [
      {
        key: 'profile', label: 'Path profile', type: 'select', def: 'bar',
        options: [
          ['bar', 'Central bar — a phase-contrast test object'],
          ['ramp', 'Wedge — path rises across the aperture'],
          ['step', 'Step — half the aperture retarded'],
          ['bump', 'Curved — quadratic, thickest at the centre'],
        ],
      },
      // Half a wave at 532 nm. That is the phase-contrast condition -- the
      // setting that turns the most phase into the most contrast -- and it
      // keeps the default under one fringe, which is what makes the effect
      // legible as a whole-port swing rather than a wash.
      { key: 'opdUm', label: 'Peak path difference (µm)', type: 'number', min: 0, max: 20, step: 0.01, def: 0.27 },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 2, max: 100, step: 1, def: 6 },
      {
        key: 'phaseFringes', label: 'Fringes across the beam', type: 'readout',
        readout: (params, el) => {
          const opd = Math.max(0, Number(params.opdUm) || 0);
          if (opd <= 0) return 'None — no path difference set';
          const acrossAperture = opd * 1000 / 532;
          // Only the illuminated part of the profile is written onto the
          // beam, so a wide plate in a narrow beam makes far fewer fringes
          // than its own peak path difference suggests.
          const lit = el?.id ? phasePlateIllumination(el.id) : null;
          const fringes = acrossAperture * (lit ? lit.span : 1);
          const count = `${fringes.toFixed(2)} at 532 nm`;
          if (!lit) return `${count} if the beam fills the aperture`;
          if (fringes < 0.02) return `${count} — too little path to see`;
          // How much the recombined port total can actually move is a
          // different question from how many fringes there are, and it is the
          // one a user watching a single number is really asking. When the
          // phases written across the beam cancel as a phasor -- a wedge
          // spanning a whole number of fringes, a half-aperture step at half a
          // wave -- the total sits at half the light however the reference arm
          // is set, and only the profile carries the pattern. Saying that is
          // the difference between a subtle element and one that looks broken.
          if (portSwing(params.profile, fringes) < 0.05) {
            return `${count} — total stays put, read the profile`;
          }
          return count;
        },
      },
    ],
    size_: el => ({ w: 14, h: (el.params.aperture || 30) + 8 }),
    svg(el) {
      const h = (el.params.aperture || 30) / 2;
      const profile = el.params.profile || 'ramp';
      // The drawn wedge/step/bar shows which part of the beam is retarded.
      const shape = profile === 'step'
        ? `M -4,0 L 4,0 L 4,${h} L -4,${h} Z`
        : profile === 'bar'
          ? `M -4,${-h / 3} L 4,${-h / 3} L 4,${h / 3} L -4,${h / 3} Z`
          : profile === 'bump'
            ? `M -1,${-h} Q 5,0 -1,${h} L -4,${h} L -4,${-h} Z`
            : `M -4,${-h} L 1,${-h} L 4,${h} L -4,${h} Z`;
      return `<rect x="-5" y="${-h - 3}" width="10" height="${2 * h + 6}" rx="2" fill="#dbeafe" stroke="#5b7fb5" stroke-width="1.3" opacity="0.55"/>` +
        `<path d="${shape}" fill="#93b4de" stroke="#41618f" stroke-width="1.1" opacity="0.9"/>` +
        `<text x="0" y="${h + 1}" text-anchor="middle" dominant-baseline="central" font-size="6.5" font-weight="700" fill="#33507a">φ</text>`;
    },
    surfaces(el) {
      const h = (el.params.aperture || 30) / 2;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'phaseplate',
        data: { profile: el.params.profile || 'ramp', opdUm: el.params.opdUm },
      }];
    },
  },

  delayline: {
    label: 'Mechanical delay line', category: 'Pulse Timing', size: { w: 40, h: 32 },
    aliases: ['delay stage', 'optical delay', 'time delay', 'pump-probe delay', 'translation stage', 'motorized stage', 'path length'],
    params: [
      {
        key: 'moveMode', label: 'Motion', type: 'select', def: 'static',
        options: [['static', 'Static — hold one delay'], ['linear', 'Periodic sweep']],
      },
      { key: 'delayMm', label: 'Extra optical path (mm)', type: 'number', min: 0, max: 100000, step: 0.001, def: 100, show: p => (p.moveMode || 'static') === 'static' },
      // A swept stage retraces rather than flying back -- the carriage has to
      // come home the way it went out. Defaults span a couple of wavelengths
      // at 532 nm, which is the range that reads as moving fringes rather than
      // as a blur; a stage really does dither over microns for lock-in work.
      { key: 'delayMinMm', label: 'Sweep from (mm)', type: 'number', min: 0, max: 100000, step: 0.001, def: 0, show: p => p.moveMode === 'linear' },
      { key: 'delayMaxMm', label: 'Sweep to (mm)', type: 'number', min: 0, max: 100000, step: 0.001, def: 0.001, show: p => p.moveMode === 'linear' },
      { key: 'freqHz', label: 'Sweep frequency (Hz)', type: 'number', min: 0.01, max: 10, step: 0.01, def: 1, show: p => p.moveMode === 'linear' },
      {
        key: 'delaySweepReadout', label: 'Sweep spans', type: 'readout',
        show: p => p.moveMode === 'linear',
        readout: params => {
          const span = delayLineSweepSpanMm(params);
          if (!(span > 0)) return 'Nothing — the two ends are the same';
          const waves = span * 1e6 / 532;
          return `${(span * 1e3).toFixed(2)} µm · ${waves.toFixed(1)} waves at 532 nm`;
        },
      },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 24 },
    ],
    size_: el => ({ w: 40, h: (el.params.aperture || 24) + 8 }),
    svg(el) {
      const h = (el.params.aperture || 24) / 2;
      const flipped = isFlipped(el) ? 'transform="rotate(180)"' : '';
      return `<rect x="-18" y="${-h - 3}" width="36" height="${2 * h + 6}" rx="3" fill="#d8d1ec" stroke="#69588f" stroke-width="1.4"/>` +
        `<g ${flipped} fill="none" stroke="#514171" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="M -15,0 H -6 L 4,-7 H 11 L 4,0 L 11,7 H 4 L -6,0"/>` +
        `<path d="M -1,-10 V 10" stroke-dasharray="2 2" opacity="0.65"/></g>` +
        `<text x="0" y="${h + 1}" ${flipped} text-anchor="middle" dominant-baseline="central" font-size="7" font-weight="700" fill="#44365f">ΔL</text>`;
    },
    surfaces(el) {
      const h = (el.params.aperture || 24) / 2;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'delay',
        data: { delayMm: delayLineDelayAt(el.params, el._animationTimeS || 0) },
      }];
    },
  },

  pulsecompressor: {
    label: 'Pulse compressor', category: 'Pulse Timing', size: { w: 52, h: 32 },
    aliases: ['phase compressor', 'chirp compressor', 'gdd compressor', 'gdd compensator', 'chirped mirrors', 'grating compressor', 'prism compressor', 'dispersion compensation', 'GDD'],
    size_: el => ({ w: 52, h: (el.params.aperture || 24) + 8 }),
    params: [
      {
        key: 'gddFs2', label: 'Applied GDD (fs²)', type: 'number',
        min: -1000000, max: 1000000, step: 100, def: -2000,
      },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 24 },
      { key: 'transEff', label: 'Transmission efficiency (%)', type: 'number', min: 1, max: 100, step: 1, def: 100 },
      // Three plain rows rather than one composite string: what arrives, what
      // leaves, and which side of zero the pulse ends up on. The sign is the
      // part that carries intent. A negative output is not a failed
      // cancellation -- it is the ordinary way a pulse is pre-chirped so that
      // it arrives transform-limited *after* the dispersion of whatever
      // follows, an objective or a long glass path. Reporting only how the
      // magnitude moved hides exactly what the user was aiming for.
      //
      // There is deliberately no "setting that would null it" row: with the
      // input shown as its own number, that advice is just its negation.
      {
        key: 'gddIn', label: 'GDD at input (fs²)', type: 'readout',
        readout: (p, el) => {
          const reading = el ? compressorGddReading(el.id) : null;
          return reading ? formatGdd(reading.incoming) : 'No pulse through it yet';
        },
      },
      {
        key: 'gddOut', label: 'GDD at output (fs²)', type: 'readout',
        readout: (p, el) => {
          const reading = el ? compressorGddReading(el.id) : null;
          return reading ? formatGdd(reading.outgoing) : '\u2014';
        },
      },
      {
        key: 'gddState', label: 'Final state', type: 'readout', wide: true,
        readout: (p, el) => {
          const reading = el ? compressorGddReading(el.id) : null;
          return reading ? compressorFinalState(reading) : '\u2014';
        },
      },
    ],
    svg(el) {
      const h = (el.params.aperture || 24) / 2;
      const flipped = isFlipped(el) ? 'transform="rotate(180)"' : '';
      const sign = Number(el.params.gddFs2) < 0 ? '−' : '+';
      return `<rect x="-24" y="${-h - 3}" width="48" height="${2 * h + 6}" rx="4" fill="#eee4fb" stroke="#70479c" stroke-width="1.5"/>` +
        `<g ${flipped} fill="none" stroke="#70479c" stroke-width="1.5" stroke-linecap="round">` +
        `<path d="M -17,-7 C -8,-7 -7,-2 0,-2 C 7,-2 8,-7 17,-7"/>` +
        `<path d="M -17,7 C -8,7 -7,2 0,2 C 7,2 8,7 17,7"/></g>` +
        `<text x="0" y="0" ${flipped} text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="750" fill="#4f2e73">${sign}GDD</text>`;
    },
    surfaces(el) {
      const h = (el.params.aperture || 24) / 2;
      return [{
        x1: 0, y1: -h, x2: 0, y2: h, kind: 'gdd',
        data: {
          gddFs2: el.params.gddFs2,
          efficiency: Math.min(1, Math.max(0.01, (el.params.transEff || 100) / 100)),
        },
      }];
    },
  },

  // Voltage-controlled retarder (Pockels effect): "Static retardance" acts as
  // a plain waveplate at the configured crystal axis. "Switching" square-wave
  // toggles the retardance between two states at a set frequency — paired
  // with a downstream polarizer/analyzer (and, for a clean two-state linear
  // swing, a quarter-wave plate before the EOM), this is how a real EOM
  // becomes an intensity modulator, the standard technique behind
  // modulation-transfer methods like stimulated Raman scattering. Detector
  // and analyzer readings use the duty-cycle-averaged Stokes state (the same
  // convention the chopper element uses for CW light) rather than animating
  // individual pulses mid-switch — this reports the correct time-averaged
  // modulation depth but doesn't synchronize with a pulsed source's own
  // repetition rate.
  eom: {
    label: 'EOM', category: 'Modulators', paletteGroup: 'Electro-optic', paletteOrder: 3, size: { w: 48, h: 28 },
    aliases: ['electro-optic modulator', 'electro optic modulator', 'Pockels cell', 'amplitude modulator', 'intensity modulator', 'polarization switch', 'pulse picker'],
    size_: el => ({ w: 48, h: (el.params.aperture || 24) + 4 }),
    params: [
      { key: 'aperture', label: 'Active aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 24 },
      { key: 'modulate', label: 'Apply voltage', type: 'checkbox', def: false },
      // Irrelevant in the H↔V flip drive, where the required axis is derived
      // from whatever polarization actually arrives.
      { key: 'a', label: 'Crystal axis (°)', type: 'number', min: 0, max: 180, step: 5, def: 0, note: AXIS_CROSSING_NOTE, show: p => p.modulate && !(p.driveMode === 'switching' && p.switchMode !== 'custom') },
      {
        key: 'driveMode', label: 'Drive', type: 'select', def: 'static',
        options: [['static', 'Static retardance'], ['switching', 'Switching (square wave)']],
        show: p => p.modulate,
      },
      {
        // The default needs no crystal-axis reasoning at all: "Flip" is the
        // half-wave switch a Pockels cell is normally used for, and it
        // rotates whatever linear state arrives by exactly 90° (H<->V),
        // which is what an analyzer or PBS turns into full-depth intensity
        // modulation. Explicit retardance states stay available underneath.
        key: 'switchMode', label: 'Switch between', type: 'select', def: 'flip',
        options: [['flip', 'Orthogonal polarizations (H↔V)'], ['custom', 'Custom retardance states']],
        show: p => p.modulate && p.driveMode === 'switching',
      },
      { key: 'retardance', label: 'Retardance (°)', type: 'number', min: -720, max: 720, step: 5, def: 90, show: p => p.modulate && p.driveMode !== 'switching' },
      { key: 'retardanceLow', label: 'Low-state retardance (°)', type: 'number', min: -720, max: 720, step: 5, def: 0, show: p => p.modulate && p.driveMode === 'switching' && p.switchMode === 'custom' },
      { key: 'retardanceHigh', label: 'High-state retardance (°)', type: 'number', min: -720, max: 720, step: 5, def: 180, show: p => p.modulate && p.driveMode === 'switching' && p.switchMode === 'custom' },
      { key: 'switchFreqMHz', label: 'Switching frequency (MHz)', type: 'number', min: 0.000001, max: 1000, step: 0.001, def: 1, show: p => p.modulate && p.driveMode === 'switching' },
      { key: 'switchDuty', label: 'High-state duty (0–1)', type: 'number', min: 0.05, max: 0.95, step: 0.05, def: 0.5, show: p => p.modulate && p.driveMode === 'switching' },
      { key: 'switchPhaseNs', label: 'Switching offset (ns)', type: 'number', min: -1000000, max: 1000000, step: 0.1, def: 0, show: p => p.modulate && p.driveMode === 'switching' },
    ],
    svg(el) { return boxSVG(44, el.params.aperture || 24, '#b8c9a3', '#66794a', 'EOM', '#2f3a20', isFlipped(el)); },
    surfaces(el) {
      const p = el.params;
      if (!p.modulate) return [];
      const h = (p.aperture || 24) / 2;
      const data = p.driveMode === 'switching'
        ? {
          a: p.a, switching: true, flip: p.switchMode !== 'custom',
          retardanceLow: p.retardanceLow, retardanceHigh: p.retardanceHigh,
          duty: p.switchDuty, frequencyMHz: p.switchFreqMHz, phaseNs: p.switchPhaseNs,
        }
        : { a: p.a, retardance: p.retardance };
      return [{ x1: 0, y1: -h, x2: 0, y2: h, kind: 'retarder', data }];
    },
  },

  chopper: {
    label: 'Chopper', category: 'Modulators', size: { w: 40, h: 40 },
    aliases: ['optical chopper', 'chopper wheel', 'beam chopper', 'shutter'],
    size_: el => ({ w: (el.params.diameter || 40) + 4, h: (el.params.diameter || 40) + 4 }),
    params: [
      { key: 'modulate', label: 'Modulate on/off', type: 'checkbox', def: true },
      { key: 'diameter', label: 'Wheel diameter (mm)', type: 'number', min: 20, max: 120, step: 2, def: 40 },
      { key: 'frequencyHz', label: 'Chop frequency (Hz)', type: 'number', min: 0.1, max: 20000, step: 0.1, def: 1000, show: p => p.modulate },
      { key: 'chopDuty', label: 'On fraction (0–1)', type: 'number', min: 0.05, max: 0.95, step: 0.05, def: 0.5, show: p => p.modulate },
      { key: 'phaseNs', label: 'Gate offset (ns)', type: 'number', min: -1000000, max: 1000000, step: 0.1, def: 0, show: p => p.modulate },
    ],
    svg(el) {
      let blades = '';
      const p = el.params, r = (p.diameter || 40) / 2 - 2;
      const bladeSpan = 60 * (1 - Math.min(0.95, Math.max(0.05, p.chopDuty ?? 0.5)));
      // Six identical blade/slot pairs make one gate period a 60° wheel step.
      // The positive rotation also places the fixed horizontal ray in a slot
      // for phase < duty and behind a blade for the remainder of the cycle.
      const rawAngle = Number.isFinite(el._simulationTimeNs)
        ? (el._simulationTimeNs - (p.phaseNs || 0)) * (p.frequencyHz || 1000) * 6e-8
        : (el._animationTimeS || 0) * 60 * Math.min(2, Math.max(0.25, p.frequencyHz || 1000));
      const physicalAngle = ((rawAngle % 60) + 60) % 60;
      for (let i = 0; i < 6; i++) {
        const a0 = i * 60, a1 = a0 + bladeSpan;
        const x0 = r * Math.cos(a0 * Math.PI / 180), y0 = r * Math.sin(a0 * Math.PI / 180),
          x1 = r * Math.cos(a1 * Math.PI / 180), y1 = r * Math.sin(a1 * Math.PI / 180);
        blades += `<path d="M 0,0 L ${x0},${y0} A ${r} ${r} 0 0 1 ${x1},${y1} Z" fill="#8d98a5"/>`;
      }
      return `<g transform="rotate(${physicalAngle})">${blades}</g>` +
        `<circle r="3.5" fill="#4d565f"/><circle r="${r + 0.5}" fill="none" stroke="#4d565f" stroke-width="1" stroke-dasharray="2 3"/>`;
    },
    surfaces(el) {
      const p = el.params;
      if (!p.modulate) return [];
      const half = (p.diameter || 40) / 2;
      return [{
        x1: 0, y1: -half, x2: 0, y2: half, kind: 'chop',
        data: {
          frequencyMHz: (p.frequencyHz || 1000) / 1e6,
          duty: p.chopDuty,
          phaseNs: p.phaseNs,
        },
      }];
    },
  },

  crystal: {
    label: 'Crystal', category: 'Nonlinear Optics', size: { w: 36, h: 26 },
    // Its panels follow the light as the crystal is moved or turned.
    liveReadouts: true,
    aliases: ['nonlinear crystal', 'BBO', 'LBO', 'KTP', 'PPLN', 'BiBO', 'SHG crystal', 'doubling crystal', 'frequency doubler', 'second harmonic', 'third harmonic', 'SHG', 'THG', 'SFG', 'sum frequency', 'χ(2)', 'chi2', 'supercontinuum'],
    size_: el => ({ w: 36, h: (el.params.aperture || 22) + 4 }),
    params: [
      { key: 'aperture', label: 'Crystal aperture (mm)', type: 'number', min: 6, max: 100, step: 2, def: 22 },
      { key: 'convert', label: 'Convert λ', type: 'select', def: 'none', options: [['none', 'None'], ['shg', 'χ⁽²⁾ — SHG, and SFG of two beams'], ['thg', 'THG (λ/3)'], ['sc', 'Supercontinuum (bulk)'], ['opo', 'OPO (signal + idler)'], ['custom', 'Custom output λ']] },
      { key: 'outWl', label: 'Output λ (nm)', type: 'number', min: 100, max: 12000, step: 1, def: 532, show: p => p.convert === 'custom' },
      { key: 'pumpWl', label: 'Pump λ (nm)', type: 'number', min: 100, max: 3000, step: 1, def: 532, show: p => p.convert === 'opo' },
      { key: 'signalWl', label: 'Signal λ (nm)', type: 'number', min: 100, max: 11000, step: 1, def: 800, show: p => p.convert === 'opo' },
      {
        key: 'idlerWl', label: 'Idler λ', type: 'readout', show: p => p.convert === 'opo',
        readout: p => {
          const idler = idlerWavelength(p.pumpWl, p.signalWl);
          return idler === null ? 'None — the signal must be longer than the pump' : `${Number(idler.toPrecision(5))} nm`;
        },
      },
      {
        key: 'pumpAcceptanceNm', label: 'Pump acceptance (± nm)', type: 'number', min: 0, max: 100, step: 0.5, def: 1,
        show: p => p.convert === 'opo',
      },
      // Linewidths are FWHM in wavenumber. Matching the pump is a heuristic
      // for a synchronously pumped fs/ps OPO; a ns or CW OPO's signal width is
      // set by its cavity, and a datasheet may give both outputs.
      {
        key: 'linewidthMode', label: 'Output linewidths', type: 'select', def: 'pump', show: p => p.convert === 'opo',
        options: [
          ['pump', 'Signal as wide as the pump'],
          ['signal', 'Signal width set, idler derived'],
          ['both', 'Signal and idler widths set'],
        ],
      },
      {
        key: 'signalLinewidthCm', label: 'Signal linewidth (cm⁻¹)', type: 'number', min: 0, max: 2000, step: 0.5, def: 5,
        show: p => p.convert === 'opo' && (p.linewidthMode === 'signal' || p.linewidthMode === 'both'),
      },
      {
        key: 'idlerLinewidthCm', label: 'Idler linewidth (cm⁻¹)', type: 'number', min: 0, max: 2000, step: 0.5, def: 5,
        show: p => p.convert === 'opo' && p.linewidthMode === 'both',
      },
      {
        key: 'outputPhase', label: 'Output pulses', type: 'select', def: 'transformLimited', show: p => p.convert === 'opo',
        options: [
          ['transformLimited', 'Transform-limited'],
          ['unknown', 'Duration set, spectral phase unknown'],
          ['positiveChirp', 'Duration set, positively chirped (assumed Gaussian)'],
        ],
        // Saved OPOs that predate the setting drew a set duration.
        migrate: p => p.convert === 'opo' ? 'unknown' : 'transformLimited',
      },
      {
        // How many times the pump's duration each output lasts: 1 matches the
        // pump, 2 is twice as long.
        key: 'durationFactor', label: 'Output duration (× pump duration)', type: 'number', min: 0.05, max: 20, step: 0.05, def: 1,
        show: p => p.convert === 'opo' && p.outputPhase !== 'transformLimited',
      },
      // Phase matching (sketch/js/phase-matching.js). Off by default: the set
      // efficiency then holds at any angle, wavelength and polarization.
      { key: 'material', label: 'Phase matching', type: 'select', def: 'set', options: PHASE_MATCHING_OPTIONS, show: p => p.convert === 'shg' },
      { key: 'cutDeg', label: 'Cut angle θ, optic axis to the face normal (°)', type: 'number', min: -90, max: 90, step: 0.1, def: 29.2, show: p => p.convert === 'shg' && hasPhaseMatching(p.material) },
      { key: 'lengthMm', label: 'Crystal length L (mm)', type: 'number', min: CRYSTAL_LENGTH_RANGE[0], max: CRYSTAL_LENGTH_RANGE[1], step: 0.1, def: 1, show: p => p.convert === 'shg' && hasPhaseMatching(p.material) },
      // A chi(2) crystal doubles each beam and mixes any pair at the same
      // time, so the two processes have their own fractions: sharing one knob
      // would make a second harmonic fade as the pulses came into overlap,
      // when a bench sees all the lines at once.
      {
        key: 'mixEfficiency', label: 'Two-beam mixing share', type: 'number', min: 0, max: MAX_CONVERSION, step: 0.05, def: 0.3,
        show: p => p.convert === 'shg',
      },
      {
        key: 'mixDfg', label: 'Also generate difference frequency', type: 'checkbox', def: false,
        show: p => p.convert === 'shg' && !hasPhaseMatching(p.material),
      },
      // A bulk supercontinuum spans a band set by the medium and the pump. The
      // estimate reads the pump that arrives; scenes saved before it existed
      // drew a fixed 430-870 nm band and keep it as a manual range.
      {
        key: 'scMedium', label: 'Medium', type: 'select', def: 'yag', show: p => p.convert === 'sc',
        options: Object.entries(SC_MEDIA).map(([key, medium]) => [key, medium.label]),
      },
      {
        key: 'scRange', label: 'Spectral range', type: 'select', def: 'estimate', show: p => p.convert === 'sc',
        options: [['estimate', 'Estimate from the pump'], ['manual', 'Set manually']],
        migrate: p => p.convert === 'sc' ? 'manual' : 'estimate',
      },
      {
        key: 'scMinNm', label: 'Shortest λ (nm)', type: 'number', min: 100,
        max: p => Math.max(101, (p.scMaxNm ?? 870) - 1), step: 5, def: 430,
        show: p => p.convert === 'sc' && p.scRange === 'manual',
      },
      {
        key: 'scMaxNm', label: 'Longest λ (nm)', type: 'number', min: p => Math.min(11999, (p.scMinNm ?? 430) + 1),
        max: 12000, step: 5, def: 870,
        show: p => p.convert === 'sc' && p.scRange === 'manual',
      },
      {
        key: 'scState', label: 'Continuum', type: 'readout', wide: true, show: p => p.convert === 'sc',
        readout: (p, el) => supercontinuumStateText(el ? supercontinuumReading(el.id) : null),
      },
      // A cap this application imposes rather than a physical limit: published
      // single-pass conversion goes higher. It keeps authored fractions
      // conservative for now. The OPO has its own control below.
      { key: 'efficiency', label: 'Conversion efficiency', type: 'number', min: 0, max: MAX_CONVERSION, step: 0.05, def: 0.5, show: p => p.convert !== 'none' && p.convert !== 'opo' },
      // An OPO's figure is how much of the pump it removes, a result of the
      // signal building up over many round trips rather than a single-pass
      // efficiency, so it is its own quantity with its own ceiling. Scenes
      // saved before the split stored it as the shared efficiency.
      {
        key: 'opoDepletion', label: 'Pump depletion', type: 'number', min: 0, max: MAX_OPO_DEPLETION, step: 0.05, def: MAX_OPO_DEPLETION,
        show: p => p.convert === 'opo',
        migrate: (p, raw) => p.convert === 'opo' && Number.isFinite(raw.efficiency)
          ? Math.min(MAX_OPO_DEPLETION, Math.max(0, raw.efficiency))
          : MAX_OPO_DEPLETION,
      },
      { key: 'transmitPump', label: 'Transmit residual pump', type: 'checkbox', def: true, show: p => p.convert !== 'none' },
      {
        key: 'matchState', label: 'Phase matching', type: 'readout', wide: true, show: p => p.convert === 'shg' && hasPhaseMatching(p.material),
        readout: (p, el) => matchingReadoutText(p, el),
      },
      {
        key: 'mixState', label: 'Two-beam mixing', type: 'readout', wide: true, show: p => p.convert === 'shg',
        readout: (p, el) => mixStateText(el ? mixReading(el.id) : null),
      },
      {
        key: 'opoState', label: 'Oscillation', type: 'readout', wide: true, show: p => p.convert === 'opo',
        readout: (p, el) => opoStateText(el ? opoReading(el.id) : null),
      },
      {
        key: 'opoWidths', label: 'Outputs', type: 'readout', wide: true, show: p => p.convert === 'opo',
        readout: (p, el) => opoWidthsText(el ? opoReading(el.id) : null),
      },
    ],
    svg(el) {
      const isOpo = el.params.convert === 'opo';
      const h = (el.params.aperture || 22) / 2;
      return `<path d="M -12,${-h} L 16,${-h} L 12,${h} L -16,${h} Z" fill="${isOpo ? '#d8e8f5' : '#e4d5f2'}" stroke="${isOpo ? '#4a7fa8' : '#8a5fb0'}" stroke-width="1.5"/>` + opticAxisMark(el.params, h);
    },
    surfaces(el) {
      const p = el.params;
      if (p.convert === 'none') return [];
      const h = (p.aperture || 22) / 2;
      return [{ x1: 0, y1: -h, x2: 0, y2: h, kind: 'transmit', data: {
        convert: p.convert, outWl: p.outWl, pumpWl: p.pumpWl, signalWl: p.signalWl, pumpAcceptanceNm: p.pumpAcceptanceNm,
        mixEfficiency: p.mixEfficiency, mixDfg: p.mixDfg,
        ...(p.convert === 'shg' && hasPhaseMatching(p.material) ? {
          material: p.material, lengthMm: crystalLengthMm(p.lengthMm),
          axisLocal: { x: 10 * Math.cos(cutRad(p)), y: 10 * Math.sin(cutRad(p)) },
        } : {}),
        linewidthMode: p.linewidthMode, signalLinewidthCm: p.signalLinewidthCm, idlerLinewidthCm: p.idlerLinewidthCm,
        outputPhase: p.outputPhase, durationFactor: p.durationFactor,
        scMedium: p.scMedium, scRange: p.scRange, scMinNm: p.scMinNm, scMaxNm: p.scMaxNm,
        efficiency: p.efficiency, opoDepletion: p.opoDepletion, transmitPump: p.transmitPump,
      } }];
    },
  },

  // An integrated optical parametric oscillator: the crystal's OPO mode in a
  // closed box. Nothing comes out without a pump inside its acceptance; the
  // unconverted pump is discarded inside. See opoConversion() in raytrace.js,
  // which both packagings share.
  opo: {
    label: 'OPO', category: 'Nonlinear Optics', size: { w: 104, h: 44 },
    liveReadouts: true,
    aliases: ['optical parametric oscillator', 'integrated opo', 'tunable source', 'signal idler'],
    size_: el => ({ w: 104, h: opoBodyH(el.params) + 4 }),
    params: [
      // Any pump that reaches the aperture is converted; the only condition
      // on its wavelength is that the signal must be longer.
      { key: 'aperture', label: 'Input aperture (mm)', type: 'number', min: 1, max: 30, step: 0.5, def: 6 },
      {
        key: 'tuneMode', label: 'Signal tuning', type: 'select', def: 'fixed',
        options: [['fixed', 'Fixed'], ['sweep', 'Sweep between two wavelengths'], ['steps', 'Step through a list']],
      },
      { key: 'signalWl', label: 'Signal λ (nm)', type: 'number', min: 100, max: 11000, step: 1, def: 800, show: p => (p.tuneMode || 'fixed') === 'fixed' },
      { key: 'sweepMinNm', label: 'Sweep from (nm)', type: 'number', min: 100, max: 11000, step: 1, def: 750, show: p => p.tuneMode === 'sweep' },
      { key: 'sweepMaxNm', label: 'Sweep to (nm)', type: 'number', min: 100, max: 11000, step: 1, def: 950, show: p => p.tuneMode === 'sweep' },
      { key: 'sweepPeriodS', label: 'Sweep period (s, there and back)', type: 'number', min: 0.5, max: 600, step: 0.5, def: 8, show: p => p.tuneMode === 'sweep' },
      { key: 'stepList', label: 'Signal wavelengths (nm, comma-separated; 100–11000)', type: 'text', def: '780, 800, 820', show: p => p.tuneMode === 'steps' },
      { key: 'stepDwellS', label: 'Time at each wavelength (s)', type: 'number', min: 0.1, max: 600, step: 0.1, def: 2, show: p => p.tuneMode === 'steps' },
      { key: 'tuning', label: 'Tuning', type: 'readout', wide: true, readout: p => opoTuningText(p) },
      {
        key: 'linewidthMode', label: 'Output linewidths', type: 'select', def: 'pump',
        options: [
          ['pump', 'Signal as wide as the pump'],
          ['signal', 'Signal width set, idler derived'],
          ['both', 'Signal and idler widths set'],
        ],
      },
      { key: 'signalLinewidthCm', label: 'Signal linewidth (cm⁻¹)', type: 'number', min: 0, max: 2000, step: 0.5, def: 5, show: p => p.linewidthMode === 'signal' || p.linewidthMode === 'both' },
      { key: 'idlerLinewidthCm', label: 'Idler linewidth (cm⁻¹)', type: 'number', min: 0, max: 2000, step: 0.5, def: 5, show: p => p.linewidthMode === 'both' },
      {
        key: 'outputPhase', label: 'Output pulses', type: 'select', def: 'transformLimited',
        options: [
          ['transformLimited', 'Transform-limited'],
          ['unknown', 'Duration set, spectral phase unknown'],
          ['positiveChirp', 'Duration set, positively chirped (assumed Gaussian)'],
        ],
      },
      { key: 'durationFactor', label: 'Output duration (× pump duration)', type: 'number', min: 0.05, max: 20, step: 0.05, def: 1, show: p => p.outputPhase !== 'transformLimited' },
      { key: 'opoDepletion', label: 'Pump depletion', type: 'number', min: 0, max: MAX_OPO_DEPLETION, step: 0.05, def: MAX_OPO_DEPLETION },
      // Switching the idler port off removes that power from the bench; it is
      // not handed to the signal.
      { key: 'outputIdler', label: 'Output idler', type: 'checkbox', def: true },
      { key: 'signalBeamMm', label: 'Signal beam diameter (mm)', type: 'number', min: 0, max: 30, step: 0.5, def: 2 },
      { key: 'idlerBeamMm', label: 'Idler beam diameter (mm)', type: 'number', min: 0, max: 30, step: 0.5, def: 2, show: p => p.outputIdler !== false },
      {
        key: 'opoState', label: 'Oscillation', type: 'readout', wide: true,
        readout: (p, el) => opoElementStateText(el ? opoReading(el.id) : null, p),
      },
      {
        key: 'opoWidths', label: 'Outputs', type: 'readout', wide: true,
        readout: (p, el) => opoWidthsText(el ? opoReading(el.id) : null),
      },
    ],
    svg(el) {
      const p = el.params, hh = opoBodyH(p) / 2, ap = opoApertureMm(p) / 2, idlerY = opoIdlerOffset(p);
      const flip = isFlipped(el) ? 'transform="rotate(180)"' : '';
      const x = OPO_BODY_W / 2;
      // Each output port is drawn as wide as the beam it emits.
      const sHalf = Math.max(1.5, opoBeamMm(p, 'signal') / 2), iHalf = Math.max(1.5, opoBeamMm(p, 'idler') / 2);
      const idler = p.outputIdler !== false
        ? `<rect x="${x}" y="${idlerY - iHalf}" width="5" height="${2 * iHalf}" fill="#666" stroke="#444" stroke-width="1"/>`
          + `<text x="${x - 5}" y="${idlerY}" text-anchor="end" dominant-baseline="central" font-size="6" fill="#c9d3dc">I</text>`
        : '';
      return `<rect x="${-x}" y="${-hh}" width="${OPO_BODY_W}" height="${2 * hh}" rx="4" fill="#2f3f4c" stroke="#1d272f" stroke-width="1.5"/>`
        + `<text x="0" y="-5" ${flip} text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" letter-spacing="1.5" fill="#fff">OPO</text>`
        + `<g stroke="#ffb86b" stroke-width="1.2" opacity="0.95"><path d="M -14,8 L -4,8"/><path d="M 0,5 L 14,5"/><path d="M 0,11 L 14,11"/></g>`
        + `<rect x="${-x - 5}" y="${-ap}" width="5" height="${2 * ap}" fill="#666" stroke="#444" stroke-width="1"/>`
        + `<rect x="${x}" y="${-sHalf}" width="5" height="${2 * sHalf}" fill="#666" stroke="#444" stroke-width="1"/>`
        + `<text x="${x - 5}" y="0" text-anchor="end" dominant-baseline="central" font-size="6" fill="#c9d3dc">S</text>`
        + idler;
    },
    surfaces(el) {
      const p = el.params, hh = opoBodyH(p) / 2, x = OPO_BODY_W / 2;
      const ap = opoApertureMm(p) / 2;
      return [
        { x1: -x, y1: -hh, x2: x, y2: -hh, kind: 'absorb' },
        { x1: x, y1: -hh, x2: x, y2: hh, kind: 'absorb' },
        { x1: x, y1: hh, x2: -x, y2: hh, kind: 'absorb' },
        { x1: -x, y1: hh, x2: -x, y2: ap, kind: 'absorb' },
        { x1: -x, y1: -ap, x2: -x, y2: -hh, kind: 'absorb' },
        {
          x1: -x, y1: ap, x2: -x, y2: -ap, kind: 'opoin', data: {
            linewidthMode: p.linewidthMode, signalLinewidthCm: p.signalLinewidthCm, idlerLinewidthCm: p.idlerLinewidthCm,
            outputPhase: p.outputPhase, durationFactor: p.durationFactor, opoDepletion: p.opoDepletion,
            outputIdler: p.outputIdler !== false, aperture: p.aperture,
            signalBeamMm: opoBeamMm(p, 'signal'), idlerBeamMm: opoBeamMm(p, 'idler'),
            tuning: opoSignalAt(p, el._animationTimeS || 0),
          },
        },
      ];
    },
  },

  opa: {
    label: 'OPA', category: 'Nonlinear Optics', size: { w: 120, h: 60 },
    liveReadouts: true,
    calculator: 'opa',
    aliases: ['optical parametric amplifier', 'parametric amplifier', 'seeded opa', 'nopa', 'opcpa', 'signal idler', 'difference frequency', 'seed idler'],
    size_: el => ({ w: OPA_BODY_W + 12, h: opaBodyH(el.params) + 4 }),
    params: [
      { key: 'signalWl', label: 'Tuned signal λ (nm)', type: 'number', min: 200, max: 20000, step: 5, def: 800 },
      {
        key: 'tunedIdler', label: 'Idler λ', type: 'readout',
        readout: (p, el) => {
          const plan = el ? opaReading(el.id) : null;
          return Number.isFinite(plan?.tunedIdlerWl) ? `${nm4(plan.tunedIdlerWl)} nm (from the arriving ${nm4(plan.pumpWl)} nm pump)` : 'Set by the pump that arrives';
        },
      },
      { key: 'gainBandwidthNm', label: 'Gain bandwidth, FWHM (nm)', type: 'number', min: 0.1, max: 5000, step: 5, def: 40 },
      { key: 'smallSignalGainDb', label: 'Peak small-signal gain (dB)', type: 'number', min: 0, max: 100, step: 1, def: 40 },
      {
        key: 'gainFactor', label: 'Peak gain', type: 'readout',
        readout: p => { const s = opaSettings(p); return `× ${fmtGain(opaGainAt(s, s.signalWl))} at the pump's peak intensity`; },
      },
      { key: 'maxDepletion', label: 'Pump depletion limit', type: 'number', min: 0, max: 1, step: 0.05, def: 0.5 },
      { key: 'aperture', label: 'Input apertures (mm)', type: 'number', min: 1, max: 20, step: 0.5, def: 6 },
      { key: 'outputBeamMm', label: 'Output beam diameter (mm)', type: 'number', min: 0, max: 20, step: 0.5, def: 3 },
      // Switching a port off removes that light from the bench; it is not
      // handed to another output.
      { key: 'outputIdler', label: 'Output idler', type: 'checkbox', def: true },
      { key: 'outputPump', label: 'Output residual pump', type: 'checkbox', def: true },
      {
        key: 'opaState', label: 'Amplifier', type: 'readout', wide: true,
        readout: (p, el) => opaStateText(el ? opaReading(el.id) : null, p),
      },
    ],
    svg(el) {
      const p = el.params, hh = opaBodyH(p) / 2, x = OPA_BODY_W / 2, off = opaPortOffset(p);
      const ap = opaApertureMm(p) / 2, out = Math.max(1.5, opaBeamMm(p) / 2);
      const flip = isFlipped(el) ? 'transform="rotate(180)"' : '';
      const port = (px, py, half, label, anchor) => `<rect x="${px}" y="${py - half}" width="5" height="${2 * half}" fill="#666" stroke="#444" stroke-width="1"/>`
        + `<text x="${anchor === 'start' ? px + 8 : px - 3}" y="${py}" text-anchor="${anchor}" dominant-baseline="central" font-size="6" fill="#c9d3dc">${label}</text>`;
      return `<rect x="${-x}" y="${-hh}" width="${OPA_BODY_W}" height="${2 * hh}" rx="4" fill="#2f4c3f" stroke="#1d2f27" stroke-width="1.5"/>`
        + `<text x="0" y="0" ${flip} text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" letter-spacing="1.5" fill="#fff">OPA</text>`
        + port(-x - 5, -off, ap, 'P', 'start') + port(-x - 5, off, ap, 'S', 'start')
        + port(x, off, out, 'S', 'end')
        + (p.outputPump !== false ? port(x, -off, out, 'P', 'end') : '')
        + (p.outputIdler !== false ? port(x, 0, out, 'I', 'end') : '');
    },
    surfaces(el) {
      const p = el.params, hh = opaBodyH(p) / 2, x = OPA_BODY_W / 2, off = opaPortOffset(p);
      const ap = opaApertureMm(p) / 2;
      const data = {
        ...opaSettings(p), aperture: opaApertureMm(p), outputBeamMm: opaBeamMm(p),
        outputIdler: p.outputIdler !== false, outputPump: p.outputPump !== false,
      };
      return [
        { x1: -x, y1: -hh, x2: x, y2: -hh, kind: 'absorb' },
        { x1: x, y1: -hh, x2: x, y2: hh, kind: 'absorb' },
        { x1: x, y1: hh, x2: -x, y2: hh, kind: 'absorb' },
        // Rear face: absorbing everywhere except the two input ports.
        { x1: -x, y1: hh, x2: -x, y2: off + ap, kind: 'absorb' },
        { x1: -x, y1: off + ap, x2: -x, y2: off - ap, kind: 'opaseed', data },
        { x1: -x, y1: off - ap, x2: -x, y2: -off + ap, kind: 'absorb' },
        { x1: -x, y1: -off + ap, x2: -x, y2: -off - ap, kind: 'opapump', data },
        { x1: -x, y1: -off - ap, x2: -x, y2: -hh, kind: 'absorb' },
      ];
    },
  },

  glassrod: {
    label: 'Glass rod', category: 'Dispersive elements', size: { w: 64, h: 14 },
    aliases: ['glass slab', 'glass block', 'light pipe', 'light guide', 'total internal reflection', 'TIR'],
    params: [
      { key: 'rodlen', label: 'Length (mm)', type: 'number', min: 20, max: 300, step: 5, def: 60 },
      { key: 'dia', label: 'Diameter', type: 'optsize', def: 12.7 },
      { key: 'material', label: 'Glass model', type: 'select', def: 'constant', options: [['constant', 'Constant index'], ...GLASS_OPTIONS] },
      { key: 'ior', label: 'Refractive index', type: 'number', min: 1.01, max: 2.5, step: 0.01, def: 1.52, show: p => p.material === 'constant' },
      surfaceModelParam('Fixed transmission, 96 % per face'),
    ],
    size_: el => ({ w: el.params.rodlen + 4, h: (el.params.dia || 10) + 4 }),
    svg(el) {
      const L = el.params.rodlen / 2, d = el.params.dia || 10;
      return `<rect x="${-L}" y="${-d / 2}" width="${el.params.rodlen}" height="${d}" rx="${Math.min(4, d / 3)}" fill="${GLASS}" fill-opacity="0.72" stroke="${GLASS_S}" stroke-width="1.5"/>`;
    },
    surfaces(el) {
      const x = el.params.rodlen / 2, y = (el.params.dia || 10) / 2;
      const data = {
        material: isDispersiveGlass(el.params.material) ? el.params.material : undefined,
        ior: el.params.ior || 1.52,
        ...glassSurfaceData(el.params, 0.96),
      };
      // All four faces are dielectric boundaries. The tracer tracks whether a
      // ray is inside this rod, so it refracts on entry/exit and reflects when
      // total internal reflection occurs at a side wall.
      return [
        { x1: -x, y1: -y, x2: x, y2: -y, kind: 'refract', data: { ...data, topologyKey: 'edge-0' } },
        { x1: x, y1: -y, x2: x, y2: y, kind: 'refract', data: { ...data, topologyKey: 'edge-1' } },
        { x1: x, y1: y, x2: -x, y2: y, kind: 'refract', data: { ...data, topologyKey: 'edge-2' } },
        { x1: -x, y1: y, x2: -x, y2: -y, kind: 'refract', data: { ...data, topologyKey: 'edge-3' } },
      ];
    },
  },

  // ---------------- Specimens ----------------
  sample: {
    // Horizontal at rot 0: the clear-aperture/long axis runs left-right
    // (local x), the beam crosses it top-to-bottom (local y).
    label: 'Sample', category: 'Specimens', paletteOrder: 1, size: { w: 40, h: 14 },
    aliases: ['specimen', 'cuvette', 'slide', 'microscope slide', 'coverslip', 'cover glass', 'fluorescent sample', 'fluorescence', 'two-photon', 'SHG', 'THG', 'SFG', 'CARS', 'resin'],
    size_: el => ({ w: (el.params.aperture || 34) + 6, h: Math.max(14, sampleLayers(el.params, 1).total + 8) }),
    params: [{ key: 'aperture', label: 'Sample width (mm)', type: 'number', min: 6, max: 150, step: 2, def: 50, appearance: true }, ...sampleModeParams(SAMPLE_LAYOUTS)],
    svg(el) {
      const p = el.params;
      // Layers are see-through, so where in the active layer the light is
      // generated can be seen.
      return sampleLayersSVG(p, (p.aperture || 34) / 2, 0.45) + signalSpotSVG(el);
    },
    // Both visible specimen faces are explicit immersion contacts. They are
    // target surfaces, not separate liquid elements, and never move merely
    // because an objective couples to one.
    immersionContact: el => {
      const halfWidth = (el.params.aperture || 34) / 2;
      const halfThickness = sampleLayers(el.params, halfWidth).total / 2;
      return [
        { x1: -halfWidth, y1: -halfThickness, x2: halfWidth, y2: -halfThickness },
        { x1: -halfWidth, y1: halfThickness, x2: halfWidth, y2: halfThickness },
      ];
    },
    surfaces: el => sampleSurfaces(el, (el.params.aperture || 34) / 2),
    migrateParams: migrateSavedSpecimen,
  },

  stage: {
    // Horizontal at rot 0, same convention as 'sample': the clear-aperture
    // axis runs left-right (local x), the beam crosses top-to-bottom
    // (local y). The mounting brackets grip the specimen's left/right short
    // edges accordingly.
    label: 'Sample on piezo stage', category: 'Specimens', paletteOrder: 2, size: { w: 56, h: 22 },
    aliases: ['piezo stage', 'scanning stage', 'XYZ stage', 'translation stage', 'sample scanning', 'z scan', '2PP', 'two-photon polymerization', 'direct laser writing'],
    size_: el => ({ w: (el.params.aperture || 50) + 30, h: Math.max(22, sampleLayers(el.params, 1).total + 14) }),
    params: [
      { key: 'pzHeading', label: 'Piezo movement', type: 'section' },
      { key: 'pzMode', label: 'Scan pattern', type: 'select', def: 'static', options: [['static', 'Static'], ['xy', 'XY — long axis'], ['z', 'Z — depth'], ['sync', 'XYZ sync — raster']] },
      { key: 'pzTravelXY', label: 'XY travel (mm)', type: 'number', min: 0, max: 150, step: 1, def: 12, show: p => p.pzMode === 'xy' || p.pzMode === 'sync' },
      { key: 'pzFreqXY', label: 'XY scan frequency (Hz)', type: 'number', min: 0.01, max: 10, step: 0.01, def: 0.15, show: p => p.pzMode === 'xy' || p.pzMode === 'sync' },
      { key: 'pzTravelZ', label: 'Z travel (mm)', type: 'number', min: 0, max: 150, step: 1, def: 8, show: p => p.pzMode === 'z' || p.pzMode === 'sync' },
      { key: 'pzFreqZ', label: 'Z scan frequency (Hz)', type: 'number', min: 0.01, max: 10, step: 0.01, def: 0.1, show: p => p.pzMode === 'z' },
      { key: 'pzZSteps', label: 'Z raster lines', type: 'number', min: 2, max: 50, step: 1, def: 5, show: p => p.pzMode === 'sync' },
      { key: 'opticalHeading', label: 'Optical behavior', type: 'section' },
      { key: 'aperture', label: 'Clear aperture (mm)', type: 'number', min: 6, max: 150, step: 2, def: 50, appearance: true },
      // Legacy per-material selector, replaced by `specimenType`. Hidden but
      // still declared so pre-existing sketches keep loading and can be read
      // by specimenTypeOf().
      { key: 'sampleKind', label: 'Sample material', type: 'select', def: 'generic', show: () => false, options: [['generic', 'General sample'], ['fluorescent', 'Fluorescent specimen'], ['resin', 'Photocurable resin'], ['nonlinear', 'Nonlinear specimen'], ['opaque', 'Absorbing specimen']] },
      ...sampleModeParams(STAGE_LAYOUTS),
    ],
    svg(el) {
      const p = el.params;
      const clear = (p.aperture || 50) / 2, outer = clear + 12;
      const spot = signalSpotSVG(el);
      // Two separate L brackets (short-side cap + rail) grip the glass from
      // its left and right short edges and protrude 20% of the glass length
      // inward, leaving a 60%-of-length window between them for the beam.
      const windowX = clear * 0.6;
      return `<path d="M ${-outer},-8 L ${-outer},6 L ${-windowX},6" fill="none" stroke="#4d565f" stroke-width="4"/>` +
        `<path d="M ${outer},-8 L ${outer},6 L ${windowX},6" fill="none" stroke="#4d565f" stroke-width="4"/>` +
        sampleLayersSVG(p, clear, 0.45) +
        spot +
        (p.voxelPreview ? `<circle cx="0" cy="-0.5" r="6.2" fill="none" stroke="#7c3aed" stroke-width="0.8" stroke-dasharray="1.5 1.5"/>` : '');
    },
    immersionContact: el => {
      const halfWidth = (el.params.aperture || 50) / 2;
      const halfThickness = sampleLayers(el.params, halfWidth).total / 2;
      return [
        { x1: -halfWidth, y1: -halfThickness, x2: halfWidth, y2: -halfThickness },
        { x1: -halfWidth, y1: halfThickness, x2: halfWidth, y2: halfThickness },
      ];
    },
    surfaces(el) {
      const clear = Math.max(2, (el.params.aperture || 50) / 2), outer = clear + 12;
      const mount = [
        { x1: -outer, y1: 6, x2: -clear, y2: 6, kind: 'absorb' },
        { x1: clear, y1: 6, x2: outer, y2: 6, kind: 'absorb' },
      ];
      return [...mount, ...sampleSurfaces(el, clear)];
    },
    migrateParams: migrateSavedSpecimen,
  },

  // ---------------- Imaging ----------------
  objarrow: {
    label: 'Object', category: 'Sources', size: { w: 20, h: 60 },
    aliases: ['object arrow', 'imaging object', 'ray fan', 'image formation', 'letter F'],
    size_: el => ({ w: 20, h: 2 * el.params.height + 10 }),
    imaging: true,
    // The Image readout comes from the last trace, which any edit can change:
    // the Object's own position, or a lens moved elsewhere in the scene. So it
    // refreshes in place after every trace, as a tuning OPO's readouts do.
    liveReadouts: true,
    params: [
      { key: 'height', label: 'Height (mm)', type: 'number', min: 2, max: 150, step: 1, def: 22 },
      { key: 'shape', label: 'Shape', type: 'select', def: 'arrow', options: [['arrow', 'Arrow'], ['F', 'Letter F'], ['tree', 'Tree'], ['star', 'Star']] },
      // The two options below arrived after Objects were already saved in
      // sketches. A new Object sends a fan from its tip that fills the first
      // optic, the ray diagram a lesson draws. A saved Object without the key
      // is pinned by `migrate` to the behaviour from before (a fan from the
      // middle straight ahead), so an old sketch keeps its look.
      { key: 'raysMode', label: 'Rays', type: 'select', def: 'fan', options: [['fan', 'Show ray fan'], ['none', 'No rays']] },
      { key: 'raysFrom', label: 'Rays from', type: 'select', def: 'tip',
        options: [['tip', 'Tip'], ['tipBase', 'Tip and base'], ['axis', 'Axis'], ['principal', 'Principal rays']],
        show: p => p.raysMode === 'fan', migrate: () => 'axis',
        note: p => (p.raysFrom === 'principal' ? OBJECT_PRINCIPAL_NOTE : '') },
      { key: 'aim', label: 'Aim', type: 'select', def: 'optic',
        options: [['optic', 'First optic'], ['ahead', 'Ahead']],
        show: objectTracesFan, migrate: () => 'ahead' },
      { key: 'spread', label: 'Fan angle (°)', type: 'number', min: 1, max: 40, step: 1, def: 10, show: objectShowsFanAngle },
      { key: 'nrays', label: 'Rays per fan', type: 'number', min: 2, max: 21, step: 1, def: 3, show: objectTracesFan },
      { key: 'showImage', label: 'Draw image formed', type: 'checkbox', def: true },
      // Where each image forms, read from the trace's own image construction.
      { key: 'imageReadout', label: 'Image', type: 'readout', wide: true, show: p => p.showImage,
        readout: (p, el) => objectImageReadout(el ? objectImageReading(el.id) : null) },
      { ...P.wavelength, def: 620 },
      P.autoColor, P.color,
    ],
    svg(el) {
      const p = el.params, h = p.height;
      const c = p.autoColor === false && p.color ? p.color : wavelengthToColor(p.wavelength);
      const sh = OBJ_SHAPES[p.shape] || OBJ_SHAPES.arrow;
      const pt = q => `${(q[0] * h).toFixed(1)},${(q[1] * h).toFixed(1)}`;
      let s = '';
      for (const ln of sh.lines) {
        s += `<polyline points="${ln.map(pt).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      for (const pg of sh.polys) {
        s += `<polygon points="${pg.map(pt).join(' ')}" fill="${c}"/>`;
      }
      return s;
    },
    // `scene.surfaces` (the tracer's world-space surfaces) is what an aimed
    // fan is aimed at; without it an aimed fan points straight ahead.
    source(el, scene = {}) {
      const p = el.params;
      // Principal rays are drawn by the image construction, not traced.
      if (!objectTracesFan(p)) return [];
      const n = Math.max(2, Math.round(p.nrays)), out = [];
      const from = p.raysFrom || 'axis', aim = p.aim || 'ahead';
      if (from === 'axis' && aim === 'ahead') {
        // fan from the object's own middle point (on the shared optical axis,
        // not the off-axis tip): the central ray is exactly horizontal, so it
        // passes through the center of every on-axis lens undeviated (h = 0
        // there) and stays a fixed horizontal reference as the surrounding
        // rays fan out symmetrically — half clockwise, half counterclockwise
        // — and bend toward it at each focusing surface.
        for (let i = 0; i < n; i++) {
          const a = (-p.spread / 2 + p.spread * i / (n - 1)) * Math.PI / 180;
          out.push({ x: 1, y: 0, dx: Math.cos(a), dy: Math.sin(a) });
        }
        return out;
      }
      // A fan from the tip (or the tip and the base) is light from that point
      // of the object, so its rays meet again at that point's image. Aimed at
      // the first optic, the fan spans exactly the directions that reach the
      // optic's central two-thirds through any slit or iris in front of it
      // (which helps a lens after it catch them), and follows both as they move,
      // because the tracer asks again every time.
      const { tipY, baseY } = objectEnds(p);
      const origins = from === 'tip' ? [{ y: tipY }]
        : from === 'tipBase' ? [{ y: tipY }, { y: baseY, color: objectBaseFanColor(p) }]
          : [{ y: 0 }];
      const aimScene = aim === 'optic' ? objectAimScene(el, scene.surfaces) : null;
      const half = p.spread / 2 * Math.PI / 180;
      for (const o of origins) {
        const origin = { x: 0, y: o.y };
        const span = aimScene ? aimedFanSpan(origin, aimScene) : null;
        const lo = span ? span.lo : -half, hi = span ? span.hi : half;
        for (let i = 0; i < n; i++) {
          const a = lo + (hi - lo) * i / (n - 1), dx = Math.cos(a), dy = Math.sin(a);
          out.push({
            x: origin.x + dx * OBJECT_FAN_START_MM, y: origin.y + dy * OBJECT_FAN_START_MM, dx, dy,
            ...(o.color ? { color: o.color } : {}),
          });
        }
      }
      return out;
    },
    surfaces: () => [],
  },

  probe: {
    label: 'Beam probe (?)', category: 'Annotations', size: { w: 24, h: 24 },
    aliases: ['beam probe', 'measurement point', 'spectrum label', 'wavelength label', 'power readout'],
    size_: el => {
      const scale = probeScale(el);
      return { w: 24 * scale, h: 24 * scale };
    },
    noLabel: true,
    params: [
      { key: 'displayScale', label: 'Display scale', type: 'number', min: 0.5, max: 2, step: 0.05, def: 1 },
      { key: 'prop', label: 'Show', type: 'select', def: 'spectrum', options: [
        ['spectrum', 'Spectrum plot'],
        ['wl', 'Wavelength label'],
        ['power', 'Average power'],
        ['pol', 'Polarization'],
        ['duration', 'Pulse duration'],
        ['time', 'Intensity over time'],
        ['beam', 'Gaussian beam size'],
        ['path', 'Optical path and delay'],
      ] },
      // The wavelength axis frames itself from the light by default, on the
      // spectrometer's own principle. A fixed window is there for comparing
      // two probes against the same scale.
      { key: 'rangeMode', label: 'Wavelength range', type: 'select', def: 'auto',
        options: [['auto', 'Automatic'], ['manual', 'Fixed range']],
        show: p => p.prop === 'spectrum' },
      { key: 'specMin', label: 'From (nm)', type: 'number', min: 10, max: 12000, step: 10, def: 400,
        show: p => p.prop === 'spectrum' && p.rangeMode === 'manual' },
      { key: 'specMax', label: 'To (nm)', type: 'number', min: 11, max: 12000, step: 10, def: 700,
        show: p => p.prop === 'spectrum' && p.rangeMode === 'manual' },
      // Left at 0 the window is two periods of the slowest thing on the beam.
      { key: 'timeSpanNs', label: 'Time interval (ns) · 0 = automatic', type: 'number', min: 0, max: 1e6, step: 0.1, def: 0,
        show: p => p.prop === 'time' },
      { key: 'timeOffsetNs', label: 'Time offset (ns)', type: 'number', min: -1e6, max: 1e6, step: 0.1, def: 0,
        show: p => p.prop === 'time' },
      // Power is everything crossing this circle, drawn dashed around the
      // crosshair; the spectrum, wavelength, polarization and time views
      // describe every beam crossing it when there is more than one. Set it
      // to take in one beam, or several.
      { key: 'sampleDiameterMm', label: 'Sampling diameter (mm)', type: 'number', min: 0.1, max: 150, step: 1, def: 10,
        show: p => p.prop === 'power' || PROBE_AREA_VIEWS.has(p.prop) },
    ],
    svg(el, elements = []) {
      const scale = probeScale(el);
      const card = probeCard(el, probeAt(el.x, el.y), elements);
      const place = probeCardPlacement(el, card, scale);
      // The crosshair marks the exact point being read and must stay put
      // regardless of scale — only the readout card grows with Display scale.
      // The leader rotates with the element (so the card swings around the
      // sampled point), while the card itself is counter-rotated to stay
      // upright and readable.
      const crosshair = `<circle r="4.5" fill="none" stroke="#e07020" stroke-width="1.6"/>` +
        `<line x1="0" y1="-8" x2="0" y2="8" stroke="#e07020" stroke-width="1"/>` +
        `<line x1="-8" y1="0" x2="8" y2="0" stroke="#e07020" stroke-width="1"/>` +
        `<line x1="0" y1="-9" x2="0" y2="${-PROBE_LEADER}" stroke="#e07020" stroke-width="1"/>`;
      // The circle is drawn whenever it decides the reading: always for
      // power, and for the other views when they are showing several beams.
      const sampling = el.params.prop === 'power' || probeMultiBeams(el)
        ? `<circle r="${(probeSampleDiameterMm(el.params) / 2).toFixed(2)}" fill="none" stroke="#e07020" stroke-width="0.8" stroke-dasharray="2 1.5" opacity="0.8"/>`
        : '';
      return crosshair + sampling +
        `<g class="probe-card" transform="rotate(${-place.rot}) translate(${place.x.toFixed(2)},${place.y.toFixed(2)}) scale(${scale})">` +
        card.body + `</g>`;
    },
    surfaces: () => [],
  },

  // Hidden from the palette: the Annotations "Arrow" tile starts the freehand
  // draw-arrow tool instead (same concept, drawn point-by-point). Existing
  // placed arrowann elements stay fully editable.
  arrowann: {
    label: 'Arrow', category: 'Annotations', hidden: true, size: el => ({
      w: el.params.len + 8,
      h: Math.max(20, 2 * (3 + 1.5 * el.params.width) + 4),
    }),
    params: [
      { key: 'len', label: 'Length (mm)', type: 'number', min: 10, max: 400, step: 5, def: 60 },
      { key: 'width', label: 'Line width', type: 'number', min: 0.5, max: 8, step: 0.5, def: 2 },
      { key: 'fill', label: 'Color', type: 'color', def: '#333333' },
    ],
    svg(el) {
      const p = el.params, L = p.len / 2, w = p.width;
      const hl = Math.min(p.len, 6 + 3 * w), hw = 3 + 1.5 * w;
      return `<line x1="${-L}" y1="0" x2="${(L - hl + 1).toFixed(1)}" y2="0" stroke="${p.fill}" stroke-width="${w}" stroke-linecap="round"/>` +
        `<path d="M ${L},0 L ${L - hl},${-hw} L ${L - hl},${hw} Z" fill="${p.fill}"/>`;
    },
    surfaces: () => [],
  },

  figureframe: {
    label: 'Figure frame', category: 'Annotations', paletteOrder: 99,
    aliases: ['crop', 'artboard', 'export frame', 'paper frame'],
    singleton: true,
    hideInExport: true,
    exportFrame: true,
    rotatable: false,
    noLabel: true,
    directHint: 'blue handles set the exact export crop',
    params: [
      { key: 'w', label: 'Figure width (mm)', type: 'number', min: 40, max: 2000, step: 5, def: 320 },
      { key: 'h', label: 'Figure height (mm)', type: 'number', min: 30, max: 2000, step: 5, def: 200 },
      { key: 'background', label: 'SVG background', type: 'select', def: 'transparent', options: [['transparent', 'Transparent'], ['white', 'White']] },
    ],
    size: el => ({ w: el.params.w, h: el.params.h }),
    hitTest(el, point, tolerance) {
      const hw = el.params.w / 2, hh = el.params.h / 2;
      if (Math.abs(point.x) > hw + tolerance || Math.abs(point.y) > hh + tolerance) return false;
      return Math.abs(Math.abs(point.x) - hw) <= tolerance || Math.abs(Math.abs(point.y) - hh) <= tolerance;
    },
    svg(el) {
      const w = el.params.w, h = el.params.h, x = -w / 2, y = -h / 2;
      const m = Math.min(12, w / 7, h / 7);
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#7d8ca3" stroke-width="1.2" stroke-dasharray="7 5"/>` +
        `<path d="M ${x},${y + m} V ${y} H ${x + m} M ${-x - m},${y} H ${-x} V ${y + m} M ${-x},${-y - m} V ${-y} H ${-x - m} M ${x + m},${-y} H ${x} V ${-y - m}" fill="none" stroke="#50637d" stroke-width="2"/>` +
        `<text x="${x + 7}" y="${y + 15}" font-size="9" font-weight="700" letter-spacing="0.7" fill="#64748b">FIGURE</text>`;
    },
    surfaces: () => [],
  },

  highlight: {
    label: 'Highlight', category: 'Annotations', background: true,
    aliases: ['background', 'shade', 'shaded region', 'callout', 'emphasis'],
    size: el => ({ w: el.params.w, h: el.params.h }),
    // Painted in its own layer behind the grid holes, beams, and every other
    // element (see renderHighlights() in canvas.js) — purely a background
    // wash that is still part of the exported figure, unlike the figure
    // frame's canvas-only crop border. It never intercepts or attenuates a
    // traced ray (surfaces() is empty).
    params: [
      { key: 'shape', label: 'Shape', type: 'select', def: 'rect', options: [['rect', 'Rectangle'], ['circle', 'Circle']] },
      { key: 'w', label: 'Width (mm)', type: 'number', min: 5, max: 2000, step: 5, def: 120 },
      { key: 'h', label: 'Height (mm)', type: 'number', min: 5, max: 2000, step: 5, def: 80 },
      { key: 'fill', label: 'Color', type: 'color', def: '#fde047' },
      { key: 'opacity', label: 'Opacity (%)', type: 'number', min: 5, max: 100, step: 5, def: 35 },
    ],
    hitTest(el, point, tolerance) {
      const hw = el.params.w / 2 + tolerance, hh = el.params.h / 2 + tolerance;
      if (el.params.shape === 'circle') return (point.x * point.x) / (hw * hw) + (point.y * point.y) / (hh * hh) <= 1;
      return Math.abs(point.x) <= hw && Math.abs(point.y) <= hh;
    },
    svg(el) {
      const p = el.params, w = p.w, h = p.h;
      const fillOpacity = Math.min(1, Math.max(0.05, (p.opacity ?? 35) / 100));
      const shape = p.shape === 'circle'
        ? `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${h / 2}" fill="${p.fill}" fill-opacity="${fillOpacity}"/>`
        : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${p.fill}" fill-opacity="${fillOpacity}"/>`;
      return shape;
    },
    surfaces: () => [],
  },

  // A region of the bench drawn again, larger, elsewhere on the canvas (see
  // zoom.js for the geometry). The registry draws only its frames; the canvas
  // and the export fill the view with the magnified bench (zoom-view.js),
  // since that needs the traced rays. It is drawn in element order like any
  // other part, so a label or arrow placed after it can sit on its view.
  zoom: {
    label: 'Zoom', category: 'Annotations',
    aliases: ['magnifier', 'magnified view', 'inset', 'detail view', 'close-up', 'enlargement', 'loupe'],
    // A turned rectangle or ellipse can lie along a tilted beam; a turned
    // circle is the same circle, so it offers no rotation handle.
    rotatable: p => p.shape !== 'circle',
    noLabel: true,
    paramsTitle: 'Region and view',
    size: { w: 40, h: 40 },
    size_: el => {
      const g = zoomGeometry(el.params);
      return { w: 2 * g.rx, h: 2 * g.ry };
    },
    params: [
      { key: 'shape', label: 'Shape', type: 'select', def: 'circle', options: ZOOM_SHAPES },
      { key: 'w', label: 'Region width (mm)', type: 'number', min: ZOOM_REGION_MIN, max: ZOOM_REGION_MAX, step: 0.1, def: 30 },
      { key: 'h', label: 'Region height (mm)', type: 'number', min: ZOOM_REGION_MIN, max: ZOOM_REGION_MAX, step: 0.1, def: 20, show: p => p.shape !== 'circle' },
      { key: 'mag', label: 'Magnification (×)', type: 'number', min: 1, max: zoomMaxMagnification, step: 0.1, def: 4 },
      { key: 'insetX', label: 'View offset x (mm)', type: 'number', min: -ZOOM_OFFSET_LIMIT, max: ZOOM_OFFSET_LIMIT, step: 1, def: 110 },
      { key: 'insetY', label: 'View offset y (mm)', type: 'number', min: -ZOOM_OFFSET_LIMIT, max: ZOOM_OFFSET_LIMIT, step: 1, def: -90 },
      { key: 'regionDash', label: 'Dashed outlines (region and view)', type: 'checkbox', def: false },
      { key: 'connectors', label: 'Connector lines', type: 'checkbox', def: true },
      { key: 'connectorDash', label: 'Dashed connector lines', type: 'checkbox', def: false, show: p => p.connectors },
      // A focus in the region is always drawn with its waist (Luca, step G2):
      // the earlier on/off switch is gone, and a zoom saved with it off
      // opens with the waist drawn. Only the note can be hidden.
      { key: 'focusNote', label: 'Waist and Rayleigh range note', type: 'checkbox', def: true },
      { key: 'scaleBar', label: 'Scale bar', type: 'checkbox', def: true },
      { key: 'scaleBarDirection', label: 'Scale bar direction', type: 'select', def: 'horizontal', options: [['horizontal', 'Horizontal (along the width)'], ['vertical', 'Vertical (along the height)']], show: p => p.scaleBar },
      { key: 'scaleBarMm', label: 'Scale bar length (mm) · 0 = automatic', type: 'number', min: 0, max: zoomScaleBarMaxMm, step: 0.001, def: 0, show: p => p.scaleBar },
      { key: 'frameColor', label: 'Frame color', type: 'color', def: '#475569' },
    ],
    directHint: 'Drag the enlarged view to move it on its own; drag the region’s outline to aim it while the view stays put. Blue handles resize the region; the purple corners of the view, or the purple knob, set the magnification; a rectangle or ellipse turns with the round handle.',
    hitTest(el, point, tolerance) { return zoomHitTest(el.params, point, tolerance, el.rot); },
    extraBounds(el) { return [zoomViewBox(el.params, el.rot)]; },
    // Scalable: its corners carry handles that set the magnification.
    selectionBoxes(el) { return [{ ...zoomViewBox(el.params, el.rot), scalable: true }]; },
    svg(el) { return zoomFrameSVG(el.params, { rot: el.rot }); },
    // The palette shows a small region and its view side by side, whatever
    // the defaults place where.
    iconSVG(el) {
      return `<g transform="translate(-11 9)">${zoomFrameSVG({ ...el.params, shape: 'circle', w: 10, mag: 2.4, insetX: 16, insetY: -12, scaleBar: false })}</g>`;
    },
    surfaces: () => [],
  },

  // The ruler and the goniometer (geometry in ruler.js; see measuringEntry
  // below the registry). Diagram-only: no surfaces, never in a ray's way.
  ruler: measuringEntry({
    label: 'Ruler',
    aliases: ['measure', 'measuring tape', 'dimension', 'dimension line', 'distance', 'length', 'caliper', 'scale'],
    params: [
      { key: 'len', label: 'Length (mm)', type: 'number', min: RULER_LENGTH_MIN, max: RULER_LENGTH_MAX, step: 0.1, def: 100, displayDecimals: 3 },
      ...MEASURING_CLAMP,
      ...MEASURING_LABEL,
      { key: 'labelSide', label: 'Label side', type: 'select', def: 'above', options: [['above', 'Above the line'], ['below', 'Below the line']] },
      { key: 'arrows', label: 'Arrowheads', type: 'checkbox', def: true },
      { key: 'ticks', label: 'Graduation ticks', type: 'checkbox', def: false },
      ...MEASURING_STYLE,
    ],
    directHint: 'Drag a round handle to move that end; with auto clamp it clicks onto components and beams, else onto the grid (hold Alt for a free point, Shift for 45° steps). Drag the line or the label to move the whole ruler; the square corner handles size the label.',
    hint: 'round handles move the ends; auto clamp clicks onto components and beams',
    icon: { len: 34, ticks: true },
  }),

  goniometer: measuringEntry({
    label: 'Goniometer',
    aliases: ['angle', 'protractor', 'angle gauge', 'angle measure', 'fold angle', 'crossing angle', 'incidence angle'],
    params: [
      { key: 'angle', label: 'Angle between arms (°) · + opens counterclockwise', type: 'number', min: -180, max: 180, step: 0.1, def: 45, displayDecimals: 3 },
      { key: 'armA', label: 'Arm 1 length (mm)', type: 'number', min: RULER_LENGTH_MIN, max: RULER_LENGTH_MAX, step: 0.1, def: 80, displayDecimals: 3 },
      { key: 'armB', label: 'Arm 2 length (mm)', type: 'number', min: RULER_LENGTH_MIN, max: RULER_LENGTH_MAX, step: 0.1, def: 80, displayDecimals: 3 },
      ...MEASURING_CLAMP,
      ...MEASURING_LABEL,
      ...MEASURING_STYLE,
    ],
    directHint: 'Drag an arm’s round tip to turn that arm smoothly about the vertex; its length stays as set. With auto clamp it clicks onto a beam through the vertex or toward a component (hold Alt to turn freely, Shift for 5° steps). The purple knob tunes the angle; the vertex handle moves the whole goniometer and clicks onto components and beams.',
    hint: 'round handles: the arm tips turn the arms, the vertex moves it; auto clamp clicks onto components and beams',
    icon: { angle: 50, armA: 32, armB: 32, width: 1.6 },
  }),

  // ---------------- Custom ----------------
  box: {
    label: 'Custom box', category: 'Custom', size: el => ({ w: el.params.w + 4, h: el.params.h + 4 }),
    aliases: ['enclosure', 'black box', 'housing', 'custom element', 'generic component', 'module'],
    params: [
      { key: 'text', label: 'Label', type: 'text', def: 'Device' },
      { key: 'w', label: 'Width (mm)', type: 'number', min: 10, max: 400, step: 5, def: 70 },
      { key: 'h', label: 'Height (mm)', type: 'number', min: 10, max: 400, step: 5, def: 40 },
      { key: 'behavior', label: 'Beam behavior', type: 'select', def: 'block', options: [['block', 'Blocks beam'], ['pass', 'Beam passes through']] },
      { key: 'fill', label: 'Fill', type: 'color', def: '#eef0f3' },
    ],
    svg(el) {
      const p = el.params;
      return boxSVG(p.w, p.h, p.fill, '#7a828c', p.text, '#3d444d', isFlipped(el));
    },
    surfaces(el) {
      return el.params.behavior === 'block' ? rectAbsorb(el.params.w, el.params.h) : [];
    },
  },

  blocker: {
    label: 'Invisible blocker', category: 'Beam Block', size: el => ({ w: el.params.w + 4, h: el.params.h + 4 }),
    aliases: ['hidden absorber', 'invisible beam block', 'hidden beam stop'],
    hideInExport: true,
    params: [
      { key: 'w', label: 'Width (mm)', type: 'number', min: 4, max: 400, step: 2, def: 16 },
      { key: 'h', label: 'Height (mm)', type: 'number', min: 4, max: 400, step: 2, def: 60 },
    ],
    svg(el) {
      const p = el.params;
      return `<rect x="${-p.w / 2}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="2" fill="rgba(208,96,96,0.07)" stroke="#d89c9c" stroke-width="1" stroke-dasharray="4 3"/>` +
        `<text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="9" fill="#c98080">✂</text>`;
    },
    surfaces(el) {
      return rectAbsorb(el.params.w, el.params.h);
    },
  },

  textlabel: {
    aliases: ['text', 'label', 'caption', 'note', 'markdown', 'link', 'title'],
    label: 'Text label', category: 'Annotations', size: el => {
      const layout = markdownLayout(el.params.text, el.params.fontSize);
      return { w: layout.width, h: layout.height };
    },
    // The element position is the box's LEFT edge, not its center (see
    // boxAnchor()), so typing longer text grows the box to the right instead
    // of re-centering it around the drop point every keystroke.
    anchorX: 'left',
    paramsTitle: 'Text style',
    params: [
      { key: 'text', label: 'Text', type: 'text', def: 'Label', canvasEdit: true },
      { key: 'fontSize', label: 'Size (pt)', type: 'number', min: 6, max: 72, step: 1, def: 14 },
      { key: 'fill', label: 'Color', type: 'color', def: '#333333' },
    ],
    directHint: 'Double-click the text, use Edit text, or press Enter to edit Markdown on the canvas. Blue handles change its base size.',
    noLabel: true,
    svg(el) {
      const p = el.params;
      return markdownTextSVG(p.text, { fontSize: p.fontSize, fill: p.fill });
    },
    surfaces: () => [],
  },

  // ---------------- Lab elements ----------------
  // Purely cosmetic hardware set dressing: gas cells, windows, and similar
  // lab fixtures that appear in real beamline photos/diagrams but carry no
  // ray-tracing role of their own (surfaces() always returns []). A fiber
  // or manual beam drawn through one is just layered on top — no binding.
  gascell: {
    label: 'Gas cell', category: 'Lab elements', size: { w: 94, h: 59 },
    aliases: ['gas chamber', 'pressure cell', 'hollow-core fiber cell', 'HCF'],
    size_: el => ({ w: el.params.length + 4, h: el.params.height + 4 }),
    params: [
      { key: 'length', label: 'Length (mm)', type: 'number', min: 30, max: 250, step: 5, def: 90 },
      { key: 'height', label: 'Height (mm)', type: 'number', min: 20, max: 120, step: 2, def: 55 },
      { key: 'windowLeft', label: 'Window (left)', type: 'checkbox', def: false },
      { key: 'windowRight', label: 'Window (right)', type: 'checkbox', def: false },
      { key: 'extension', label: 'Extension tube', type: 'checkbox', def: false },
      {
        key: 'extensionSide', label: 'Extension side', type: 'select', def: 'right',
        options: [['left', 'Left'], ['right', 'Right']], show: p => p.extension,
      },
      {
        key: 'gasDirection', label: 'Gas port', type: 'select', def: 'out',
        options: [['out', 'Outward'], ['in', 'Inward'], ['closed', 'Closed']],
      },
      { key: 'transparency', label: 'Transparency (%)', type: 'number', min: 0, max: 100, step: 5, def: 100 },
    ],
    svg(el) {
      const p = el.params;
      const hl = p.length / 2, hh = p.height / 2;
      const bodyOpacity = (1 - p.transparency / 100).toFixed(2);
      const screwX = hl * 0.82, screwY = hh * 0.72;
      const winH = Math.min(20, p.height * 0.35);
      const gaugeR = Math.max(8, Math.min(15, p.height * 0.16));
      const tubeLen = Math.max(32, hl * 0.8);
      const tubeH = Math.min(24, p.height * 0.4);
      const leftOpen = p.extension && p.extensionSide === 'left';
      const rightOpen = p.extension && p.extensionSide === 'right';
      const r = 6;
      let s = '';
      if (p.extension) {
        const side = p.extensionSide === 'left' ? -1 : 1;
        const x0 = side > 0 ? hl : -hl - tubeLen;
        const x1 = side > 0 ? hl + tubeLen : -hl;
        s += `<rect x="${Math.min(x0, x1)}" y="${-tubeH / 2}" width="${tubeLen}" height="${tubeH}" fill="#b8933f" fill-opacity="${bodyOpacity}"/>` +
          `<line x1="${x0}" y1="${-tubeH / 2}" x2="${x1}" y2="${-tubeH / 2}" stroke="#7a5f28" stroke-width="2.5" stroke-linecap="round"/>` +
          `<line x1="${x0}" y1="${tubeH / 2}" x2="${x1}" y2="${tubeH / 2}" stroke="#7a5f28" stroke-width="2.5" stroke-linecap="round"/>`;
      }
      s += `<rect x="${-hl}" y="${-hh}" width="${p.length}" height="${p.height}" rx="${r}" fill="#b8933f" fill-opacity="${bodyOpacity}"/>` +
        `<rect x="${-hl}" y="${-hh}" width="${p.length}" height="${p.height * 0.17}" rx="${r}" fill="#d9b968" fill-opacity="${(0.55 * bodyOpacity).toFixed(2)}"/>`;
      // Housing outline: a normal rounded rect. Where an extension tube
      // connects, only the short stretch of wall directly between its two
      // rails is left undrawn -- the wall still runs from each rounded
      // corner down to the rail, so the opening lines up with the tube.
      let d = `M ${-hl + r} ${-hh} `;
      d += `L ${hl - r} ${-hh} `;
      d += `A ${r} ${r} 0 0 1 ${hl} ${-hh + r} `;
      if (rightOpen) {
        d += `L ${hl} ${-tubeH / 2} `;
        d += `M ${hl} ${tubeH / 2} `;
        d += `L ${hl} ${hh - r} `;
      } else {
        d += `L ${hl} ${hh - r} `;
      }
      d += `A ${r} ${r} 0 0 1 ${hl - r} ${hh} `;
      d += `L ${-hl + r} ${hh} `;
      d += `A ${r} ${r} 0 0 1 ${-hl} ${hh - r} `;
      if (leftOpen) {
        d += `L ${-hl} ${tubeH / 2} `;
        d += `M ${-hl} ${-tubeH / 2} `;
        d += `L ${-hl} ${-hh + r} `;
      } else {
        d += `L ${-hl} ${-hh + r} `;
      }
      d += `A ${r} ${r} 0 0 1 ${-hl + r} ${-hh} `;
      s += `<path d="${d}" fill="none" stroke="#7a5f28" stroke-width="2"/>` +
        `<circle cx="${-screwX}" cy="${-screwY}" r="4" fill="#5b4520" stroke="#3d2e15" stroke-width="1"/>` +
        `<circle cx="${screwX}" cy="${-screwY}" r="4" fill="#5b4520" stroke="#3d2e15" stroke-width="1"/>` +
        `<circle cx="${-screwX}" cy="${screwY}" r="4" fill="#5b4520" stroke="#3d2e15" stroke-width="1"/>` +
        `<circle cx="${screwX}" cy="${screwY}" r="4" fill="#5b4520" stroke="#3d2e15" stroke-width="1"/>`;
      if (p.windowLeft) {
        s += `<rect x="${-hl - 3}" y="${-winH / 2}" width="6" height="${winH}" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="1"/>`;
      }
      if (p.windowRight) {
        s += `<rect x="${hl - 3}" y="${-winH / 2}" width="6" height="${winH}" fill="${GLASS}" stroke="${GLASS_S}" stroke-width="1"/>`;
      }
      const portX = hl * 0.5;
      s += `<circle cx="0" cy="${-hh}" r="${gaugeR}" fill="#fff" stroke="#4d565f" stroke-width="1.5"/>` +
        `<line x1="0" y1="${-hh}" x2="${gaugeR * 0.4}" y2="${-hh - gaugeR * 0.55}" stroke="#c0392b" stroke-width="1.5" stroke-linecap="round"/>` +
        `<rect x="${portX - 4}" y="${-hh - 10}" width="8" height="10" fill="#6b7280" stroke="#3f4650" stroke-width="1"/>`;
      if (p.gasDirection === 'in') {
        s += `<line x1="${portX}" y1="${-hh - 10}" x2="${portX}" y2="${-hh - 22}" stroke="#1361fa" stroke-width="2.2"/>` +
          `<polygon points="${portX},${-hh - 10} ${portX - 4},${-hh - 17} ${portX + 4},${-hh - 17}" fill="#1361fa"/>`;
      } else if (p.gasDirection === 'out') {
        s += `<line x1="${portX}" y1="${-hh - 22}" x2="${portX}" y2="${-hh - 10}" stroke="#1361fa" stroke-width="2.2"/>` +
          `<polygon points="${portX},${-hh - 27} ${portX - 4},${-hh - 20} ${portX + 4},${-hh - 20}" fill="#1361fa"/>`;
      }
      return s;
    },
    surfaces: () => [],
  },

  window: {
    label: 'Optical window', category: 'Lab elements', size: { w: 12, h: 32 },
    aliases: ['glass window', 'vacuum window', 'viewport', 'cell window'],
    size_: el => ({ w: 12, h: el.params.length + 6 }),
    params: [
      { key: 'length', label: 'Optic size', type: 'optsize', def: 25.4 },
      { key: 'transparency', label: 'Transparency (%)', type: 'number', min: 0, max: 100, step: 5, def: 100 },
    ],
    svg(el) {
      const p = el.params, L = p.length / 2;
      const bodyOpacity = (1 - p.transparency / 100).toFixed(2);
      return `<rect x="-3" y="${-L}" width="6" height="${p.length}" fill="${GLASS}" fill-opacity="${bodyOpacity}" stroke="${GLASS_S}" stroke-width="1.5"/>`;
    },
    surfaces: () => [],
  },
};

// Where an element's local origin (el.x, el.y) sits relative to the center
// of its size() box, in local (unrotated) coordinates. Every element type is
// center-anchored (origin === box center) except those that opt into
// anchorX: 'left', where the origin is the box's left-middle edge instead —
// see the textlabel entry above. Consumed by every generic piece of UI that
// draws or hit-tests a selection box around an element (canvas.js).
// Whether the element offers rotation. `rotatable: false` never; a function
// decides from the params, as a zoom does from its shape. Every rotation
// control (handle, R key, toolbar button, inspector field) asks here.
export function isRotatable(el) {
  const rotatable = registry[el?.type]?.rotatable;
  return typeof rotatable === 'function' ? rotatable(el.params || {}) !== false : rotatable !== false;
}

export function boxAnchor(el) {
  const d = registry[el.type];
  if (typeof d?.boxAnchor === 'function') return d.boxAnchor(el);
  if (d?.anchorX === 'left') return { x: getSize(el).w / 2, y: 0 };
  return { x: 0, y: 0 };
}

// concave lens: identical optics to 'lens', concave default focal length
registry.lensc = {
  ...registry.lens,
  label: 'Thin concave lens',
  paletteGroup: 'Ideal lenses',
  paletteOrder: 1,
  aliases: ['concave lens', 'thin lens', 'negative lens', 'diverging lens', 'ideal lens'],
  params: registry.lens.params.map(p => (p.key === 'f' ? { ...p, def: -100 } : p)),
};

// The third laser source. Its spectrum is a flat top between two endpoints
// rather than a line, so it replaces wavelength with a range and defaults to
// a fixed broadband white instead of a colour derived from a centroid λ that
// no longer means much once the band is hundreds of nm wide.
//
// Its pulse duration is set by hand, but never below what its band allows: a
// pulse shorter than the transform limit of its spectrum cannot exist. The
// floor is rounded up to three significant figures so the field shows a clean
// number and the rounded value still honours the limit. A band so narrow its
// limit passes the longest duration the field holds -- a zero-width band has
// no finite limit at all -- floors at that maximum instead: the tracer and a
// reloaded sketch clamp there too, so any higher floor could never be kept.
const SC_PULSE_WIDTH_MIN_FS = 1;
const SC_PULSE_WIDTH_MAX_FS = 1000000000;
export function supercontinuumPulseWidthFloorFs(p = {}) {
  const tl = supercontinuumTransformLimitFs(p.scMin ?? 300, p.scMax ?? 700, p.pulseShape);
  if (!(tl > SC_PULSE_WIDTH_MIN_FS)) return SC_PULSE_WIDTH_MIN_FS;
  if (!(tl < SC_PULSE_WIDTH_MAX_FS)) return SC_PULSE_WIDTH_MAX_FS;
  const unit = 10 ** (Math.floor(Math.log10(tl)) - 2);
  return Math.min(SC_PULSE_WIDTH_MAX_FS, Number((Math.ceil(tl / unit - 1e-9) * unit).toPrecision(3)));
}
// Narrowing the band or switching the envelope raises the floor under a
// duration that was valid a moment ago; every path that edits those params
// runs this so the stored duration is lifted rather than left impossible.
// It is also what enforces the floor on a typed duration: the field's HTML
// min stays at 1 fs so the browser's 10 fs step ladder is not rebased onto
// an arbitrary floor like 71.5 fs, which would mark 250 fs as off-step.
export function normalizeSupercontinuumParams(params) {
  const floor = supercontinuumPulseWidthFloorFs(params);
  return Number(params.pulseWidthFs) >= floor ? {} : { pulseWidthFs: floor };
}
// The two endpoints stay at least one field step apart. A zero-width band is
// not a continuum at all, and it has no finite transform limit: clamping a
// crossed entry to equal endpoints lifted the pulse duration to the field's
// 1e9 fs ceiling, where it stayed after the band was put right. At 10 nm the
// narrowest band still admits a 71 fs pulse at 700 nm.
const SC_MIN_SEPARATION_NM = 10;
registry.sclaser = {
  ...registry.pulsedlaser,
  label: 'Supercontinuum laser',
  paletteOrder: 2,
  aliases: ['super continuum', 'white laser', 'broadband pulsed source', 'sc laser', 'supercontinuum source', 'white light laser', 'SC'],
  params: [
    { ...P.wavelength, def: 500, show: () => false },
    { key: 'scMin', label: 'Spectrum minimum (nm)', type: 'number', min: 200,
      max: p => Math.max(200, Math.min(12000 - SC_MIN_SEPARATION_NM, (p.scMax ?? 700) - SC_MIN_SEPARATION_NM)), step: 10, def: 300 },
    { key: 'scMax', label: 'Spectrum maximum (nm)', type: 'number',
      min: p => Math.min(12000, Math.max(200 + SC_MIN_SEPARATION_NM, (p.scMin ?? 300) + SC_MIN_SEPARATION_NM)), max: 12000, step: 10, def: 700 },
    { key: 'avgPowerW', label: 'Average power (W)', type: 'number', min: 0, max: 1000, step: 0.001, def: 1 },
    ...beamShapeParams(3),
    ...pulseTrainParams(),
    // Duration and envelope are configured independently of the broad spectrum;
    // this is not a reconstruction of nonlinear continuum generation.
    ...registry.pulsedlaser.params.filter(p => ['pulseWidthFs', 'pulseShape'].includes(p.key))
      .map(p => p.key === 'pulseWidthFs'
        ? { ...p, def: 100, min: supercontinuumPulseWidthFloorFs, htmlMin: SC_PULSE_WIDTH_MIN_FS, max: SC_PULSE_WIDTH_MAX_FS }
        : { ...p }),
    {
      key: 'scTransformLimit', label: 'Transform limit (fs)', type: 'readout',
      readout: p => String(supercontinuumPulseWidthFloorFs(p)),
    },
    POL_PARAM,
    // Broadband white by default: a supercontinuum has no single colour to
    // derive, and this is the shade the tracer already paints wide-band light.
    { ...P.autoColor, def: false },
    { ...P.color, def: '#cbd8ea' },
    SHOW_PULSE_PARAM,
    pinnedParam('temporalMode', 'pulsed'),
    ...gaussianBeamParams('sclaser'),
    // Drawn in Label & appearance; the Interference panel stays last.
    ...laserHousingParams('#24233a', '#171629'),
    ...pulsedInterferenceParams('sclaser'),
  ],
  svg(el) {
    const ap = laserAperture(el);
    const stripes = ['#7c3aed', '#2563eb', '#10b981', '#eab308', '#f97316', '#ef4444']
      .map((c, i) => `<rect x="${46 + i * 0.85}" y="${-ap}" width="1" height="${2 * ap}" fill="${c}"/>`).join('');
    return laserHousingSVG(el, ink =>
      `<text x="0" y="-3" ${isFlipped(el) ? 'transform="rotate(180)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="750" letter-spacing="1.1" fill="${ink}">SC LASER</text>` +
      `<g stroke="#c4b5fd" stroke-width="1.1"><path d="M -17,8 L -12,8 L -10,3 L -8,11 L -6,8 L -1,8"/><path d="M 3,8 L 8,8 L 10,3 L 12,11 L 14,8 L 19,8"/></g>`) + stripes;
  },
};

// A packaged LED: the die behind its own collimator, so what leaves the
// housing is a collimated beam of ordinary rays, not the point source's
// short-range isotropic emission. It is an incoherent source by design: it
// has no coherence setting and never receives a coherence identity, so
// detectors add the powers of its beams wherever they meet.
const LED_BEAM_COLOR = '#cbd8ea';
function ledColor(params) {
  if (params.autoColor === false && params.color) return params.color;
  const bands = ledBands(params);
  return bands.length > 1 ? LED_BEAM_COLOR : wavelengthToColor(bands[0].center);
}
registry.ledsource = {
  label: 'LED', category: 'Sources', paletteOrder: 2.5, size: { w: 104, h: 38 },
  aliases: ['led', 'light emitting diode', 'collimated led', 'white led', 'incoherent source'],
  snapPt: { x: 52, y: 0 }, // beam exit aperture
  size_: el => ({ w: 104, h: laserH(el) + 4 }),
  params: [
    {
      key: 'ledPreset', label: 'LED', type: 'select', def: 'white',
      options: [...Object.entries(LED_PRESETS).map(([key, preset]) => [key, preset.label]), ['custom', 'Custom']],
    },
    { ...P.wavelength, def: 530, show: p => p.ledPreset === 'custom' },
    { key: 'bandwidth', label: 'Spectrum width (nm)', type: 'number', min: LED_MIN_BANDWIDTH_NM, max: LED_MAX_BANDWIDTH_NM, step: 1, def: 30, show: p => p.ledPreset === 'custom' },
    {
      key: 'ledSpectrum', label: 'Spectrum', type: 'readout',
      readout: p => `${ledBands(p).map(band => `${band.center} nm, ${band.fwhm} nm wide`).join(' + ')}` +
        `${p.ledPreset === 'custom' ? '' : ' (illustrative)'}`,
    },
    { key: 'avgPowerW', label: 'Average power (W)', type: 'number', min: 0, max: 1000, step: 0.001, def: 0.1 },
    ...beamShapeParams(10),
    P.autoColor, P.color,
    pinnedParam('temporalMode', 'cw'),
  ],
  svg(el) {
    const h = laserH(el), hh = h / 2, ap = laserAperture(el), c = ledColor(el.params);
    // Drawn as the packaged part rather than as a laser box: a finned heat
    // sink, the die on its mount, the collimator tube its light fills, and the
    // lens in the exit port -- flat towards the die, convex towards the beam.
    // The lens rim reaches the plane the rays start from, so the beam meets
    // it with no gap.
    const fins = [-46, -41, -36].map(x =>
      `<rect x="${x}" y="${-hh}" width="3" height="${h}" rx="1" fill="#59636b" stroke="#2a3136" stroke-width="0.8"/>`).join('');
    return `<rect x="-45" y="${-hh + 5}" width="16" height="${h - 10}" fill="#3a4349"/>` + fins +
      `<rect x="-31" y="${-hh}" width="25" height="${h}" rx="2" fill="#2f3a36" stroke="#1d2522" stroke-width="1.5"/>` +
      `<text x="-18.5" y="0" ${isFlipped(el) ? 'transform="rotate(180 -18.5 0)"' : ''} text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="700" letter-spacing="0.6" fill="#fff">LED</text>` +
      `<rect x="-6" y="${-hh + 2}" width="52" height="${h - 4}" fill="#6b757d" fill-opacity="0.55" stroke="#2a3136" stroke-width="1.2"/>` +
      `<polygon points="-2,-2 46,${-ap} 46,${ap} -2,2" fill="${c}" opacity="0.3"/>` +
      `<rect x="-6" y="-3.5" width="4" height="7" rx="1" fill="${c}" stroke="#1d2522" stroke-width="0.8"/>` +
      `<path d="M 46,${-ap} L 52,${-ap} Q 58,0 52,${ap} L 46,${ap} Z" fill="${c}" fill-opacity="0.75" stroke="#444" stroke-width="1"/>`;
  },
  surfaces: el => rectAbsorb(92, laserH(el)),
  source: laserSource,
};

// Registry-owned direct-manipulation semantics. Canvas code only understands
// generic resize/tune descriptors; the component definition decides which
// real physical parameter a handle changes.
const DIRECT = {
  cwlaser: { resize: { y: 'beamWidth', set: { beamMode: 'beam' } }, tune: { key: 'wavelength', short: 'λ' } },
  pulsedlaser: { resize: { y: 'beamWidth', set: { beamMode: 'beam' } }, tune: { key: 'wavelength', short: 'λ' } },
  sclaser: { resize: { y: 'beamWidth', set: { beamMode: 'beam' } }, tune: { key: 'scMax', short: 'λ max' } },
  ledsource: { resize: { y: 'beamWidth', set: { beamMode: 'beam' } }, tune: { key: 'wavelength', short: 'λ', when: p => p.ledPreset === 'custom' } },
  pointsource: { resize: { uniform: 'displayScale' }, tune: { key: 'spread', short: 'angle' } },
  objarrow: { resize: { y: 'height' }, tune: { key: 'spread', short: 'fan', when: objectShowsFanAngle } },
  mirror: { resize: { y: 'length' }, tune: { key: 'refl', short: 'R' } },
  dmirror: { resize: { y: 'length' }, tune: { key: 'refl', short: 'R' } },
  galvo: { resize: { y: 'length' }, tune: { key: 'commandAngle', short: 'center' } },
  polygonscanner: { resize: { uniform: 'diameter' }, tune: { key: 'scanPhase', short: 'phase' } },
  retroreflector: { resize: { y: 'length' }, tune: { key: 'refl', short: 'R' } },
  conicmirror: { resize: { y: 'dia' }, tune: { key: 'conic', short: 'k' } },
  cmirrorx: { resize: { y: 'length' }, tune: { key: 'f', short: 'f' } },
  cmirror: { resize: { y: 'length' }, tune: { key: 'f', short: 'f' } },
  oap: { resize: { y: 'length' }, tune: { key: 'f', short: 'f' } },
  lens: { resize: { y: 'dia' }, tune: { key: 'f', short: 'f' } },
  lensc: { resize: { y: 'dia' }, tune: { key: 'f', short: 'f' } },
  metalens: { resize: { y: 'dia' }, tune: { key: 'f', short: 'f' } },
  // Radii are the physics, so the tune knob drives R1 (and the shape
  // follows); resize sets the clear aperture, which is genuinely a size.
  thicklens: { resize: { y: 'dia' }, tune: { key: 'r1', short: 'R₁' } },
  asphericlens: { resize: { y: 'dia' }, tune: { key: 'k1', short: 'k₁' } },
  lensgroup: { resize: { y: 'dia' }, tune: { key: 'lastRadius', short: 'R last' } },
  telescope: { resize: { y: 'dia' }, tune: { key: 'f2', short: 'f₂' } },
  // The blue handle changes the physical front opening.
  // Objective EFL is an exact optical specification, not a safe free-drag
  // gesture: its former 1–200 mm tuning knob could make the derived barrel
  // and internal planes jump by hundreds of millimetres. Presets now handle
  // ordinary changes and Advanced parameters retain exact EFL entry.
  objective: { resize: { y: 'frontAperture' } },
  dichroic: { resize: { y: 'length' }, tune: { key: p => (p.dtype === 'bandpass' || p.dtype === 'notch' ? 'center' : 'cutoff'), short: 'λ' } },
  filter: { resize: { y: 'length' }, tune: { key: p => p.ftype === 'nd' ? 'trans' : p.ftype === 'bandpass' || p.ftype === 'notch' ? 'center' : 'cutoff', short: 'filter' } },
  bs: { resize: { uniform: 'size' }, tune: { key: 'ratio', short: 'T' } },
  polarizer: { resize: { y: 'length' }, tune: { key: 'pangle', short: 'axis' } },
  hwp: { resize: { y: 'length' }, tune: { key: 'a', short: 'axis' } },
  qwp: { resize: { y: 'length' }, tune: { key: 'a', short: 'axis' } },
  pbs: { resize: { uniform: 'size' } },
  isolator: { resize: { y: 'aperture' } },
  faraday: { resize: { y: 'aperture' }, tune: { key: 'fieldT', short: 'B' } },
  beamdisplacer: { resize: { y: 'aperture' }, tune: { key: 'axisDeg', short: 'axis', when: p => p.axisPlane !== 'normal' } },
  grating: { resize: { y: 'length' }, tune: { key: 'lines', short: 'lines' } },
  slit: { resize: { y: 'length' }, tune: { key: 'gap', short: 'gap' } },
  prism: { resize: { uniform: 'psize' }, tune: { key: 'apex', short: 'apex' } },
  freeglass: { resize: { uniform: 'scale' }, tune: { key: 'ior', short: 'n', when: p => p.material === 'constant' } },
  diffuser: { resize: { y: 'length' }, tune: { key: 'div', short: 'spread' } },
  slm: { resize: { y: 'length' }, tune: { key: 'zeroFrac', short: '0th', when: p => p.zeroOrder } },
  metasurface: { resize: { y: 'length' }, tune: { key: 'zeroFrac', short: '0th', when: p => p.zeroOrder } },
  dmd: { resize: { y: 'length' }, tune: { key: 'tilt', short: 'tilt' } },
  dm: { resize: { y: 'length' }, tune: { key: 'steer', short: 'steer' } },
  detector: { resize: { y: 'aperture' } },
  // Tunes the exponent, not the raw multiplier: dragging a 1..10⁷ linear
  // range would crawl through the first decade and never reach the rest.
  pmt: { resize: { y: 'aperture' }, tune: { key: 'gainLog', short: 'gain ×10^' } },
  camera: { resize: { y: 'ch' }, tune: { key: 'pixels', short: 'px' } },
  eye: { resize: { uniform: 'diameter' }, tune: { key: 'focus', short: 'f' } },
  display: { resize: { uniform: 'displayScale' } },
  beamdump: { resize: { y: 'aperture' } },
  aom: { resize: { y: 'aperture' }, tune: { key: 'deflect', short: 'deflect' } },
  aod: { resize: { y: 'aperture' }, tune: { key: 'centerDeflect', short: 'angle' } },
  phasemodulator: { resize: { y: 'aperture' }, tune: { key: 'depthDeg', short: 'depth' } },
  aotf: { resize: { y: 'aperture' } },
  phaseplate: { resize: { y: 'aperture' }, tune: { key: 'opdUm', short: 'OPD' } },
  delayline: { resize: { y: 'aperture' }, tune: { key: 'delayMm', short: 'ΔL', when: p => (p.moveMode || 'static') === 'static' } },
  pulsecompressor: { resize: { y: 'aperture' }, tune: { key: 'gddFs2', short: 'GDD' } },
  eom: { resize: { y: 'aperture' }, tune: { key: 'retardance', short: 'Δφ', when: p => p.modulate && p.driveMode !== 'switching' } },
  chopper: { resize: { uniform: 'diameter' }, tune: { key: 'chopDuty', short: 'duty', when: p => p.modulate } },
  crystal: { resize: { y: 'aperture' }, tune: { key: p => p.convert === 'opo' ? 'opoDepletion' : 'efficiency', short: 'η', when: p => p.convert !== 'none' } },
  opo: { resize: { y: 'aperture' }, tune: { key: 'signalWl', short: 'λs', when: p => (p.tuneMode || 'fixed') === 'fixed' } },
  opa: { resize: { y: 'aperture' }, tune: { key: 'signalWl', short: 'λs' } },
  glassrod: { resize: { x: 'rodlen', y: 'dia' }, tune: { key: 'ior', short: 'n', when: p => p.material === 'constant' } },
  sample: { resize: { x: 'aperture' }, tune: { key: 'transmission', short: 'T', when: p => p.transmitExc } },
  stage: { resize: { x: 'aperture' } },
  arrowann: { resize: { x: 'len' }, tune: { key: 'width', short: 'stroke' } },
  figureframe: { resize: { x: 'w', y: 'h', anchor: true } },
  highlight: { resize: { x: 'w', y: 'h', anchor: true } },
  // Resized about its centre, so a region aimed at a feature stays on it.
  zoom: {
    resize: {
      x: p => (p.shape === 'circle' ? null : 'w'),
      y: p => (p.shape === 'circle' ? null : 'h'),
      uniform: p => (p.shape === 'circle' ? 'w' : null),
    },
    tune: { key: 'mag', short: 'mag ×', pixelsPerStep: 1 },
  },
  box: { resize: { x: 'w', y: 'h' } },
  blocker: { resize: { x: 'w', y: 'h' } },
  textlabel: { resize: { uniform: 'fontSize' } },
  // Their round handles set the geometry; the square corners size the label,
  // as on a text label.
  ruler: { resize: { uniform: 'fontSize' } },
  goniometer: {
    resize: { uniform: 'fontSize' },
    // Dragging up opens the angle whichever way its second arm opens; the
    // direction is fixed when the knob is grabbed, so the drag runs on
    // smoothly through 0°.
    tune: { key: 'angle', short: 'θ', pixelsPerStep: 0.5, direction: p => (p.angle < 0 ? -1 : 1) },
  },
  probe: { resize: { uniform: 'displayScale' } },
  gascell: { resize: { x: 'length', y: 'height' }, tune: { key: 'transparency', short: 'transp.' } },
  window: { resize: { y: 'length' }, tune: { key: 'transparency', short: 'transp.' } },
};

for (const [type, direct] of Object.entries(DIRECT)) {
  if (registry[type]) registry[type].direct = direct;
}

export function getDirectManipulation(el) {
  const def = registry[el?.type];
  if (!def?.direct) return null;
  const resolveKey = value => typeof value === 'function' ? value(el.params) : value;
  const resize = def.direct.resize && (!def.direct.resize.when || def.direct.resize.when(el.params))
    ? Object.fromEntries(Object.entries(def.direct.resize).filter(([key]) => key !== 'when').map(([key, value]) => [key, resolveKey(value)]))
    : null;
  const rawTune = def.direct.tune;
  let tune = null;
  if (rawTune && (!rawTune.when || rawTune.when(el.params))) {
    const key = resolveKey(rawTune.key);
    const param = (def.params || []).find(spec => spec.key === key);
    if (param && (param.type === 'number' || param.type === 'optsize' || param.type === 'derived')) tune = { ...rawTune, key, param };
  }
  return resize || tune ? { resize, tune } : null;
}

// User-facing capability metadata. The distinction is deliberately explicit:
// simulated elements affect traced rays, configurable elements need an active
// mode, and diagram-only elements are honest visual annotations/placeholders.
const ELEMENT_HELP = {
  opa: 'A seeded optical parametric amplifier in a box. The pump enters the upper rear port and the seed the lower one; each continues at its own height, so the residual pump leaves opposite the pump port and the amplified signal opposite the seed port, with the idler between them. Set it like a data sheet: the tuned signal wavelength, the gain bandwidth (a Gaussian gain spectrum) and the peak small-signal gain at the pump\'s peak intensity. The amplification itself is computed: instant by instant through the pulses, one pump photon for one signal and one idler photon, with the pump energy as the limit, and only the part of a broadband seed that falls in the gain band grows. The sources need an average-power setting. OPAs can be cascaded: line a second one up behind the first, and it is pumped by the residual pump and seeded by the amplified signal, as in a preamplifier followed by a power amplifier. Phase matching, beam profiles, walk-off, back-conversion, parametric noise, modulated (gated) beams, seeds whose spectrum was filtered upstream and feedback loops are not simulated; the OPA calculator explains the model and its limitations.',
  opo: 'An optical parametric oscillator in a box: pump light entering the rear aperture within its angular and wavelength acceptance becomes a signal on the front axis and an optional idler on a parallel port, by the same phenomenological model as the crystal\'s OPO mode. The signal can be fixed, swept or stepped through a list. The unconverted pump is discarded inside; threshold, gain, cavity length and synchronisation are not simulated.',
  cwlaser: 'Emits a steady monochromatic collimated beam at one wavelength.',
  pulsedlaser: 'Emits a mode-locked pulse train; its bandwidth follows the pulse duration while transform-limited, or is set by hand.',
  sclaser: 'Emits a configurable pulsed supercontinuum band as a collimated beam. Its pulse duration is set directly, never shorter than the band\u2019s transform limit.',
  ledsource: 'Emits a collimated beam of incoherent light from an LED behind its own collimator, with an illustrative single-colour or two-band white spectrum. It never interferes, and its residual divergence is not modelled.',
  pointsource: 'Emits isotropic light — monochromatic, broadband, or the line spectrum of a gas discharge lamp. Any optical element within the capture range catches its rays and acts on them as on any light; a lens, a mirror, a fiber tip or a detector collects them, and after any other optic only the range that is left still counts. Light that nothing catches fades out within a short distance. The range is a drawing convention for how far an isotropic emitter stays visible, not an inverse-square calculation. A parabolic mirror with the source at its focus collimates it.',
  objarrow: 'Traces a ray fan from the object’s tip, from its tip and its base (the base’s fan drawn in a second colour, at the same wavelength), or from its middle on the optical axis, or draws the three textbook principal rays from its tip lens by lens, as a construction that nothing in the scene stops; and it separately draws an ideal paraxial image through every lens on its axis (thin lenses, objectives, and thick lenses, aspheres and lens groups through their cardinal points), with a readout of where each image forms, its magnification and whether it is real and upright; the image marker does not model downstream clipping or aberrations. The fan is aimed at the central two-thirds of the first lens, glass face or mirror on the object’s axis, narrowed to any slit, iris or stop in front of it, or points straight ahead at a set angle. Keeping off the edge, where rays leave at the steepest angles, helps the lenses after it catch them; a tall object close to the first lens’s focal plane can still send its edge rays past the next lens. The shape (arrow, letter F, tree or star) is centred on the Object’s position.',
  mirror: 'Reflects rays with configurable size and reflectivity.',
  retroreflector: 'A right-angle pair of mirrors that reflects any incoming ray back antiparallel to its incidence direction, independent of angle. Its delay-line motion starts at the placed position and periodically slides the whole element away along its own apex axis, only ever lengthening the round-trip optical path over a user-set range — a physical model of a mechanical retroreflecting delay stage.',
  galvo: 'Reflects rays from a static or animated ideal quasistatic mechanical scan angle; high scan rates use a slowed preview.',
  conicmirror: 'Exact conic intersections and surface normals, with a real central opening. k = 0: sphere; −1: parabola; below −1: hyperbola. Radius 0: plane. The coated side reflects; the back and coating losses absorb. The opening is capped at the diameter; an impossible spherical/elliptical radius is enlarged to keep the aperture real (see Geometry used). 2D ray geometry only: no diffraction, spider vanes, coating spectrum, or calibrated IR throughput.',
  polygonscanner: 'Traces reflection from every facet of a rotating regular polygon, so the angle doubling and the pupil walk fall out of the geometry rather than being modelled. Facet rate = facets × RPM / 60. The usable window is ideal synchronized blanking centred on the facet — green hub open, amber blanked — and is not derived from your beam: compare the beam against the facet width readout and close the window before the beam straddles two facets. No telecentric scan optics, facet-to-facet angular error, or material removal model.',
  cmirrorx: 'Diverges reflected rays off a real spherical surface of radius 2f, so it carries the spherical aberration a real one does.',
  cmirror: 'Focuses reflected rays off a real spherical surface of radius 2f — marginal rays cross ahead of the paraxial focus, which is the aberration a parabolic mirror exists to avoid.',
  oap: 'Reflects off the true parabola, so a source at its focus leaves exactly collimated at any aperture — no spherical aberration, unlike a spherical mirror.',
  lens: 'Bends rays with a thin-lens, paraxial focal-length model. Pulse GDD silently assumes N-BK7 and a diameter-aware sag thickness.',
  lensc: 'Diverges rays with a negative thin-lens focal length. Pulse GDD silently assumes N-BK7 and a diameter-aware sag thickness.',
  metalens: 'A flat paraxial phase-gradient proxy with design-wavelength focal length, diffractive chromatic shift or an idealized achromatic band, and user-set focusing efficiency.',
  lensgroup: 'Traces a whole prescription — one row per surface, with radius, spacing and the glass that follows — as real glass bodies. Cemented and air-spaced groups are the same table, so an achromatic doublet corrects its own colour instead of being told to. Pulse GDD follows the real traced path through each glass.',
  thicklens: 'Refracts through two separated spherical or flat faces of selectable catalogue glass; focal distance, spherical and chromatic aberration, and pulse GDD all follow the traced geometry.',
  asphericlens: 'Refracts through exact conic-plus-even-polynomial faces, so changing k or A₄/A₆/A₈ changes the physical ray intersections and aberration rather than only the drawing.',
  telescope: 'Applies two thin lenses separated by their focal lengths. Each lens uses the same silent N-BK7 sag estimate for pulse GDD.',
  objective: 'Choose a plausible generic objective starting point, or open Advanced parameters for exact catalogue values. EFL is the focal length of the whole objective as one equivalent lens; working distance is independent of it, and long-working-distance designs really do focus beyond their own EFL. Magnification is reported for a 200 mm tube lens. The equivalent plane is placed so light focuses one working distance past the front tip. It can lie outside the drawn barrel for long-working-distance designs; it represents the whole objective, not a physical glass surface. Rated NA is the back pupil (2fNA): a beam filling it converges at the rated angle, and overfilling loses the overflow to the barrel. Pulse GDD uses a class-typical 30 mm N-BK7 equivalent that can differ by about 2x from a real objective.',
  dichroic: 'Transmits or reflects wavelength bands around its configured cutoff, or reflects one band and transmits both sides of it (band reflector), optionally reflecting only part of that band as an output coupler.',
  filter: 'Passes a spectral band, blocks one as a notch, or attenuates intensity as a neutral-density filter.',
  bs: 'Splits incident light into transmitted and reflected branches.',
  grating: 'Creates selected diffraction orders using the grating equation.',
  prism: 'Refracts through all three drawn boundaries with selectable catalogue-glass dispersion and traced path-length GDD.',
  freeglass: 'Refracts through a directly editable boundary of straight segments and exact circular arcs. Supports constant index or selectable catalogue-glass dispersion and traced GDD; overlapping glass bodies are not surface-merged.',
  diffuser: 'Spreads incident light into a configurable angular fan.',
  glassrod: 'Refracts at every glass-air boundary and supports total internal reflection. Catalogue materials add traced path-length GDD; constant index keeps legacy behavior.',
  polarizer: 'Applies a linear polarization axis and Malus-law attenuation.',
  hwp: 'Rotates linear polarization around the configured fast axis.',
  qwp: 'Applies quarter-wave retardance, producing linear, elliptical, or circular polarization from the input state.',
  pbs: 'Separates orthogonal polarization states into two paths.',
  isolator: 'Passes light in one direction and blocks reverse propagation.',
  faraday: 'Turns the polarization by V·B·L in a sense set by its magnetic field, so a return pass doubles the turn.',
  beamdisplacer: 'Splits light into an ordinary and an extraordinary beam, orthogonally polarized and side by side, by the walk-off of a birefringent crystal.',
  slit: 'Blocks rays outside the configured aperture gap.',
  beamdump: 'Absorbs incident rays.',
  blocker: 'Absorbs rays but stays hidden in exported figures.',
  phaseplate: 'Retards part of the beam without bending it \u2014 invisible on its own, and the thing an interferometer exists to reveal.',
  slm: 'Reflects by default and can overlay lens-array, grating, steering, or speckle functions.',
  metasurface: 'A patterned layer on a thin transparent carrier, working in transmission by default. Overlays the same lens-array, grating, steering, and speckle functions as the SLM, with an optional undiffracted zeroth order — but the phase profile is fixed at fabrication rather than programmable.',
  dmd: 'Routes a configurable binary micromirror pattern into ON and optional OFF orders.',
  dm: 'Applies continuous reflective tip, tilt, and paraxial defocus.',
  detector: 'Measures qualitative ray signal, spectrum, polarization, and spot span.',
  pmt: 'Multiplies a faint signal into a readable one, and reports whether it actually clears the tube\u2019s own dark floor.',
  camera: 'Measures a pixel-integrated one-dimensional intensity profile and resolves supported same-source interference from sized CW, pulsed and supercontinuum beams.',
  eye: 'A reduced eye: focuses through a configurable pupil, set by focal length or dioptres; reports the retinal signal, spot and power; and can reflect part of the light back, mirror-like or diffusely.',
  display: 'Shows the live qualitative output of a linked photodetector, PMT, camera, or retina.',
  aom: 'Deflects first-order light with a configurable modulation efficiency and zero order, under square, sine or sawtooth RF modulation (the ramp sweeping from falling through triangular to rising). A square gate can also draw both orders chopped in opposition, so the switching stays visible on a beam drawn as a steady line.',
  phasemodulator: 'Writes a voltage-driven optical path across the whole beam without touching its polarization \u2014 invisible alone, and an amplitude modulator in one arm of an interferometer.',
  aod: 'Steers first-order light to a set deflection angle, held static or swept, with wavelength-dependent scanning and an optional zero order.',
  aotf: 'Selects one or more spectral lines and passes them straight through — multiplexed, with every line open at once, or sequential, stepping through them one at a time. The beam depleted of those lines is deflected to a configurable angle and can be shown or hidden.',
  delayline: 'Adds a configurable folded optical-path delay while preserving the outgoing beam axis; the stage can hold one delay or sweep between two.',
  pulsecompressor: 'Adds a bounded second-order spectral-phase correction as positive or negative GDD. It can compress a pulse only by cancelling opposite accumulated GDD; higher-order phase and a physical grating, prism, or chirped-mirror layout are not modeled.',
  eom: 'Applies voltage-controlled polarization retardance — either a fixed waveplate-like shift, or a square-wave switch between two retardance states at a set frequency; an analyzer converts either into intensity modulation.',
  chopper: 'Gates finite-duration pulse trains in time and draws CW light as a chunked on/off pattern matching its duty cycle; detector readings use the duty-averaged CW power.',
  crystal: 'Converts a configurable fraction of pump power — single-pass fractions are capped at 60 %, a conservative application limit rather than a physical one — into second-order (SHG and two-beam SFG), THG, supercontinuum, OPO, or custom output. The supercontinuum band is estimated from the pump wavelength and the chosen medium, or set by hand. The χ⁽²⁾ mode doubles every beam and, when a second wavelength is present, also mixes the pair, drawing on what doubling leaves of both beams so the mixed line sits alongside the two harmonics — but only while their pulses reach the crystal together, which is how time zero is found. OPO mode removes an authored pump depletion, up to 95 % since it builds over many round trips, splits it by Manley–Rowe and gives signal and idler their own linewidths and pulse durations. The χ⁽²⁾ mode can take a real crystal, BBO, cut at an angle: its phase matching then sets how much of the efficiency is left at each angle, wavelength and polarization, and how long the harmonic of a short pulse lasts. In the other modes phase matching is not simulated; nor are threshold and cavity dynamics.',
  sample: 'Attenuates excitation and can emit up to five stacked signals at once — fluorescence, SHG, THG, SFG, and CARS. Parametric signals are forward-generated with an optional weaker epi (backward) lobe; SFG and CARS additionally require two different excitation wavelengths at the same spot.',
  stage: 'Mechanically clips rays outside its clear aperture and optionally contains a sample. The piezo stage can scan the sample along its long axis (XY), along the beam axis (Z, depth), or raster both together; a resin sample can also show pulsed 2PP voxel marks.',
  probe: 'Reads the light crossing its sampling circle: average power adds up every beam there, as a power meter would, averaged over any modulation; with several beams, the spectrum sums them, the wavelength view lists them, polarization shows each, and the time view says whether their pulses arrive together or how far apart. With one beam it reads that beam; pulse duration reads the nearest beam. Optical path and delay gives Σ n·L and the group delay Σ n_g·L / c since the source along the nearest ray, and what lies between it and the nearest such probe upstream on the same beam.',
  arrowann: 'Diagram annotation; does not interact with rays.',
  figureframe: 'Canvas-only export crop. Its border and handles never appear in the exported figure.',
  textlabel: 'Markdown annotation with headings, lists, emphasis, code, and LaTeX formulas between $ signs; web and DOI addresses become clickable links. It does not interact with rays.',
  highlight: 'Background wash for calling out a region of the sketch; always drawn behind rays and elements, never interacts with rays.',
  ruler: 'Measures a distance in bench millimetres and labels it with Markdown and LaTeX; {value} in the label is the measurement. It never interacts with rays.',
  goniometer: 'Measures the angle between two arms from a vertex and labels it with Markdown and LaTeX; {value} in the label is the measurement. It never interacts with rays.',
  zoom: 'Draws a region of the setup again, enlarged, elsewhere on the canvas, with an optional scale bar in bench millimetres. Shapes grow with the magnification while lines keep their weight; text, arrows and probes are not enlarged. Diffraction-limited focus draws an ideal Gaussian waist (w₀ = λ/πNA) where a beam focuses in the region. It never interacts with rays.',
  box: 'Generic enclosure with explicit pass-through or beam-blocking behavior.',
  gascell: 'Diagram-only gas cell housing for gas-filled hollow-core fiber setups; never bends, blocks, or absorbs a ray.',
  window: 'Diagram-only optical window; never bends, blocks, or absorbs a ray.',
};

const DIAGRAM_ONLY = new Set(['arrowann', 'textlabel', 'figureframe', 'highlight', 'zoom', 'ruler', 'goniometer', 'gascell', 'window']);
const SHAPERS = new Set(['slm', 'metasurface']);

export function getElementMeta(type, params = {}, context = {}) {
  let tier = DIAGRAM_ONLY.has(type) ? 'diagram' : 'simulated';
  let note = '';
  // A registry-level override (detector-instruments.js sets one per
  // instrument) is more specific than this generic fallback table and must
  // win -- otherwise every Detectors-category tagline outside the live
  // palette (the wiki build, search strings built from this path) silently
  // reverts to the generic text the moment a type also happens to appear in
  // ELEMENT_HELP below.
  let description = registry[type]?.description || ELEMENT_HELP[type] || 'Optical workbench component.';
  const displayLinkMissing = type === 'display' && params.sensorId
    && context.element && Array.isArray(context.elements)
    && !resolveDisplaySensor(context.element, context.elements);

  if (type === 'objective' && objectiveMediumKey(params) === 'legacy') {
    tier = 'configurable';
    note = 'This older high-NA sketch did not record a front medium. Choose air, water, oil, or a custom index before treating its rated NA as configured.';
  } else if (type === 'objective' && objectiveMediumKey(params) !== 'air') {
    note = 'Medium and NA set a qualitative angular acceptance guide. The curved immersion bridge is schematic; it does not add refraction, focal shift, wetting, or aberration correction.';
  } else if (type === 'objective') {
    note = 'Dry objectives are capped at NA 0.85, the practical ceiling for real dry designs. NA sets the back-pupil diameter 2fNA, so it changes the focusing cone and what an overfilled beam costs.';
  } else if (type === 'metalens' && params.designType === 'achromatic') {
    note = 'The configured band holds one idealized geometric focus. Meta-atom group-delay limits, PSF, Strehl, field angle, fabrication feasibility, and wavelength-dependent efficiency are not solved.';
  } else if (type === 'metalens') {
    note = 'Focal length follows f(λ) = f₀λ₀/λ. Focusing efficiency is a user-set power fraction; unfocused zeroth order and scatter are not drawn.';
  } else if (type === 'phaseplate') {
    note = 'On its own this element changes no intensity anywhere \u2014 recombine it against a reference arm to turn the phase into fringes. The profile spans the clear aperture, so match the aperture to the beam; \u201cFringes across the beam\u201d reports what the light actually picks up. A wedge near half a fringe swings the port total hardest; at a whole fringe the written phases cancel and the total stops moving while the profile still shows the pattern, which is when the readout says so.';
  } else if (type === 'pmt') {
    note = 'Gain multiplies the signal and the dark floor together, so it lifts a faint signal into a readable range but never improves the signal-to-dark ratio. Collect more light to do that. Output clips at the configured maximum, where a brighter input stops reading brighter.';
  } else if (type === 'aod') {
    note = 'Deflection is set directly in degrees, not derived from a crystal and an acoustic velocity, so the angles here need not belong to any real device \u2014 a real deflector reaches a few degrees at most. Efficiency is flat across the scan, where a real one falls away toward both ends, and the optical frequency shift a deflector applies is not carried: at 80 MHz it moves 532 nm by 7.6\u00d710\u207b\u2075 nm, far below anything this workbench resolves.';
  } else if (type === 'eom' && !params.modulate) {
    tier = 'configurable';
    note = 'Apply voltage to set a polarization retardance; use a downstream polarizer or PBS for amplitude modulation.';
  } else if (type === 'eom' && params.modulate && params.driveMode === 'switching') {
    note = params.switchMode === 'custom'
      ? 'The two retardance states alternate at the switching frequency. A downstream polarizer or PBS turns that into real intensity modulation — with a pulsed source, individual pulses are routed by the state they meet, so a photodetector on a screen shows the modulated train.'
      : 'Alternates the incoming polarization between two orthogonal states (H↔V) at the switching frequency; no crystal-axis tuning needed. Put a polarizer or PBS downstream to turn it into intensity modulation — with a pulsed source, individual pulses are routed by the state they meet, so a photodetector on a screen shows the modulated train.';
  } else if (type === 'display' && (!params.sensorId || displayLinkMissing)) {
    tier = 'configurable';
    note = displayLinkMissing
      ? 'The linked sensor is no longer in this sketch. Choose another input; the data cable never changes traced rays.'
      : 'Choose a sensor input in the inspector. The drawn cable carries data only and never changes traced rays.';
  } else if (type === 'crystal' && (!params.convert || params.convert === 'none')) {
    tier = 'configurable';
    note = 'Choose a conversion mode to generate an output wavelength.';
  } else if (SHAPERS.has(type) && (!Array.isArray(params.layers) || params.layers.length === 0)) {
    tier = 'configurable';
    // An unpatterned shaper is whatever its own default geometry makes it:
    // a mirror for the SLM, a clear window for a transmissive metasurface.
    note = params.transmissive
      ? 'Currently a clear window. Add an optical structure to shape the wavefront.'
      : 'Currently a plain reflector. Add an optical structure to shape the wavefront.';
  } else if (DIAGRAM_ONLY.has(type)) {
    note = 'This element is intentionally visual and never changes traced rays.';
  } else if (GLASS_BODY_TYPES.has(type)) {
    const cemented = context.element && Array.isArray(context.elements)
      ? touchingGlassBody(context.element, context.elements)
      : null;
    const adjusted = type === 'thicklens' ? thickLensAdjustment(params)
      : type === 'asphericlens' ? asphericLensAdjustment(params)
        : null;
    if (cemented) {
      tier = 'configurable';
      note = `This body is touching another glass body. The tracer cannot resolve two interfaces that close together, so one of them is skipped and the rays are wrong — not obviously wrong, just wrong. Leave at least ${MIN_CEMENT_GAP} mm between them; a real cemented group is a 10-20 µm layer of not-quite-glass anyway.`;
    } else if (adjusted) {
      note = type === 'asphericlens'
        ? `Requested asphere geometry is outside the finite-aperture safety bounds or would cross the other face. The trace uses ${formatAsphericGeometry(params)}; see Geometry used below.`
        : `Requested radii or thickness cannot close at this aperture. The trace uses ${formatRealizedGeometry(params)}; see Geometry used below.`;
    } else if (type === 'thicklens') {
      note = 'A 2D meridional singlet with spherical or flat faces and visible-band catalogue approximations. Use Aspheric lens for conic/even-polynomial faces; skew rays, coatings, and calibrated off-axis aberrations are not modeled.';
    } else if (type === 'asphericlens') {
      note = 'The trace uses the standard even-asphere sag with exact intersections and surface normals in a 2D meridional section. Paraxial focal readouts use vertex curvature; diffraction, skew rays, coatings, and manufacturing tolerances are not modeled.';
    } else {
      note = 'Straight and circular-arc boundaries use qualitative geometric refraction. Nested or overlapping glass bodies are not surface-merged.';
    }
  } else if (type === 'stage' && params.voxelPreview) {
    note = 'Pulsed arrivals leave canvas-only 2PP voxel markers in the mounted sample; marker size/opacity qualitatively broadens with Z (depth) offset from focus. This is a 2D scan preview, not a threshold, dose, curing, or true 3D fabrication simulation.';
  } else if (type === 'stage' && params.pzMode && params.pzMode !== 'static') {
    note = 'The piezo stage motion is a display-time animation of the mounted sample — "sync" is a simple serpentine raster, not a calibrated piezo trajectory.';
  } else if (type === 'display') {
    note = 'The screen mirrors a linked sensor’s qualitative tracer output. Its data cable never changes traced rays.';
  }

  const labels = { simulated: 'Simulated', configurable: 'Needs setup', diagram: 'Diagram only' };
  return {
    tier,
    status: labels[tier],
    description,
    note,
  };
}

// Search names for the drawing tools -- the arrow and the two fibers -- which
// have no registry entry to carry aliases of their own. The palette and the
// wiki hub both read them here, keyed by palette tool (the wiki pages of the
// fibers share those keys).
export const DRAWING_TOOL_ALIASES = {
  drawarrow: ['draw arrow', 'arrow annotation', 'beam path', 'pointer', 'multi-point arrow'],
  fiber: ['optical fiber', 'fibre', 'optical fibre', 'patch cable', 'patch cord', 'fiber optic', 'connector', 'single-mode fiber', 'SMF', 'hollow-core fiber', 'HCF', 'fiber link'],
  barefiber: ['bare fibre', 'cleaved fiber', 'no connector', 'flat termination', 'optical fiber', 'fibre', 'fiber tip'],
};

export const categories = [
  'Annotations',
  'Sources',
  'Mirrors',
  'Lenses',
  'Fibers',
  'Filters & Splitters',
  'Dispersive elements',
  'Polarization',
  'Beam Block',
  'Wavefront Shaping',
  'Detectors',
  'Modulators',
  'Pulse Timing',
  'Nonlinear Optics',
  'Specimens',
  'Custom',
  'Lab elements',
];

// The order the palette lists a category in: ungrouped components first, so
// one belonging to no family reads as its own thing rather than as a stray
// member of the subsection above it, then each named family in turn. Shared
// with the wiki builder so its index cannot drift out of step with the
// library it is documenting.
export function paletteOrderedTypes(category) {
  const entries = Object.entries(registry)
    .filter(([, def]) => def.category === category && !def.hidden)
    .sort((a, b) => (a[1].paletteOrder ?? 100) - (b[1].paletteOrder ?? 100));
  const grouped = new Map();
  const ungrouped = [];
  for (const [type, def] of entries) {
    if (!def.paletteGroup) { ungrouped.push(type); continue; }
    if (!grouped.has(def.paletteGroup)) grouped.set(def.paletteGroup, []);
    grouped.get(def.paletteGroup).push(type);
  }
  return [...ungrouped, ...[...grouped.values()].flat()];
}

export function getSize(el) {
  const d = registry[el.type];
  if (d.size_ && typeof d.size_ === 'function') return d.size_(el);
  if (typeof d.size === 'function') return d.size(el);
  return d.size;
}

// Axis-aligned world bounds for fitting/export. This includes common labels
// and the probe's readout card, which extend beyond the element hit box.
// `elements` is the scene the element is drawn in: a probe's card is sized by
// what it prints, and some of that -- a power in watts, whether a spectrum is
// "relative" -- is read from the sources, so the bounds need the same scene
// the drawing was given.
export function getVisualBounds(el, { includeLabel = true, elements = [] } = {}) {
  const d = registry[el.type];
  if (!d) return null;
  const sz = getSize(el);
  const a = (el.rot || 0) * Math.PI / 180;
  const ex = (Math.abs(sz.w * Math.cos(a)) + Math.abs(sz.h * Math.sin(a))) / 2;
  const ey = (Math.abs(sz.w * Math.sin(a)) + Math.abs(sz.h * Math.cos(a))) / 2;
  const anchor = boxAnchor(el);
  const cx = el.x + anchor.x * Math.cos(a) - anchor.y * Math.sin(a);
  const cy = el.y + anchor.x * Math.sin(a) + anchor.y * Math.cos(a);
  let x0 = cx - ex, x1 = cx + ex, y0 = cy - ey, y1 = cy + ey;

  if (el.type === 'probe') {
    // The card is counter-rotated to stay upright, so its world box is
    // axis-aligned and offset from the element — not a rotation of some
    // element-local rectangle.
    const scale = probeScale(el);
    const place = probeCardPlacement(el, probeCard(el, probeAt(el.x, el.y), elements), scale);
    const left = el.x + place.x, top = el.y + place.y;
    x0 = Math.min(x0, left); x1 = Math.max(x1, left + place.w);
    y0 = Math.min(y0, top); y1 = Math.max(y1, top + place.h);
  }

  // Parts drawn away from the element's own box -- a zoom's enlarged view --
  // given as local boxes and rotated with the element.
  for (const box of d.extraBounds?.(el) || []) {
    for (const [lx, ly] of [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]) {
      const x = el.x + lx * Math.cos(a) - ly * Math.sin(a);
      const y = el.y + lx * Math.sin(a) + ly * Math.cos(a);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }

  if (includeLabel && el.showLabel && el.label) {
    const width = Math.max(8, String(el.label).length * 6.2);
    const pos = el.labelPos || 'b';
    // Placed around the box centre, as labelSVG() draws it.
    if (pos === 'b') {
      const y = cy + ey + 13;
      x0 = Math.min(x0, cx - width / 2); x1 = Math.max(x1, cx + width / 2); y1 = Math.max(y1, y + 3);
    } else if (pos === 't') {
      const y = cy - ey - 7;
      x0 = Math.min(x0, cx - width / 2); x1 = Math.max(x1, cx + width / 2); y0 = Math.min(y0, y - 11);
    } else if (pos === 'l') {
      x0 = Math.min(x0, cx - ex - 7 - width); y0 = Math.min(y0, cy - 7); y1 = Math.max(y1, cy + 7);
    } else {
      x1 = Math.max(x1, cx + ex + 7 + width); y0 = Math.min(y0, cy - 7); y1 = Math.max(y1, cy + 7);
    }
  }
  return { x0, y0, x1, y1 };
}

// The world direction an element's data port faces, as a unit vector. The
// port is stored in element-local coordinates, so it has to be rotated with
// the element before it means anything on the bench.
export function dataPortDirection(el) {
  const raw = registry[el?.type]?.dataPort;
  const port = typeof raw === 'function' ? raw(el) : raw;
  const angle = (el?.rot || 0) * Math.PI / 180;
  const x = (port?.x || 0) * Math.cos(angle) - (port?.y || 0) * Math.sin(angle);
  const y = (port?.x || 0) * Math.sin(angle) + (port?.y || 0) * Math.cos(angle);
  const length = Math.hypot(x, y);
  return length > 1e-9 ? { x: x / length, y: y / length } : { x: 1, y: 0 };
}

// Somewhere to drop `el` that no existing element already occupies. Searches
// outward from `near`, trying the `prefer` direction first and fanning to
// either side before widening the ring, so a screen lands on the side the
// sensor's cable actually leaves from whenever that side is free.
//
// Only element boxes count as occupied. Beams are deliberately ignored: a
// screen is a bench instrument that reads a cable, it does not block light,
// and refusing every spot a ray crosses would leave nowhere to put it in a
// busy sketch.
export function findFreePlacement(el, elements, near, prefer = { x: 1, y: 0 }) {
  const size = getSize(el);
  const margin = 14;
  const occupied = elements
    .filter(other => other && other.id !== el.id)
    .map(other => getVisualBounds(other, { elements }))
    .filter(Boolean);

  const fits = (x, y) => {
    const bounds = getVisualBounds({ ...el, x, y }, { elements });
    if (!bounds) return false;
    return !occupied.some(other => bounds.x0 - margin < other.x1 && bounds.x1 + margin > other.x0
      && bounds.y0 - margin < other.y1 && bounds.y1 + margin > other.y0);
  };

  const baseAngle = Math.atan2(prefer.y, prefer.x);
  const fan = [0, 28, -28, 56, -56, 90, -90, 124, -124, 152, -152, 180];
  // `near` is the sensor's centre and the returned point is the screen's
  // centre, so the first ring has to clear half the screen before it clears
  // anything else — plus a gap wide enough to leave the data cable readable.
  const firstRing = Math.max(size.w, size.h) / 2 + 58;
  const ringStep = 34, rings = 12;
  for (let ring = 0; ring < rings; ring++) {
    const radius = firstRing + ring * ringStep;
    for (const degrees of fan) {
      const angle = baseAngle + degrees * Math.PI / 180;
      const x = near.x + Math.cos(angle) * radius;
      const y = near.y + Math.sin(angle) * radius;
      if (fits(x, y)) return { x: Math.round(x), y: Math.round(y) };
    }
  }
  // Every candidate was blocked. Place it beyond the whole search area rather
  // than on top of something: an overlap the user must untangle is worse than
  // a screen further out than they expected.
  const radius = firstRing + rings * ringStep;
  return {
    x: Math.round(near.x + Math.cos(baseAngle) * radius),
    y: Math.round(near.y + Math.sin(baseAngle) * radius),
  };
}

// element label, drawn OUTSIDE the rotated group: always upright, positioned
// around the element's rotated bounding box (labelPos: b/t/l/r)
export function labelSVG(el) {
  if (!el.showLabel || !el.label) return '';
  const sz = getSize(el);
  const a = (el.rot || 0) * Math.PI / 180;
  const ex = (Math.abs(sz.w * Math.cos(a)) + Math.abs(sz.h * Math.sin(a))) / 2;
  const ey = (Math.abs(sz.w * Math.sin(a)) + Math.abs(sz.h * Math.cos(a))) / 2;
  const pos = el.labelPos || 'b';
  // Beside the drawn box, which is not always centred on the origin (a
  // laser's housing grows backwards from its exit).
  const off = boxAnchor(el);
  let x = el.x + off.x * Math.cos(a) - off.y * Math.sin(a);
  let y = el.y + off.x * Math.sin(a) + off.y * Math.cos(a);
  let anchor = 'middle', base = '';
  if (pos === 'b') y += ey + 13;
  else if (pos === 't') y -= ey + 7;
  else if (pos === 'l') { x -= ex + 7; anchor = 'end'; base = 'dominant-baseline="central"'; }
  else { x += ex + 7; anchor = 'start'; base = 'dominant-baseline="central"'; }
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" ${base} font-size="11" fill="#444">${esc(el.label)}</text>`;
}

export function createElement(type, x = 0, y = 0) {
  const d = registry[type];
  const params = {};
  for (const p of d.params || []) {
    if (p.type === 'readout' || p.type === 'derived' || p.type === 'derived-select' || p.type === 'section') continue;
    params[p.key] = Array.isArray(p.def) ? JSON.parse(JSON.stringify(p.def)) : p.def;
  }
  return { id: uid(), type, x, y, rot: 0, label: '', showLabel: false, params,
    ...(d.scattering ? { scatterSeed: newScatterSeed() } : {}),
  };
}
