// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// 2D ray-tracing engine.
// Builds world-space surfaces from elements, propagates rays from every source,
// and returns drawables: stroked polylines (line-mode / beam edges) and filled
// polygons (beam-mode envelope between the two edge rays).

import { mayArriveApart, splitArrivals } from './arrival-split.js';
import { LINE_BEAM_RADIUS_MM, MIN_SPACE_OVERLAP, OPPOSITE_COSINE, overlapInSpace } from './beam-overlap.js';
import { readingScope } from './readout-scope.js';
import { emissionRayCount } from './emission.js';
import { NONLINEAR_ORDER, MAX_SPOTS, MIN_HALF_ANGLE, SPOT_SPACING_MM, bundleFocus, gaussianFocus, linearPathFraction, volumeEmissionPoints } from './sectioning.js';
import { POINT_SOURCE_CANVAS_THRESHOLD } from './point-source-rendering.js';

import {
  registry, OBJ_SHAPES, objectEnds, EPI_CAPABLE_KINDS as EPI_KINDS, MIXING_KINDS, phasePlateOpdFraction,
  ISOTROPIC_KINDS, MODIFIER_KINDS, EMISSION_ORDER, EMISSION_OFFSET_NM, NONLINEAR_SIGNAL_KINDS,
  sumFrequencyWl, carsAntiStokesWl, ramanShifts, ramanStokesWl,
  drivingExcitationWl, channelNeedsExcitationProbe, specimenTypeOf,
  fluorophoreSpec, fluorophoreAbsorption, metalensFocalLength, opoPortLocal, OPO_ACCEPTANCE_DEG,
  opaPortLocal, OPA_ACCEPTANCE_DEG, twoBeamOrders,
} from './elements.js';
import { arrivingPulse, planOpa, chirpedSignalPulse, MAX_OPA_STAGES, MIN_PHASE_KEPT_GAIN } from './opa.js';
import { chirpMismatch, crsResolutionCm, ramanShiftCm, spectralFocusingShiftCm } from './coherent-raman.js';
import { toLocal, toWorld, rotPt, dot, sub, add, mul, norm, perp, wavelengthToColor, D2R, distToSegment } from './util.js';
import { C_MM_PER_NS, CLOSED_GATE, averagedPulse, gateAverage, gatedWidthFs, highestTransmission, meanGateTransmission, pulseDurationNs, pulseGateTransmission, traceValueAt, withoutAttenuation } from './pulses.js';
import { normalizeAotfChannels, aotfChannelTransmission, normalizeAotfPassband, aotfWingHalfWidth } from './aotf.js';
import { aodDeflectionDeg } from './acousto-optic.js';
import { capillaryLossDbPerM, fiberPropagation, hollowCoreCoefficients } from './fiber.js';
import { propagateEnvelope, fieldMetrics } from './pulse-field.js';
import { pathPhaseFit, higherOrderPhaseRad, PATH_PHASE_HIGHER_ORDER_RAD } from './path-phase.js';

// What each argon capillary did on the last trace, for its inspector panel.
const hollowReadings = new Map();
const hollowCache = new Map();
export const fiberReading = id => hollowReadings.get(id) || null;
// The caveat carried by light whose spectrum the hollow-core solver could not
// compute. It rides on every ray downstream -- through compressors, filters
// and further fibers alike -- and every readout of that light shows it.
export const LINEAR_ONLY = 'Linear-only approximation; nonlinear output unavailable';
export const ARGON_OUT_OF_RANGE = 'Argon dispersion unavailable outside 468–2059 nm; geometric continuation only';

// Fixed, readable chunk period for a chopped CW beam (mm). The wheel's real
// period is Hz-to-kHz scale, so c·period would be light-seconds long — this
// mirrors the same schematic-spacing convention already used by pulse
// markers: an on-screen-legible constant, not a physically scaled distance.
const CHOP_SCHEMATIC_PERIOD_MM = 14;

// Below this a ray carries no light worth drawing. The beam fill has always
// used it per segment; the pulse overlay and the branch emitters use it too so
// the three cannot disagree about whether a beam exists.
const MIN_DRAWN_INTENSITY = 1e-12;
import {
  linearStokes, cloneStokes, retarder as applyRetarder, analyzerTransmission, polarizationRelation,
  legacyPolarization, polarizationDescription,
} from './polarization.js';
import { fresnelTransmittances, throughFace } from './fresnel.js';
import { applyMueller, fresnelReflectionMueller, linearDiattenuatorMueller, mirroredStokes, linearJones, stokesVector } from './mueller.js';
import { crystalLengthMm, hasPhaseMatching, plateMismatch, signChanges, sincSquared, smoothPhase } from './phase-matching.js';
import { arcParameterAtPoint, circularArcThrough } from './polygon.js';
import {
  gddGroupDelayDifferenceFs, glassGVD, glassGroupDelayDifferenceFs, glassIndex,
  isDispersiveGlass, authoredPulseTiming, pulseDurationAfterDispersion, pulseDurationAcrossPaths, filteredPulseDuration, PATHS_DISAGREE, DISPERSION_UNAVAILABLE, PATH_PHASE_TOLERANCE_RAD,
  glassIndexUnbucketed, glassGroupIndex, isWavelengthInGlassRange, glassWavelengthRange,
} from './glass.js';
import {
  gaussianSpectrum, flatSpectrum, lineSpectrum, scaleSpectrum, spectrumSamples, spectrumStats, spectrumSupport, spectrumWeight,
  applyTransmission as applySpectralTransmission, fringeVisibility, resolveSourceSpectrum, supercontinuumTransformLimitFs,
  transformLimitedBandwidthNm, spectrumSlice as spectralSlice, spectrumPower, isFineSpectrum,
} from './spectrum.js';
import { spectralFieldResult, spectralTermsAt, SPECTRAL_UNAVAILABLE, RECOMBINED_PULSE_UNAVAILABLE } from './spectral-coherence.js';
import { cameraProfileFromHits } from './camera-profile.js';
import {
  CLIP_RADII, COMPANION_STEP, PARAXIAL_LIMIT_RAD, beamDisplayOf, companionStarts, fiberBeamParameter, measuredMatrix, segmentGap, sourceBeamParameter,
} from './beam-propagation.js';
import { beamFromQ, composeMatrices, propagateQ, qFromWaist, transformQ } from './gaussian-beam.js';
import { envelopeBand } from './beam-envelope.js';
import { lp01 } from './lp01.js';
import { isolatorCrosser, rotateStokes, rotationForCrossingDeg } from './faraday.js';
import { beamIndex, crystalStretchDispersion, enterCrystal, faceFrame, leaveCrystal, principalIndices, reflectInCrystal, waveAtWavelength, waveFromDirection } from './uniaxial.js';
import { harmonicPulse, harmonicPulseDeclined, HARMONIC_MATCHED_UNKNOWN, harmonicRatios, harmonicWavelength, MAX_CONVERSION, MAX_OPO_DEPLETION, opoPulse, supercontinuumRange, opoWaves, pumpWidthNm, mixOverlap, mixPulse, mixWavelength, mixWidthNm, coincidenceGate } from './parametric.js';
import { asphereSag, asphereSlope } from './asphere.js';
import { imageOfPoint, objectImagingSteps, principalRays } from './object-imaging.js';

// polylines from the most recent traceAll, kept for beam probes
let lastPaths = [];
// Every traced ray, including any hidden from the drawing: a power meter
// receives them, so the beam probe's power reading must count them too
// (probePowerAt).
let lastPowerPaths = [];
// The last stretch of each ray the tracer stopped following -- light below
// the retained-power floor, or past the weak-branch budget: a power meter
// placed on that stretch receives it (the detector exception in traceRays),
// so a probe placed there must count it too. Kept apart so it changes
// neither the drawing nor any other reading.
let weakProbeSegments = [];
// Weak light is drawn and traced like any other (see traceRays). What bounds
// its cost is a budget of weak branches per trace; light that budget or the
// depth limit could not follow is recorded here per originating source, as
// the fraction of that source's emitted power, and every reading of the
// trace then says it may be low.
export const WEAK_BRANCH_BUDGET = 1024;
export const FIBER_EMISSION_BUDGET = 512;
const MAX_FIBER_HOPS = 60;
export const MIXING_LEFT_OUT_NOTE = 'Mixing left out at a crystal in this sketch: no sum or difference frequency from that crystal is drawn. Its panel says why';
export const MIXING_AVERAGED_NOTE = 'A crystal may have taken different shares of the pulses of this beam, or of parts of them. What is left is averaged over them: its power is right, but a trace in time or a modulator further on does not tell them apart';
export const MIXING_SAME_CROSSING_NOTE = 'Light that returns to a crystal in this sketch mixes only with light that has crossed it as often, because mixing all of it gave no stable answer';
// How many hops an argon capillary waits for light still on its way in fibers.
const CAPILLARY_WAIT_HOPS = 8;
export const WEAK_LIGHT_NOTE = 'Light untraced: somewhere in this sketch, light ran past the tracer’s weak-branch budget, fiber propagation budget (512 emissions or 60 hops), or depth limit (60 interactions, such as round trips in a cavity); it may have reached this sensor, so the reading is incomplete (usually low, but with interference it can be off either way)';
let weakBranchBudget = WEAK_BRANCH_BUDGET;
let weakLightShortfall = new Map();
// Loops summed in closed form in the last trace (see closedLoop).
let loopClosures = [];
let lastSignalHits = [];
let detectorHits = new Map();
// Each split of a broadband ray into wavelength samples at a prism or grating
// starts a family; its samples carry the phase of their own paths (see
// docs/physics/ray-path-phase.md), and a detector they all reach reads the
// pulse's GDD from them. Numbered per trace.
let pathFamilySeq = 0;
// The surfaces whose effect on a sample's phase is its geometry, its glass
// index, a grating's added cycles or an ideal lens's path. A family that
// meets anything else keeps each ray's glass GDD instead.
const PATH_PHASE_SURFACES = new Set([
  'mirror', 'conicmirror', 'cmirror', 'refract', 'grating', 'lens', 'gdd', 'attenuate',
  'dichroic', 'filter', 'split', 'polarizer', 'wp', 'retarder', 'pbs', 'isolator', 'faraday', 'chop',
  'delay', 'phasemod', 'phaseplate', 'detector',
]);
// Arriving samples that differ in direction or position by more than this are
// not one recombined beam: the reading is then the central ray's.
const PATH_PHASE_ANGLE_RAD = 1e-5;
// Colours still diverging make the duration depend on where it is read. Where
// the GDD that angular dispersion adds over the next metre changes the
// duration by under 1 %, the reading stands with a note; otherwise it
// declines.
const PATH_PHASE_ANGULAR_DISTANCE_MM = 1000;
const PATH_PHASE_ANGULAR_TOLERANCE = 0.01;
// −k L (dθ/dω)² for the least-squares slope of angle against frequency.
function angularGddPerMetre(turns, centerNm) {
  const n = turns.length;
  const mw = turns.reduce((sum, t) => sum + t.omega, 0) / n, ma = turns.reduce((sum, t) => sum + t.angle, 0) / n;
  const sxx = turns.reduce((sum, t) => sum + (t.omega - mw) ** 2, 0);
  const slope = sxx > 0 ? turns.reduce((sum, t) => sum + (t.omega - mw) * (t.angle - ma), 0) / sxx : 0;
  const k = 2 * Math.PI / (centerNm * 1e-6);
  return -k * PATH_PHASE_ANGULAR_DISTANCE_MM * slope * slope;
}
// The path GDD counts as resolved when rounding moves it by under 1 %.
const PATH_PHASE_RESOLVED = 0.01;
// Where it does not, the duration must agree to 1 % across the uncertainty.
const PATH_PHASE_DURATION_TOLERANCE = 0.01;
const pathPhaseUncertain = fs2 => `GDD from the ray paths uncertain by ±${fs2 < 10 ? fs2.toFixed(2) : Math.round(fs2).toLocaleString()} fs² from rounding (a very narrow band, or a scene far from the origin), enough to change the duration — duration unavailable`;
const PATH_PHASE_OFFSET_MM = 0.01;
const PATH_PHASE_PROBE_NOTE = 'After a prism or grating the colours travel apart; a detector reads the duration from all of them';
const PATH_PHASE_ANGULAR = 'Colours leave at different angles — angular dispersion remains, so there is no single duration here; the GDD shown is the central ray\u2019s';

// How the traced colours of a split arrive: the angle and the width they
// span across the band they cover, measured across the central colour's
// direction, and whether they count as parallel and as overlapping by the
// same limits the duration uses. A source's splits reaching one detector --
// the rays across a beam's width, or two arms -- read as one: the widest of
// each, parallel only if every one is, and the rates per nm each split's own
// (a width is never divided by a band it was not measured across). Separate
// sources keep a reading each.
function mergeColourSpreads(spreads) {
  const list = [...new Set(spreads.filter(Boolean))];
  if (!list.length) return null;
  const widest = key => Math.max(...list.map(c => c[key]));
  return {
    loNm: Math.min(...list.map(c => c.loNm)), hiNm: widest('hiNm'),
    angleRad: widest('angleRad'), lateralMm: widest('lateralMm'),
    radPerNm: widest('radPerNm'), mmPerNm: widest('mmPerNm'),
    parallel: list.every(c => c.parallel), overlapping: list.every(c => c.overlapping),
  };
}
// Diverging colours known from where they land, where no path phase was
// fitted: no duration, and no claim about which ray the GDD is.
const COLOURS_DIVERGE = 'Colours leave at different angles — angular dispersion remains, so there is no single duration here';
// Rays whose centres cross a camera plane just outside its finite face still
// define the boundary of the adjacent ray tube. Keep those near misses
// separate from measured hits so camera deposition can clip the continuous
// tube exactly without counting an off-sensor ray as detected power.
let detectorMisses = new Map();
// A coherent source cannot be reconstructed from only the branches that
// happened to survive a trace budget: a weak omitted field can still make a
// large cross term with a strong one.  Record any such truncation and
// invalidate that source's camera fields after the complete trace, while
// retaining every hit for conservative power deposition.
let incompleteCoherenceIds = new Map();
// A coherent trace is discovered once as independent rays, then replayed
// with the compatible fields at each ideal beam-splitter crossing collapsed
// into one outgoing field per physical port. The replay makes the corrected
// power available to every downstream consumer: beam drawing, probes, and
// detectors all see the same result.
const MAX_COHERENT_GROUP_PASSES = 4;
// Average transmission of a train's gates, by every setting they have: kept from
// trace to trace, so that moving a probe does not work them all out again.
const gateTransmissionCache = new Map(), GATE_CACHE_SIZE = 20000;
// Non-null only during the mixing probe pass in traceScene(): surface id ->
// Set of wavelengths observed arriving at that specimen.
let specimenProbe = null;
let specimenEmissionSamples = new WeakMap();
// probe beam record -> its key without gates, and the specimen whose
// crossings it counts (see beamRecordFor).
const probeBaseKeys = new WeakMap();
const probeElements = new WeakMap();
// element id -> wavelengths observed arriving at its specimen surface on the
// last trace. Read by the inspector to derive emission defaults and warn
// about channels the bench cannot drive; empty when nothing illuminates it.
let specimenIncident = new Map();

export function specimenIncidentWls(elementId) {
  return (specimenIncident.get(elementId) || []).map(b => b.wl);
}

// The full incident record — wavelength, path length and pulse train — used
// by the inspector to report how far apart two beams arrive.
export function specimenIncidentBeams(elementId) {
  return specimenIncident.get(elementId) || [];
}

// objective element id -> how wide the beam arriving at its back pupil was.
// Overfilling the back pupil is deliberate practice — it is how you actually
// reach the full rated NA — so the interesting number is what it costs.
let objectivePupilHits = new Map();

function recordObjectivePupil(elementId, radius, pupilRadius) {
  if (companionMode) return;
  if (!elementId || !Number.isFinite(radius) || !Number.isFinite(pupilRadius)) return;
  const seen = objectivePupilHits.get(elementId);
  if (!seen) objectivePupilHits.set(elementId, { pupilRadius, beamRadius: radius });
  else seen.beamRadius = Math.max(seen.beamRadius, radius);
}

// phase-object element id -> the span of its aperture the light actually
// crossed, as a fraction 0..1. A phase object only writes the part of its
// profile the beam covers, so this is what decides how many fringes reach the
// camera -- and a wide plate in a narrow beam writes almost none of them.
let phasePlateSpans = new Map();

function recordPhasePlateSpan(elementId, u) {
  if (companionMode) return;
  if (!elementId || !Number.isFinite(u)) return;
  const seen = phasePlateSpans.get(elementId);
  if (!seen) phasePlateSpans.set(elementId, { lo: u, hi: u });
  else { seen.lo = Math.min(seen.lo, u); seen.hi = Math.max(seen.hi, u); }
}

export function phasePlateIllumination(elementId) {
  const seen = phasePlateSpans.get(elementId);
  if (!seen) return null;
  return { span: Math.max(0, Math.min(1, seen.hi - seen.lo)) };
}

// pulse-compressor element id -> the GDD the beam arrives carrying, and what
// leaves. A compressor whose setting is small next to what a scene already
// accumulated looks inert; showing both numbers is what makes it obvious that
// -2000 fs² against 38680 fs² is doing exactly 5% of the job.
let compressorGdd = new Map();

function recordCompressor(elementId, incoming, outgoing, faint = false) {
  if (companionMode || !elementId || !Number.isFinite(incoming)) return;
  const seen = compressorGdd.get(elementId);
  // several rays cross it; the widest-magnitude arrival is the representative.
  // A faint arrival (under 2 % of its source) stands in only when nothing
  // stronger arrives: a spectral tail carrying a fraction of a percent must
  // not become the beam's figure.
  const outranks = !seen || (seen.faint && !faint)
    || (seen.faint === faint && Math.abs(incoming) > Math.abs(seen.incoming));
  if (outranks) compressorGdd.set(elementId, { incoming, outgoing, faint });
}

export function compressorGddReading(elementId) {
  const seen = compressorGdd.get(elementId);
  return seen ? { incoming: seen.incoming, outgoing: seen.outgoing } : null;
}

// metalens element id -> distinct wavelength/focal-length pairs observed on
// the most recent trace. The inspector uses the trace, not the source config,
// so filters and wavelength conversion upstream are reflected immediately.
let metalensHits = new Map();

function recordMetalensHit(elementId, wavelengthNm, focalLengthMm) {
  if (companionMode || !elementId || !Number.isFinite(wavelengthNm) || !Number.isFinite(focalLengthMm)) return;
  let hits = metalensHits.get(elementId);
  if (!hits) { hits = new Map(); metalensHits.set(elementId, hits); }
  hits.set(wavelengthNm.toFixed(6), { wavelengthNm, focalLengthMm });
}

// crystal element id -> the OPO state its last pump ray produced.
let opoStates = new Map();
// The mixing crystals that pair only light that has crossed them equally often,
// and those whose mixing is left out: with everything paired, their beams have
// no stable answer, or are too many (see the last planning stage in traceScene).
let mixSameCrossing = new Set();
let mixLeftOut = new Map();
// A planning pass in which specimens and mixing crystals emit as they will in
// the drawn trace, so that a crystal knows the light another one sends it.
let planningEmission = false;

function recordOpo(elementId, state) {
  if (companionMode) return;
  if (elementId) opoStates.set(elementId, state);
}

export function opoReading(elementId) {
  return opoStates.get(elementId) || null;
}

// The caveat an OPA's signal beam carries while the seed it contains is more
// than 1/1000 of it (see where the OPA launches it).
const OPA_OUTPUT_TOGETHER = 'OPA output below 30 dB of gain: the seed is a sizeable part of it, and its pulse duration is the gain\'s estimate';

// OPA element id -> its plan for this trace: what reached each port, what
// each seed gained, and what is left of the pump (sketch/js/opa.js).
let opaStates = new Map();

export function opaReading(elementId) {
  return opaStates.get(elementId) || null;
}

// Source element id -> its average-power setting (W): the one watt basis the
// OPA needs to move power from the pump to the seed, as detectors use.
let sourceWattsById = new Map();

// Whose power a light's power is. A ray's `power` is a fraction of what its
// source emits, and its watts follow from that source's setting. A sum or
// difference frequency takes power from two beams: when those began at
// different sources, `paidBy` says which part of its power came from each,
// [[source id, share], ...] with shares that add up to 1. Light without it is all
// its own source's (`originId`). What is made from mixed light keeps it.
const payersOf = light => light.paidBy || [[light.originId || null, 1]];
// The record of light made from, or merged out of, `parts`: [light, amount of
// power it gives]. Null where one source gave everything.
function paidByParts(originId, parts) {
  const given = new Map();
  let total = 0;
  for (const [light, amount] of parts) {
    if (!(amount > 0)) continue;
    total += amount;
    for (const [id, share] of payersOf(light)) given.set(id, (given.get(id) || 0) + amount * share);
  }
  if (!given.size || (given.size === 1 && given.has(originId || null))) return null;
  return [...given].map(([id, amount]) => [id, amount / total]).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1));
}
// Watts per unit of a light's `power`; NaN where a source that gave some of it
// has no power setting. Sources set alike give that setting exactly, not a sum
// of shares rounded near it.
function wattsPerPower(light) {
  const parts = payersOf(light).map(([id, share]) => [sourceWattsById.get(id) ?? NaN, share]);
  if (parts.every(([watts]) => watts === parts[0][0])) return parts[0][0];
  return parts.reduce((sum, [watts, share]) => sum + share * watts, 0);
}
// Adds up fractions of emitted power per source: [{ sourceId, fraction }].
function fractionsBySource(parts) {
  const bySource = new Map();
  for (const [light, power] of parts) {
    for (const [id, share] of payersOf(light)) bySource.set(id, (bySource.get(id) || 0) + share * power);
  }
  return [...bySource].map(([sourceId, fraction]) => ({ sourceId, fraction }));
}

// crystal element id -> the band its last pump ray drew as a supercontinuum.
let supercontinuumStates = new Map();

export function supercontinuumReading(elementId) {
  return supercontinuumStates.get(elementId) || null;
}

// The crystal conversion modes that mix two beams rather than acting on one.
// The crystal mode with a chi(2) response: it doubles every beam and mixes
// any pair, so it needs to know what else is at the crystal.
export const MIX_CONVERTS = new Set(['shg']);

// crystal element id -> every pair that met at it during this trace, keyed by
// the two beams' identities so the same pair is not counted once per sampling
// ray. The readout describes the crystal as a whole: one pair that cannot mix
// must not speak for a crystal where another pair is mixing.
let mixStates = new Map();

const mixWeights = new WeakMap();   // a pair as recorded -> the power of its beams, multiplied
function recordMix(elementId, pair) {
  if (companionMode) return;
  if (!elementId || planningEmission) return;
  let pairs = mixStates.get(elementId);
  if (!pairs) mixStates.set(elementId, pairs = new Map());
  // Both beams of a pair report it, so the key cannot depend on which of them
  // is speaking.
  const key = pair.state === 'oneBeam' ? 'oneBeam'
    : [pair.driverKey || pair.driverWl, pair.partnerKey || pair.partnerWl].sort().join('+');
  // A crystal that mixes anything has more to say than one that does not.
  if (key === 'oneBeam' && pairs.size) return;
  if (key !== 'oneBeam') pairs.delete('oneBeam');
  pairs.set(key, pair);
}

// specimen element id -> what its two-beam channels make with each pair of beams this
// pass, or what keeps them from making any (recordPair), for its readouts.
let specimenPairs = new Map();
// The beams of that pair that are not among those of the sources: light made in the sketch.
export function specimenRamanDrivers(elementId) {
  return (ramanPairOf(elementId)?.beams || []).filter(beam => !(specimenIncident.get(elementId) || []).includes(beam));
}

// specimen element id -> why stimulated Raman transfer was not drawn, when the
// configuration is outside what the model covers.
let specimenSrsNotes = new Map();

function recordSrsNote(elementId, note) {
  if (companionMode) return;
  if (elementId) specimenSrsNotes.set(elementId, note);
}

export function specimenSrsNote(elementId) {
  return specimenSrsNotes.get(elementId) || null;
}

// volume specimen element id -> each arriving beam's focus: where it lies and
// whether it is inside the specimen (see sectioning.js).
let specimenFocusReadings = new Map();
// The light that crossed each Faraday rotator and physical isolator in the
// last trace (step P2): its wavelength, band, direction and power, one entry
// per distinct light, for the readouts that give the rotation and the
// isolation at each wavelength present.
let faradayCrossings = new Map();
// Step P3: the light that crossed each beam displacer, for its readout, and
// the states in which the two beams of each split reach every element
// (crystalArrivals: interaction key -> split -> { o: [stokes], e: [stokes] }),
// from which the readings past them are warned (crystalBranchNotes).
let displacerCrossings = new Map();
// Step P6: what phase matching made of the light a crystal doubles, for its
// readout, and the harmonics' spectra it shaped, kept for the trace.
let matchingCrossings = new Map();
let matchedSpectra = new Map();
let crystalArrivals = new Map();
// Step P2: an isolator's transmission at each wavelength, kept for one trace
// and shared by the rays that cross the same isolator the same way in the
// same state (a sized beam's parallel rays): keyed by the element, the
// direction, the polarizers' axes in the light's basis and the arriving
// state, then by wavelength. The spectrum each ray carries is weighed by it
// afterwards, ray by ray.
let isolatorCurves = new Map();
// And the spectrum each arriving spectrum leaves with, for the same rays,
// keyed by the crossing and the arriving profile's content (spectrumKey), so
// a profile changed in place is not taken for the one it was.
let isolatorSpectra = new Map();
// A profile's content as a key: its numbers, and for a sampled one a hash of
// every sample (two running sums in different orders).
function spectrumKey(spec) {
  if (!spec) return 'none';
  if (!Array.isArray(spec.w)) return `${spec.kind}|${spec.center}|${spec.fwhm}|${spec.lo}|${spec.hi}|${spec.lines ? JSON.stringify(spec.lines) : ''}`;
  let a = 0, b = 0;
  for (let i = 0; i < spec.w.length; i++) { a += spec.w[i] * (i + 1); b = b * 0.999 + spec.w[i]; }
  return `${spec.kind}|${spec.lo}|${spec.hi}|${spec.window || ''}|${spec.fine ? 1 : 0}|${spec.w.length}|${a}|${b}`;
}

export function specimenFocusReading(elementId) {
  return specimenFocusReadings.get(elementId) || null;
}

// A pair that is mixing has more to say than one that cannot, one that was timed more
// than one whose check is switched off, and that more than two beams that miss each
// other. Among equals, the pair that makes more is read.
const TIMING_RANK = { mixing: 3, ignored: 1, apart: 0, opposite: 0 };
// What each pair of beams makes in each two-beam channel. Where glass split a pulse, its
// colours can lie apart: every one tells what it makes, and together they are the pair's.
const labels = new WeakMap();
let labelled = 0;
const labelOf = thing => { if (!labels.has(thing)) labels.set(thing, ++labelled); return labels.get(thing); };
function recordPair(elementId, channel, heads, own, partner, reading, made) {
  if (companionMode || !elementId) return;
  if (!specimenPairs.has(elementId)) specimenPairs.set(elementId, new Map());
  const pairs = specimenPairs.get(elementId), key = [channel, ...heads].map(labelOf).join(), part = [own, partner].map(labelOf).join();
  if (!pairs.has(key)) pairs.set(key, { kind: channel.kind, channel, heads, parts: new Map() });
  const { parts } = pairs.get(key), held = parts.get(part);
  if (!held || made > held.made) parts.set(part, { own, partner, reading, made });
}
// The pairs of a specimen, each spoken for by the colours that stand for its pulses, or by
// those that make most where these make less than half as much.
function pairsAt(elementId) {
  const pairs = [...(specimenPairs.get(elementId)?.values() || [])], sum = parts => [...parts.values()].reduce((all, one) => all + one.made, 0);
  return pairs.map(({ kind, channel, heads, parts }) => {
    const all = [...parts.values()], able = all.filter(({ own, partner }) => mixes(own, partner)), first = all.find(({ own, partner }) => own === heads[0] && partner === heads[1]);
    const rank = ({ reading }) => TIMING_RANK[reading.state] ?? 2, most = (able.length ? able : all).reduce((best, one) => (one.made > best.made || (one.made === best.made && rank(one) > rank(best)) ? one : best), first || able[0] || all[0]);
    const { own, partner, reading } = first && first.made >= most.made / 2 && (most.made > 0 || rank(first) >= rank(most)) ? first : most;
    // A pulse that is spread out can be the pump with some of its colours and the Stokes beam
    // with others: what the two make is all of it.
    const turned = kind === 'srs' ? null : pairs.find(pair => pair.channel === channel && pair.heads[0] === heads[1] && pair.heads[1] === heads[0]);
    return { kind, channel, reading, beams: own.wl <= partner.wl ? [own, partner] : [partner, own], weight: { made: sum(parts) + (turned ? sum(turned.parts) : 0), own: sum(parts), beams: heads } };
  });
}
const ramanPairOf = elementId => pairsAt(elementId).filter(({ kind, weight }) => (kind === 'cars' || kind === 'srs') && weight.beams[0].key)
  .reduce((best, pair) => (!best || readBefore(pair.reading, pair.weight, best.reading, best.weight) ? pair : best), null);
// The two colours by which a specimen with these beams works in such a channel, or that say
// what keeps it from working, with what it found of them: null where no channel of its kind
// has tried. For the inspector, which must not work it out again: who is the pump follows from
// the whole pulses, and the overlap in space and in time from who is the pump.
export function pairWorkedWith(channel, beams) {
  const at = [...specimenIncident].find(([, incident]) => incident.some(beam => beams.includes(beam)))?.[0];
  const pair = pairsAt(at).filter(({ channel: its }) => its.kind === channel.kind && (its.requireOverlap === false) === (channel.requireOverlap === false))
    .reduce((best, one) => (!best || readBefore(one.reading, one.weight, best.reading, best.weight) ? one : best), null);
  return pair && beamPlaces.has(pair.beams[0]) && beamPlaces.has(pair.beams[1]) ? { beams: pair.beams, reading: pair.reading } : null;
}
// This panel is about timing: a channel that checks it is read before one that does not.
const untimed = ({ channel, reading: { state } }) => state === 'ignored' || state === 'apart' || state === 'opposite' || (state === 'blocked' && channel.requireOverlap === false);
const timingPairOf = elementId => pairsAt(elementId)
  .reduce((best, pair) => (!best || (untimed(best) !== untimed(pair) ? untimed(best) : readBefore(pair.reading, pair.weight, best.reading, best.weight)) ? pair : best), null);
// Each panel speaks for all channels. A pair that makes light is read before one that makes
// none, and of two that do the one that makes more, however their timing is judged. Of two
// that make none, the one with more to say (TIMING_RANK).
function readBefore(reading, weight, held, heldWeight) {
  const works = weight.made > 0, heldWorks = heldWeight.made > 0, rank = of => TIMING_RANK[of.state] ?? 2;
  if (works !== heldWorks) return works;
  return !works && rank(reading) !== rank(held) ? rank(reading) > rank(held) : leads(weight, heldWeight);
}
// Whether a pair is read before another: by what it makes, and where that is the same by
// its beams (byFacts), so that the order of the sources never counts.
function leads({ made, own = made, beams }, { made: otherMade, own: otherOwn = otherMade, beams: otherBeams }) {
  if (Math.abs(made - otherMade) > 1e-9 * Math.max(made, otherMade)) return made > otherMade;
  if (Math.abs(own - otherOwn) > 1e-9 * Math.max(own, otherOwn)) return own > otherOwn;
  return (byFacts(beams[0], otherBeams[0]) || byFacts(beams[1], otherBeams[1])) <= 0;
}

// A pulse whose chirp stretches it by under about half a percent, or a pair
// whose chirps differ by as little, counts as transform-limited or as equally
// chirped: Eq. (5) then holds to that half percent.
const CHIRP_TOLERANCE = 0.1;

// What a specimen's coherent Raman excitation addresses, read from the beams
// that reach it: the pump (the shortest colour on the spot) and the Stokes
// (the longest), each with its wavelength, bandwidth and duration after the
// dispersion of its path; the Raman shift they drive, which a delay between
// chirped pulses moves (spectral focusing); and the spectral resolution of
// that excitation, with the condition the formula needs (see
// coherent-raman.js). Where a colour arrives on more than one path, its
// strongest arrival is read.
// Before a channel has worked with any: the pump is the strongest beam within that
// separation of the shortest colour, the Stokes the strongest of the rest within it of
// the longest: no beam is both. Two such beams too close to mix leave the extremes,
// which always can. With more than two colours, the first pair that light can be made with.
// Why two pulses make nothing together, null where they can.
function timingRefusal(kind, a, b) {
  const overlap = meetInTime(a, b, twoBeamOrders(kind, a.wl, b.wl), { headOn: kind === 'srs' });
  const state = overlap.unsupported ? 'unsupported' : overlap.comparable && overlap.factor < MIN_OVERLAP ? 'unsynchronized' : null;
  return state && { state, skewNs: overlap.skewNs, repRateMHz: a.pulse?.repRateMHz ?? null, partnerRepRateMHz: b.pulse?.repRateMHz ?? null };
}
function likelyRamanPair(sorted, colours, kind, timed, incident) {
  // As strong as its whole pulse, where glass split that into colours.
  const strength = beam => { const { head, power } = factsOf(beam, incident); return beam.intensity * (head.power > 0 && power > 0 ? power / head.power : 1); };
  const shortest = sorted[0].wl, longest = sorted.at(-1).wl, strongest = list => list.reduce((best, b) => (strength(b) > strength(best) * (1 + 1e-9) ? b : best));
  const pumps = sorted.filter(b => b.wl - shortest < MIXING_MIN_SEPARATION_NM), rest = sorted.filter(b => longest - b.wl < MIXING_MIN_SEPARATION_NM && !pumps.includes(b));
  const pump = strongest(pumps);
  if (colours > 2) {
    for (const beam of [pump, ...sorted]) {
      const partner = partnerThatMakes(kind, beam, sorted, timed);
      if (partner && partner.wl > beam.wl) return [beam, partner];
    }
  }
  const stokes = rest.length ? strongest(rest) : sorted.at(-1);
  return stokes.wl - pump.wl < MIXING_MIN_SEPARATION_NM ? [sorted[0], sorted.at(-1)] : [pump, stokes];
}

export function specimenRamanReading(elementId, channel = null) {
  // The pair that the channels themselves work with, or what keeps it from making light.
  const pair = ramanPairOf(elementId);
  const incident = specimenIncident.get(elementId) || [], beams = wholeBeams(incident).filter(b => b.wl > 0 && b.intensity > 0);
  for (const beam of pair?.beams || []) {
    if (beams.includes(beam)) continue;
    // Another colour of a pulse stands for it here, where that one does the work.
    const at = beams.indexOf(headOf(beam, incident));
    if (at < 0) beams.push(beam); else beams[at] = beam;
  }
  if (!beams.length) return null;
  const everything = beams.slice().sort((a, b) => a.wl - b.wl);
  if (!pair && everything.at(-1).wl - everything[0].wl < MIXING_MIN_SEPARATION_NM) return { state: 'oneColour', wl: everything[0].wl };
  // The beams on one spot, by the rules of the channel (channelOverlap): those that meet
  // the shortest colour that meets another.
  const kind = pair?.kind || (channel?.kind === 'srs' ? 'srs' : 'cars'), timed = channel?.requireOverlap !== false;
  const between = (a, b) => spaceBetween(a, b, { ...twoBeamOrders(kind, a.wl, b.wl), headOn: kind === 'srs' });
  const meets = (a, b) => a === b || !between(a, b).state, coloured = (a, b) => Math.abs(a.wl - b.wl) >= MIXING_MIN_SEPARATION_NM;
  const first = pair?.beams[0] || everything.find(a => everything.some(b => coloured(a, b) && meets(a, b)));
  const sorted = first ? everything.filter(b => meets(first, b) || pair?.beams.includes(b)) : everything;
  // Colours are counted in groups narrower than the separation two beams need
  // to mix, each starting at the shortest wavelength not yet counted.
  let colours = 0;
  for (let i = 0, start = -Infinity; i < sorted.length; i++) {
    if (sorted[i].wl - start >= MIXING_MIN_SEPARATION_NM) { colours++; start = sorted[i].wl; }
  }
  const [pumpBeam, stokesBeam] = pair?.beams || likelyRamanPair(sorted, colours, kind, timed, specimenIncident.get(elementId));
  const describe = beam => {
    const pulsed = beam.pulse?.repRateMHz > 0;
    // The pulse that the channels time, so that the panel never disagrees with the signal.
    const record = pulsed ? arrivalRecord(beam) : null, arrival = pulsed ? pulseHere(beam) : null;
    return {
      wl: beam.wl, bwNm: beam.bw > 0 ? beam.bw : 0, pulsed,
      durationFs: arrival?.widthFs ?? null,
      // Whether the pulse is the Gaussian Eq. (5) is written for. A spectrum a
      // filter or an amplifier's gain reshaped has the duration its surviving
      // band gives with the source's chirp and the path's dispersion
      // (filteredPulseDuration); a sech² pulse and a numerically computed
      // envelope have their own durations. None is a Gaussian, so a reading
      // from them is an estimate.
      shape: record?.pulse?.spectrumReshaped ? 'reshaped'
        : record?.pulse?.field ? 'computed'
          : record?.pulse?.pulseShape === 'sech2' ? 'sech2' : 'gaussian',
      phase: arrival?.phase || null, issue: arrival?.issue || null,
    };
  };
  const pump = describe(pumpBeam), stokes = describe(stokesBeam);
  const carrierShiftCm = ramanShiftCm(pump.wl, stokes.wl);
  const reading = { pump, stokes, colours, carrierShiftCm, shiftCm: carrierShiftCm, delayFs: null, delayShift: null };
  const space = between(pumpBeam, stokesBeam);
  if (space.state) return { ...reading, state: space.state, apartMm: space.apartMm };
  // Pulses that never meet excite nothing either, unless their timing is not asked for.
  const rejected = (pair ? !['ignored', 'mixing'].includes(pair.reading.state) : timed) ? timingRefusal(kind, pumpBeam, stokesBeam) : null;
  if (rejected || pair?.reading.state === 'blocked') return { ...reading, ...(rejected || { state: 'blocked' }) };
  if (!pump.pulsed || !stokes.pulsed) return { ...reading, state: 'continuous' };
  // The Stokes pulse's arrival after the pump's, at the nearest coincidence:
  // the timing the signal itself is gated on.
  const timing = meetInTime(stokesBeam, pumpBeam, twoBeamOrders(kind, stokesBeam.wl, pumpBeam.wl), { headOn: kind === 'srs' });
  if (timing.comparable && Number.isFinite(timing.offsetNs)) {
    reading.delayFs = timing.offsetNs * 1e6;
    const moved = pump.phase && stokes.phase ? spectralFocusingShiftCm(pump.phase, stokes.phase, reading.delayFs) : null;
    if (Number.isFinite(moved)) {
      reading.shiftCm = carrierShiftCm + moved;
      reading.delayShift = 'computed';
    } else if (Math.abs(reading.delayFs) >= 1) {
      reading.delayShift = 'unknownPhase';
    }
  }
  if (!pump.durationFs || !stokes.durationFs) {
    return { ...reading, state: 'durationUnknown', issue: pump.issue || stokes.issue };
  }
  const resolutionCm = crsResolutionCm(pump.durationFs / 1000, stokes.durationFs / 1000);
  const mismatch = chirpMismatch(pump.phase, stokes.phase);
  const stretch = ({ tau0Fs, gddFs2 }) => Math.abs(4 * Math.LN2 * gddFs2 / (tau0Fs * tau0Fs));
  const phase = mismatch === null ? 'unknown'
    : mismatch > CHIRP_TOLERANCE ? 'chirpMismatch'
      : stretch(pump.phase) <= CHIRP_TOLERANCE && stretch(stokes.phase) <= CHIRP_TOLERANCE ? 'transformLimited'
        // Equal chirps, or one beam chirped so long beside a short one that
        // the difference cannot show: only the first is spectral focusing.
        : stretch(pump.phase) > CHIRP_TOLERANCE && stretch(stokes.phase) > CHIRP_TOLERANCE ? 'equalChirp'
          : 'chirpNegligible';
  return { ...reading, state: 'resolved', resolutionCm, phase, estimate: pump.shape !== 'gaussian' || stokes.shape !== 'gaussian' };
}

// Each Object's images as the last trace constructed them, for its readout.
let objectImageStates = new Map();

// Step G1 (docs/physics/beam-propagation.md): while companion rays are moved
// through an interaction, interact() must not record anything about the
// scene; the propagated beams of the last trace, by central path; and what
// each detector reads of them.
let companionMode = false;
// The companions' starting offset and tilt (COMPANION_STEP unless a trace
// asks for others: the test suite shrinks them to show convergence).
let companionStep = COMPANION_STEP;
let lastBeamTracks = [];
let beamReadings = new Map();
// Kept beside the rays rather than on them, so a traced path stays plain
// data: the steps a ray carrying a beam parameter has met (absent once it
// declines), the detectors it hit, and the propagated track of a path.
let beamStepLists = new WeakMap();
let beamDetectorHitsOf = new WeakMap();
let beamTrackOf = new WeakMap();
// What a ray carrying a beam parameter met at each vertex of its path (the
// owner of the surface hit there), so a probe on a segment can leave out the
// element that ends it, as advanceBeam does.
let beamVertexOwnersOf = new WeakMap();
// The surface a ray carrying a beam parameter met at each vertex of its
// path (a branch's first vertex is the surface it left), so the beam's
// envelope can end on it.
let beamVertexSurfacesOf = new WeakMap();
// The segments of each path on which the beam's envelope was drawn, for a
// zoom that would otherwise draw the same waist again.
let envelopeSegmentsOf = new WeakMap();
// The path each branch was started from: an interaction that splits or
// passes the light on as a tagged branch (a polarizer, a beamsplitter)
// starts a new path where its parent ends.
let branchParentOf = new WeakMap();
// Each propagated path's straight stretches, with where the beam stops being
// Gaussian along them (classifyBeamStretches).
let stretchesOf = new WeakMap();
// Which emission (a source's, or a fiber's relaunch) traced each path: a
// route's history string starts afresh in every emission, so the envelope
// matches the rays' fill to its route within one emission only.
let emissionOfPath = new WeakMap();
let emissionCount = 0;
// The surfaces of the last trace, for clip checks up to a probed point.
let lastBeamSurfaces = [];
// The beam parameter starts with no steps on a ray that carries a seed.
const beamStepsOf = ray => beamStepLists.get(ray) ?? (ray?.beamSeed && !ray.beamIssue ? [] : null);
// Whether a ray is still collecting steps: not once its beam has stopped.
const collectingBeamSteps = ray => (ray?.beamIssue ? null : beamStepsOf(ray));
export function objectImageReading(elementId) {
  return objectImageStates.get(elementId) || null;
}

// The principal planes of a real optic an Object's principal rays
// bend at: a neutral grey, so they read as construction, not light.
const PRINCIPAL_PLANE_COLOR = '#94a3b8';

// A thin lens surface's focal length for an Object's image construction.
function objectThinFocal(s, wavelength) {
  return s.kind === 'metalens' ? metalensFocalLength(s.data, wavelength) : s.data.f;
}

export function specimenTimingReading(elementId) {
  return timingPairOf(elementId)?.reading || null;
}

export function mixReading(elementId) {
  const pairs = mixStates.get(elementId);
  if (!pairs || !pairs.size) return null;
  const all = [...pairs.values()];
  if (all.length === 1 && all[0].state === 'oneBeam') return all[0];
  // The pair the readout talks about: whichever is actually mixing most, and
  // otherwise whichever is closest to doing so. One whose beams do not meet, or
  // that closed gates keep dark, comes last and is not counted beside the others.
  const missed = pair => ({ blocked: 2, apart: 1, opposite: 1 })[pair.state] || 0;
  // Of colours that overlap alike, as those of one split pulse do, the strongest speak.
  const overlap = (a, b) => (Math.abs((b.overlap || 0) - (a.overlap || 0)) > 1e-9 ? (b.overlap || 0) - (a.overlap || 0) : (mixWeights.get(b) || 0) - (mixWeights.get(a) || 0));
  const best = all.slice().sort((a, b) =>
    (b.state === 'mixing') - (a.state === 'mixing') || missed(a) - missed(b) || overlap(a, b))[0];
  const others = all.filter(pair => pair !== best && missed(pair) <= missed(best)).length;
  return others ? { ...best, alsoPairs: others } : best;
}

// What mixPulse needs to time a pair's output train from mixOverlap: at the
// coincidences, which between trains at different rates come at the
// slower one's rate.
function trainTiming(overlap, oplMm) {
  return {
    centerNs: overlap.centerNs, oplMm, repRateMHz: overlap.repRateMHz,
    partnerPulseOffset: overlap.partnerPulseOffset, periodNs: overlap.periodNs,
    ...(overlap.ratio >= 2 ? {
      selfPulseOffset: overlap.selfPulseOffset, periodNsA: overlap.periodNsA, periodNsB: overlap.periodNsB,
    } : {}),
  };
}

// Sum- and difference-frequency generation in a chi(2) crystal (the model is
// in parametric.js). The beam this ray carries is mixed with every other
// colour at the crystal, and each pair produces light only while both pulses
// are there: that extra line appearing is what finding time zero looks like on
// a bench, against the second harmonics that never move.
//
// Power is an allocation, not a two-field calculation. Doubling reserves its
// authored fraction of each beam; the mixing then draws its own authored
// fraction of what doubling leaves -- of BOTH beams of a pair, which is what
// puts a mixed line in the same range as the two harmonics beside it. Every
// pair a beam takes part in shares that one budget, so the outputs and the
// residual always add up to the beams that made them.
//
// A sum or difference frequency a crystal made, or light made from one, is not
// fed back into its own mixing: it neither drives a pair nor is a partner.
const madeBy = (crystalId, light) => Boolean(crystalId && Array.isArray(light.parametricPath) && light.parametricPath.includes(crystalId));

// How often light has been through an element before: each time adds the
// element to its route, also where a fiber brought it back.
const crossingsOf = (light, elementId) => (elementId ? fullRoute(light).split(`>${elementId}:`).length - 1 : 0);
// Light that returns to a crystal is paired with whatever else is there. Where
// planning finds no stable answer that way, a crystal in mixSameCrossing pairs
// a beam only with light that has crossed it as often: two crossings of
// continuous light then no longer set how much of each other there is.
const crossedAlike = (crystalId, a, b) => !mixSameCrossing.has(crystalId) || (a.crossing || 0) === (b.crossing || 0);

// The wavelength samples among some beams, pulse by pulse: those of one light and
// one band, copy by copy. Beams of one route are parts of one copy. For two routes, the
// stretch of the spectrum each holds (heldBand) and the rays of the source decide:
//  - one ray that brings the same stretch by both was copied, by a beamsplitter or into
//    two orders of a grating: two copies;
//  - parts that share most of their rays, in other colours, are one pulse that a grating
//    has spread, also where a plate then cuts through a colour of it;
//  - other rays with the same stretch are a beam that was divided, over two fibers or by
//    glass in half of it: two copies;
//  - with stretches of their own they are one pulse, as what a filter cut of some samples
//    beside what it passed whole.
// Where a part could belong to several copies, it goes with the one whose route is most
// like its own.
function pulsesOf(beams) {
  const group = (list, nameOf) => {
    const groups = new Map();
    for (const beam of list) {
      const name = nameOf(beam);
      if (groups.has(name)) groups.get(name).push(beam); else groups.set(name, [beam]);
    }
    return [...groups.values()];
  };
  return group(beams.filter(beam => beam.bandKey), beam => JSON.stringify([beam.bandKey, beam.crossing || 0, photonKey(beam)])).flatMap(list => {
    const parts = group(list, beam => beamRoutes.get(beam) || '');
    if (parts.length < 2) return parts;
    // A filter, a mirror or an AOTF numbers the pieces that leave it together (T0, T1): no
    // copies of each other, also where two channels of an AOTF share one colour.
    const routes = parts.map(([beam]) => (beamRoutes.get(beam) || '').split('>').filter(Boolean).map(step => /^(.*:(?:T|R|c|depleted))(\d+|b)$/.exec(step)?.slice(1) || [step, '']));
    const steps = routes.map(route => new Map(route)), pieces = (i, j) => [...steps[i]].some(([step, piece]) => steps[j].has(step) && steps[j].get(step) !== piece);
    const alike = (i, j) => [...steps[i].keys()].filter(step => steps[j].has(step)).length - Math.max(steps[i].size, steps[j].size);
    // What is asked of the rays holds at every stage that both came through (raysOf).
    const partRays = parts.map(part => { const all = new Map(); for (const beam of part) addRays(all, beamRays.get(beam)); return all; });
    const common = (a, b) => [...a].filter(ray => b.has(ray)).length;
    const each = (a, b, holds) => { const stages = [...a.keys()].filter(stage => b.has(stage)); return stages.length > 0 && stages.every(stage => holds(a.get(stage), b.get(stage))); };
    const known = new Map(), relation = (i, j) => {
      const key = i < j ? `${i}|${j}` : `${j}|${i}`;
      if (!known.has(key)) {
        const same = pieces(i, j) ? [] : parts[i].flatMap(one => parts[j].filter(other => bandsMeet(beamBand.get(one), beamBand.get(other))).map(other => each(beamRays.get(one), beamRays.get(other), (a, b) => common(a, b) > 0)));
        known.set(key, { copied: same.includes(true), divided: same.length > 0, spread: each(partRays[i], partRays[j], (a, b) => 2 * common(a, b) > Math.min(a.size, b.size)) });
      }
      return known.get(key);
    };
    const pairs = parts.flatMap((_, i) => parts.slice(i + 1).map((__, k) => [i, i + 1 + k, alike(i, i + 1 + k)])).sort((a, b) => b[2] - a[2]);
    const copyOf = parts.map((_, i) => [i]);
    const join = (from, apart) => {
      for (const [i, j] of pairs) {
        const [a, b] = [copyOf[i], copyOf[j]];
        if (a === b || !from(relation(i, j)) || a.some(x => b.some(y => apart(relation(x, y))))) continue;
        a.push(...b);
        for (const x of b) copyOf[x] = a;
      }
    };
    join(({ spread }) => spread, ({ copied }) => copied);
    join(() => true, ({ divided }) => divided);
    return [...new Set(copyOf)].map(copy => copy.flatMap(i => parts[i]));
  });
}
// The stretch of the spectrum that a beam stands for: a sample's slice of the band, or all
// of a beam that is not sampled. A line that lost its slice on the way, behind a metalens
// or a fiber, keeps it as `held`. Mixed light holds what its two parents held, and its
// own stretch where it has been cut or taken apart since.
const ownBand = ray => sampleCell(ray) || (ray.bw > 0 ? (ray.spec && spectrumSupport(ray.spec)) || [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2] : ray.held || null);
function heldBand(ray) {
  const own = ownBand(ray), parents = pairOf(ray)?.held;
  return parents ? [...parents, own] : own || [ray.wl, ray.wl];
}
function bandsMeet(a, b) {
  if (!a || !b) return true;
  if (typeof a[0] !== 'number') return a.every((part, i) => bandsMeet(part, b[i]));
  const [thin, wide] = a[1] - a[0] < b[1] - b[0] ? [a, b] : [b, a], width = thin[1] - thin[0];
  // Neighbouring slices touch and hold nothing in common; a line is in a slice where it is
  // not at its edge, and the same as another line.
  if (width > 1e-6) return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 1e-3 * width;
  return wide[1] - wide[0] > 1e-6 ? thin[0] - wide[0] > 1e-6 && wide[1] - thin[1] > 1e-6 : Math.abs(thin[0] - wide[0]) < 1e-6;
}

// What each beam at a crystal offers each of the others, worked out once for
// the beams known there rather than again for every ray.
// How many pairs of beams planning weighs, over all its passes, before it
// leaves the mixing out at a crystal.
const MIX_PLANNING_PAIRS = 2e6;
// A pair with a modulator's gates takes the time of about this many others.
const GATED_PAIR_WORK = 10;
function mixAllocation(s, data, crystalId, fraction) {
  const incident = data.incidentBeams || [];
  const cached = data.mixAllocation;
  const alike = mixSameCrossing.has(crystalId);
  if (cached && cached.incident === incident && cached.fraction === fraction && cached.alike === alike) return cached;
  const beams = incident.filter(beam => !madeBy(crystalId, beam));
  // Two lasers of one colour do not become two colours where glass or a metalens splits
  // their pulses into samples. Only pulses as they were emitted count as that: no filter
  // cut them, and all their samples are here, in one place.
  const emitted = beam => {
    const facts = factsOf(beam, beams), pulse = emittedPulses.get(facts.head);
    return pulse && facts.samples.length >= pulse.samples && inOnePlace(strongestFirst(facts)) ? pulse : null;
  };
  const sameColour = (a, b) => {
    const one = emitted(a), other = emitted(b);
    return Boolean(one && other) && one.laser !== other.laser && Math.abs(one.wl - other.wl) < MIXING_MIN_SEPARATION_NM;
  };
  // The wavelength samples of one pulse are one partner: a beam is asked by all
  // that it mixes with together for what it would give the pulse, by each for its
  // share of their power.
  const wholeOf = new Map();
  for (const samples of pulsesOf(beams)) for (const beam of samples) wholeOf.set(beam, samples);
  const shareOf = (a, b) => {
    const all = (wholeOf.get(b) || []).reduce((sum, beam) => sum + (mixes(beam, a) && crossedAlike(crystalId, beam, a) ? beam.power : 0), 0);
    return all > 0 ? b.power / all : 1;
  };
  // With a crystal material, what phase matching and polarization leave of a pair.
  const matching = pairMatching(s, data);
  // How much of itself one beam offers a pair. Beside a slower train, only one
  // pulse in n of the faster beam is met, and only that one can give anything
  // to the pair.
  const request = (a, b) => {
    const space = spaceBetween(a, b), overlap = meetInTime(a, b);
    if (space.state || overlap.unsupported || (overlap.comparable && overlap.factor < MIN_OVERLAP)) return { overlap, ask: 0, space };
    const met = overlap.ratio >= 2 && overlap.slower === 'b' ? 1 / overlap.ratio : 1;
    const match = matching && matching(a, b);
    return { overlap, ask: fraction * overlap.factor * space.factor * met * shareOf(a, b) * (match ? match.factor : 1), met, space, ...(match ? { match } : {}) };
  };
  // A pair makes light with the pulses that the gates of both beams let
  // through together, and its output carries both beams' gates. What a beam
  // loses is what that output takes: of the pulses its own gates let through
  // (an average power counts only those), the part the pair uses. A steady
  // beam beside a pulse that never comes loses nothing.
  //
  // One beam can hold rays that its gates treat differently, where a gate opens
  // while a wide beam crosses it. They keep one budget: each group of rays
  // meets the groups of the partner as gateMeetings says.
  const groups = new Map();
  const groupsOf = beam => {
    if (!groups.has(beam)) groups.set(beam, gateGroups(beam));
    return groups.get(beam);
  };
  // `lead` and `other` are, for each group of the two beams, the part of what it
  // passes that meets the other beam. `pulses` is what each group of the beam
  // that emits the pair's light meets: the other beam's groups as one pulse.
  const meetings = new Map();
  const meeting = (lead, other, overlap) => {
    if (!meetings.has(lead)) meetings.set(lead, new Map());
    const known = meetings.get(lead);
    if (!known.has(other)) {
      const mine = groupsOf(lead), theirs = groupsOf(other), share = gateMeetings(mine, theirs, lead.originId && lead.originId === other.originId);
      let sure = [...mine, ...theirs].every(group => group.sure);
      const together = (a, b) => {
        const found = averageThroughGates(mixPulse(a, b, { crystalId, kind: 'sfg', ...trainTiming(overlap, lead.opl) }));
        sure &&= found.passed > 0 || found.sure;
        return found.passed;
      };
      // A partner that arrives dimmed, but with every pulse, is met by every pulse:
      // the most that its gates pass counts as a filter in its way.
      const most = groups => Math.max(...groups.map(group => highestTransmission(group.pulse))) || 1;
      const leadMost = most(mine), otherMost = most(theirs);
      const part = (passed, group) => (group.passes > 0 ? passed / group.passes : 0);
      const pulses = mine.map((a, i) => averagedPulse(theirs.map((b, j) => [share[i][j], b.pulse])));
      const shares = {
        pulses, leadMost, otherMost, lead: mine.map((a, i) => part(together(a.pulse, pulses[i]) / otherMost, a)),
        other: theirs.map((b, j) => part(together(averagedPulse(mine.map((a, i) => [share[i][j], a.pulse])), b.pulse) / leadMost, b)),
      };
      known.set(other, { ...shares, sure });
    }
    return known.get(other);
  };
  // Of what each group of a beam's rays passes, the part that meets the partner.
  const gated = beam => beam.pulse?.gates?.length > 0;
  const met = (a, b, overlap) => {
    if (!gated(a) && !gated(b)) return null;
    const leads = a.wl <= b.wl, found = leads ? meeting(a, b, overlap) : meeting(b, a, meetInTime(b, a));
    return { shares: leads ? found.lead : found.other, sure: found.sure };
  };
  // Its offer to every partner, and the factor that keeps a beam in several
  // pairs from offering, or losing, more of itself than it has.
  const offers = new Map();
  const of = beam => {
    let offer = offers.get(beam);
    if (!offer) {
      const asks = new Map(beams.filter(other => mixes(other, beam) && crossedAlike(crystalId, other, beam) && !sameColour(other, beam)).map(other => {
        const asking = request(beam, other);
        const { shares = null, sure = true } = (asking.ask > 0 && met(beam, other, asking.overlap)) || {};
        const blocked = Boolean(shares) && !shares.some(share => share > 0);
        // Light that a gate cuts to a moment, and that is all there with the
        // partner, still gives no more than its fraction.
        const most = Math.max(1, ...(shares || []).map(share => share * (asking.met ?? 1)));
        // A pair the gates never let through asks for nothing, so it takes no
        // part of the budget from the others.
        return [other, { ...asking, ask: blocked ? 0 : asking.ask / most, shares, blocked, sure,
          // Only some of its pulses meet the partner, through gates or beside a slower train.
          part: Boolean(shares?.some((share, i) => share < 1 - 1e-9 || groupsOf(beam)[i].cuts)) || (asking.overlap.ratio >= 2 && asking.overlap.slower === 'b') }];
      }));
      const sum = share => [...asks.values()].reduce((total, asking) => total + asking.ask * share(asking.shares), 0);
      const asked = Math.max(sum(() => 1), ...groupsOf(beam).map((_, i) => sum(shares => (shares ? shares[i] : 1))));
      // With a crystal material a beam has only its s part to give.
      const most = matching ? matchedShare(beam) : 1;
      offer = { asks, scale: asked > most ? most / asked : 1 };
      if (beams.includes(beam)) offers.set(beam, offer);
    }
    return offer;
  };
  // Whose light a pair makes is the same for all rays of the beam that emits it.
  const known = new Map();
  const shared = (beam, partner, name, make) => {
    if (!beam) return make();
    if (!known.has(beam)) known.set(beam, new Map());
    const pairs = known.get(beam);
    if (!pairs.has(partner)) pairs.set(partner, {});
    return (pairs.get(partner)[name] ??= make());
  };
  return (data.mixAllocation = { incident, fraction, alike, beams, request, of, shared, groupsOf, meeting });
}

// A long pulse and one that arrives apart from it: the gates of each are timed from
// its centre (mixPulse), so where within the long one both are open is not followed.
const delayedLong = (a, b, { skewNs }) => Math.max(gatedWidthFs(a), gatedWidthFs(b)) > 1000 && skewNs > 0;

function mixingOutputs(s, ray, d, data, hit) {
  const crystalId = s.el?.id || null;
  const shgShare = clampConversion(data.efficiency ?? 1);
  const fraction = clampConversion(data.mixEfficiency ?? 0.3);
  if (madeBy(crystalId, ray)) return null;
  const allocation = mixAllocation(s, data, crystalId, fraction);
  const { beams } = allocation;
  const ownBeam = beamRecordFor(ray, beams);
  // Light this planning pass has only just brought here: nothing gives it
  // anything before the next one.
  if (planningEmission && !ownBeam) return null;
  // Timed as its beam, not as this one sampling ray of it. `wl` and `bandKey`
  // matter for a ray with no record: without them it would match none of the
  // partner filters, and its own requests would not be normalised.
  const self = ownBeam || { ...rayAsBeam(ray, beams), bandKey: bandKey(ray), band: bandOf(ray), crossing: crossingsOf(ray, crystalId) };
  if (!ownBeam) matchedBeams.set(self, { ...sPower(ray, 1), d });
  const matched = hasPhaseMatching(data.material);
  const leftOut = mixLeftOut.has(crystalId);
  if (leftOut) {
    recordMix(crystalId, { state: mixLeftOut.get(crystalId) });
    return null;
  }
  const { asks, scale: ownScale } = allocation.of(self);
  const alike = mixSameCrossing.has(crystalId) ? { sameCrossing: true } : null;
  if (!asks.size) {
    recordMix(crystalId, { state: 'oneBeam', ...alike });
    return null;
  }
  const remainder = 1 - shgShare;
  // What a partner gives is shared over this beam's rays by power. Each ray of
  // a sized beam has the full tracing intensity and its share of the power, so
  // summed intensities would count a beam as many times as it has rays.
  const ownPower = ownBeam?.power > 0 ? ownBeam.power : ray.power;
  const partnerIntensity = partner => (partner.power > 0 && ownPower > 0 ? ray.intensity * partner.power / ownPower : 0);

  // The rays of the beam that its gates treat as they treat this one.
  const group = Math.max(0, allocation.groupsOf(ownBeam || self).findIndex(g => g.pattern === gatePattern(ray.pulse)));

  const driverKey = ownBeam?.key ?? probeBeamKey(ray, { withGates: 'settings' });
  const pairs = [];
  let debited = 0, averaged = false;
  const rays = [];
  for (const [partner, { overlap, ask, shares, blocked, sure, part, space, match }] of asks) {
    const reading = {
      partnerWl: partner.wl, driverWl: ray.wl,
      // Two trains of one colour are two pairs, so identity is the beam, not
      // just its wavelength — and both sides of a pair must name each other the
      // same way, or one pair would be counted as two.
      driverKey, partnerKey: partner.key || `${partner.wl}`,
      wl: mixWavelength('sfg', ray.wl, partner.wl),
      dfgWl: data.mixDfg && !matched ? mixWavelength('dfg', ray.wl, partner.wl) : null,
      skewNs: overlap.skewNs, overlap: overlap.factor,
      repRateMHz: ray.pulse?.repRateMHz ?? null,
      partnerRepRateMHz: partner.pulse?.repRateMHz ?? null,
      ...(overlap.ratio >= 2 ? { ratio: overlap.ratio } : {}), ...(overlap.unknownLength ? { unknownLength: overlap.unknownLength } : {}),
      space: space.factor, apartMm: space.apartMm, angleDeg: space.angleDeg,
      ...(match ? { match } : {}),
      ...alike,
    };
    if (space.state) { pairs.push({ ...reading, state: space.state }); continue; }
    // Trains at repetition rates that are not one a whole multiple of the
    // other are outside this model rather than physically impossible, and are
    // reported as such.
    if (overlap.unsupported) { pairs.push({ ...reading, state: 'unsupported' }); continue; }
    if (overlap.comparable && overlap.factor < MIN_OVERLAP) { pairs.push({ ...reading, state: 'unsynchronized' }); continue; }
    if (blocked) { pairs.push({ ...reading, state: 'blocked', ...(sure ? {} : { sampled: true }), ...(delayedLong(ray.pulse, partner.pulse, overlap) ? { fromCentres: true } : {}) }); continue; }
    if (match && !(match.factor > 1e-9)) { pairs.push({ ...reading, state: 'unmatched' }); continue; }
    pairs.push({ ...reading, state: 'mixing' });
    if (!(ask > 0) || !(remainder > 0)) continue;
    // What this beam gives the pair, whether or not it is the one that emits.
    const own = remainder * ask * ownScale;
    const share = shares ? shares[group] : 1;
    debited += own * share;
    if (part && share > 0) averaged = true;
    // One output per pair: the shorter wavelength emits it, carrying what both
    // beams put in.
    if (ray.wl > partner.wl) continue;
    const given = allocation.of(partner);
    const fromPartner = remainder * (given.asks.get(self) || allocation.request(partner, self)).ask * given.scale
      * partnerIntensity(partner);
    // The pair's light passes the gates of this ray and, on average, those of
    // the partner's rays that it meets.
    const { pulses, leadMost = 1, otherMost = 1 } = shares ? allocation.meeting(ownBeam || self, partner, overlap) : {};
    // What both beams give where their gates pass most, as behind filters. That is
    // the new light where its gates, which are theirs, pass `opened`.
    const opened = leadMost * otherMost, total = ray.intensity * own * leadMost + fromPartner * otherMost;
    const met = pulses ? pulses[group] : partner.pulse;
    const pair = allocation.shared(ownBeam, partner, 'pair', () => mixedIdentity(ownBeam || ray, partner));
    const lines = [['sfg', reading.wl], ['dfg', reading.dfgWl]].filter(([, wl]) => wl > 0);
    if (!lines.length || !(share > 0) || !(total > 0) || !(opened > 0)) continue;
    const paid = allocation.shared(ownBeam, partner, 'paid', () => ({ by: paidByParts(ray.originId, [[ownBeam || ray, ray.intensity * own * leadMost], [partner, fromPartner * otherMost]]) }));
    for (const [kind, wl] of lines) {
      // The two inputs' widths carry into the line they make, so a spectrum
      // readout compares it with the harmonics on the same footing.
      const bw = mixWidthNm(wl, ray.wl, pumpWidthNm(ray), partner.wl, pumpWidthNm(partner));
      const gated = mixPulse(ray.pulse, met, { crystalId, pair: pair.train, arrivingFs: arrivingFs(ownBeam, partner), kind, wl, bandwidthNm: bw, ...trainTiming(overlap, madeAtMm(ray, hit, ownBeam)) });
      const pulse = withoutAttenuation(gated);
      rays.push({
        d: match?.turnRad ? rotv(d, match.turnRad) : d, wl, bw, spec: bw > 0 ? gaussianSpectrum(wl, bw) : null, tag: kind,
        // Sum and difference frequency share the pair's allocation; asking for
        // the second line does not conjure more light.
        intensity: total * (highestTransmission(gated) / opened) / lines.length,
        pulse,
        photons: allocation.shared(ownBeam, partner, kind, () => photonsFrom({ pulse, originId: ray.originId, sourceId: ray.sourceId, pair }, [ray, 1], [partner, kind === 'sfg' ? 1 : -1])),
        paidBy: paid.by,
        // Made of both beams, so it has the history of both.
        parametricPath: unionPath(ray.parametricPath, partner.parametricPath, [crystalId]),
        // New light, referenced to the crystal exit like the OPO's outputs.
        gdd: 0,
        ...(matched ? { stokes: linearStokes(0), pol: 0, polMod: null } : {}),
        ...(partner.averaged ? appendCaveat(ray, MIXING_AVERAGED_NOTE) : {}),
        phaseValid: false,
        phaseIssue: 'sum/difference frequency output: optical phase relative to the inputs is not modelled',
      });
    }
  }
  for (const pair of pairs) {
    mixWeights.set(pair, (self.power || 0) * (beams.find(beam => (beam.key || `${beam.wl}`) === pair.partnerKey)?.power || 0));
    recordMix(crystalId, pair);
  }
  // `converted` is what this beam gave away, which is what its residual owes,
  // whether or not this ray was the one that drew the line.
  return debited > 0 || rays.length ? { rays, converted: debited, averaged } : null;
}

// ---- Step P6: phase matching in a crystal material (phase-matching.js) ----
// Type I, o + o → e, with the optic axis in the drawing plane: only the s
// part of the light converts, and what it makes is p. The harmonic takes the
// s power twice, so a beam with the share f of its power in s gives f² of
// what an s-polarized one would, and a pair fₐ·f_b.
const ordinaryShare = stokes => 1 - analyzerTransmission(stokes, 0);
// The crystal's entrance face as the light meets it: along the face, along
// its normal the way the light travels, and the optic axis in those two.
function matchingFrame(s, d, data) {
  const t = norm(sub(s.b, s.a)), side = { x: -t.y, y: t.x };
  const m = dot(d, side) >= 0 ? side : mul(side, -1);
  return { t, m, axis: { m: dot(data.axis, m), t: dot(data.axis, t) } };
}
// beam record -> its power, the s part of it, whether a modulator switches that
// part, and for light with no record its direction.
const matchedBeams = new WeakMap();
const matchedShare = beam => { const seen = matchedBeams.get(beam); return seen?.w > 0 ? seen.s / seen.w : 0; };
const stateGate = (m, high, low) => ({ opl: m.opl, frequencyMHz: m.frequencyMHz, phaseNs: m.phaseNs, duty: m.duty, shape: 'square', high, low });
// The states a switching modulator leaves this light in: [{ part, stokes,
// weight, own }], `part` the share of the light that meets the state and `own`
// the s share of that state. Continuous light meets each for its part of the
// period; pulses are where they are when they cross the modulator, which for a
// train locked to it can be always the same one.
function switchedStates(ray) {
  const m = ray.polMod;
  if (!m) return [{ part: 1, stokes: ray.stokes, weight: 1, own: ordinaryShare(ray.stokes) }];
  const before = ray.pulse ? pulseGateTransmission(ray.pulse) : 0;
  const high = before > 0 ? pulseGateTransmission(withGate(ray.pulse, stateGate(m, 1, 0))) / before : m.duty;
  return [[high, m.stokesHigh, m.weightHigh], [1 - high, m.stokesLow, m.weightLow]]
    .map(([part, stokes, weight]) => ({ part, stokes, weight: weight ?? 1, own: ordinaryShare(stokes) }));
}
const sShareOf = states => states.reduce((sum, { part, weight, own }) => sum + part * weight * own, 0);
const sPower = (ray, w) => {
  const states = switchedStates(ray);
  return { w, s: w * sShareOf(states), switched: states.length > 1 && Math.abs(states[0].own - states[1].own) > 1e-9 };
};
// What phase matching and polarization leave of the mixing of two beams, at
// their centre wavelengths and along their axes, or null without a material.
function pairMatching(s, data) {
  if (!hasPhaseMatching(data.material)) return null;
  const known = new Map();
  const inputs = beam => {
    if (!known.has(beam)) {
      const seen = matchedBeams.get(beam), d = seen?.d || beamAxis(beam)?.d;
      known.set(beam, d && seen?.w > 0 ? { d, share: seen.s / seen.w, switched: seen.switched } : null);
    }
    return known.get(beam);
  };
  return (a, b) => {
    const [one, two] = [inputs(a), inputs(b)];
    if (!one || !two) return { factor: 0, phase: 0, shares: [0, 0] };
    // Which pulses of two beams are s together, while a modulator switches
    // either, is not followed. Behind a polarizer the switching is a gate, and
    // gates are (mixAllocation).
    if (one.switched || two.switched) return { factor: 0, phase: 0, shares: [one.share, two.share], switched: true };
    const { t, m, axis } = matchingFrame(s, one.d, data), along = [dot(one.d, t), dot(two.d, t)];
    const found = plateMismatch({ material: data.material, axis, lengthMm: data.lengthMm, wavelengthNm: a.wl, partnerNm: b.wl, nt1: along[0], nt2: along[1] });
    const phase = found.issue ? 0 : sincSquared(found.halfPhase);
    // The light made leaves with the sum of their momenta along the face.
    const made = 1 / (1 / a.wl + 1 / b.wl), nt = made * (along[0] / a.wl + along[1] / b.wl);
    const out = add(mul(t, nt), mul(m, Math.sqrt(Math.max(0, 1 - nt * nt))));
    return { factor: phase * one.share * two.share, phase, shares: [one.share, two.share], turnRad: Math.atan2(cross(one.d, out), dot(one.d, out)), ...(found.issue ? { issue: found.issue } : {}) };
  };
}
// A Gaussian spectrum's own bounds (spectrumSupport) leave out the outer 0.3 %
// of its power, where the field is still a tenth of its peak; a duration
// taken from it would read 10 % long. Phase matching samples it this far out.
const MATCHED_REACH = 2.2;   // FWHMs either side: the field is down to 0.1 %
const matchedReach = spec => (spec.kind === 'gauss' ? [spec.center - MATCHED_REACH * spec.fwhm, spec.center + MATCHED_REACH * spec.fwhm] : spectrumSupport(spec));
// Where a profile holds at least 1 % of its peak, at a few dozen wavelengths.
const matchedPoints = spec => { const { points } = bandRegion(spec), every = Math.max(1, Math.floor(points.length / 32)); return points.filter((_, i) => i % every === 0 || i === points.length - 1); };
// How finely a spectrum has to be sampled where phase matching crosses
// `fringes` periods of sinc over it.
const matchingGrid = fringes => Math.min(4097, 257 + 32 * Math.ceil(fringes));
// The second harmonic a ray makes, shaped by phase matching. Undepleted, and
// with the fundamental not spreading inside the crystal, the harmonic field
// at each frequency is that of a thin crystal times sinc(ΔkL/2) there
// (docs/physics/phase-matching.md). Returns { factor, fields, pulse } — the
// share of the thin crystal's harmonic power, the spectrum of what is left
// and its pulse record — with the figures at the centre, or { issue }.
function matchedHarmonic(s, ray, d, data, harmonic) {
  const { t, axis } = matchingFrame(s, d, data), nt = (ray.ior || 1) * dot(d, t);
  const at = nm => plateMismatch({ material: data.material, axis, lengthMm: data.lengthMm, wavelengthNm: 2 * nm, nt1: nt });
  const centre = at(harmonic.wl);
  if (centre.issue) return { issue: centre.issue };
  const halfPhaseAt = nm => { const found = at(nm); return found.issue ? null : found.halfPhase; };
  const T = nm => { const x = halfPhaseAt(nm); return x === null ? 0 : sincSquared(x); };
  const cell = harmonic.spec ? null : sampleCell({ ...ray, ...harmonic });
  const band = harmonic.pulse && !harmonic.pulse.durationUnknown ? pulseBand(harmonic.pulse) : null;
  // Kept for the rays that cross alike; the pulse's band, for all its samples.
  const kept = (name, make) => {
    const key = [s.el?.id, nt, axis.m, axis.t, ...name].join('|');
    if (!matchedSpectra.has(key)) matchedSpectra.set(key, make());
    return matchedSpectra.get(key);
  };
  const made = kept(['light', harmonic.wl, cell, spectrumKey(harmonic.spec || harmonic.sliceSpec)], lightLeft);
  const shaped = band && kept(['pulse', spectrumKey(band), Boolean(harmonic.pulse.dispersionNote)], pulseLeft);
  return { ...made, centre, pulse: !harmonic.pulse || !shaped ? harmonic.pulse
    : shaped.declined ? harmonicPulseDeclined(harmonic.pulse, HARMONIC_MATCHED_UNKNOWN) : { ...harmonic.pulse, ...shaped } };

  // What is left of a profile over [lo, hi], sampled, and the share it is.
  function weigh(weight, lo, hi) {
    const phase = smoothPhase(halfPhaseAt, lo, hi), at2 = nm => { const x = phase(nm); return x === null ? 0 : sincSquared(x); };
    const ends = Array.from({ length: 33 }, (_, i) => phase(lo + (hi - lo) * i / 32)).filter(x => x !== null);
    const fringes = ends.length ? (Math.max(...ends) - Math.min(...ends)) / Math.PI : 0;
    const n = matchingGrid(fringes), step = (hi - lo) / (n - 1), w = new Array(n);
    let before = 0, after = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      const nm = lo + step * i, incoming = Math.max(0, weight(nm)), end = i === 0 || i === n - 1 ? 0.5 : 1;
      w[i] = incoming * at2(nm);
      before += end * incoming; after += end * w[i]; peak = Math.max(peak, w[i]);
    }
    return { factor: before > 0 ? after / before : 0, spec: peak > 0 ? { kind: 'sampled', lo, hi, w: w.map(v => v / peak) } : null };
  }
  // Light whose whole band converts alike keeps its spectrum and record.
  function alike(profile) {
    const { tMin, tMax } = sampledBandTransmission({ points: matchedPoints(profile) }, T);
    return tMax - tMin <= 0.01 * tMax;
  }
  function lightLeft() {
    const spec = harmonic.spec;
    if (spec?.kind === 'lines') {
      const lines = lineTransmission(spec, T);
      return { factor: lines?.fraction ?? 0, fields: lines ? { wl: lines.wl, bw: lines.bw, spec: lines.spec } : {} };
    }
    if (spec) {
      const left = weigh(nm => spectrumWeight(spec, nm), ...matchedReach(spec)), stats = left.spec && spectrumStats(left.spec);
      return { factor: stats ? left.factor : 0, fields: stats && !alike(spec) ? { wl: stats.center, bw: stats.fwhm, spec: left.spec } : {} };
    }
    if (cell) {
      const left = weigh(harmonic.sliceSpec ? nm => spectrumWeight(harmonic.sliceSpec, nm) : () => 1, ...cell);
      return { factor: left.factor, fields: left.spec ? { sliceSpec: left.spec } : {} };
    }
    return { factor: T(harmonic.wl), fields: {} };
  }
  function pulseLeft() {
    if (alike(band)) return null;
    if (harmonic.pulse.dispersionNote) return { declined: true };
    const [lo, hi] = matchedReach(band), left = weigh(nm => spectrumWeight(band, nm), lo, hi);
    return left.spec ? { spectrumReshaped: true, filteredPieces: [{ spec: left.spec, lo, hi, power: 1 }],
      matchedAt: `${s.el?.id}|${nt.toPrecision(9)}|${axis.m.toPrecision(9)}`, fieldSignChanges: signChanges(smoothPhase(halfPhaseAt, lo, hi), lo, hi) } : { declined: true };
  }
}
// The state of the light that is left where a crystal took the share `taken`
// of its power out of its s part.
function withoutOrdinary(stokes, taken) {
  const share = ordinaryShare(stokes);
  if (!(share > 0) || !(taken > 0)) return stokes;
  const [T, s1, s2, s3] = applyMueller(linearDiattenuatorMueller(0, 1, Math.max(0, 1 - taken / share)), stokesVector(stokes));
  return T > 0 ? { s1: s1 / T, s2: s2 / T, s3: s3 / T } : stokes;
}
function noteMatching(s, ray, found, share) {
  const id = s.el?.id;
  if (companionMode || !id || !(ray.wl > 0)) return;
  const list = matchingCrossings.get(id) || [], power = Number(ray.power) || 0;
  const wl = found.issue ? ray.wl : 2 * found.centre.wavelengthNm;
  let seen = list.find(c => Math.abs(c.wl - wl) < 1e-6);
  if (!seen) list.push(seen = { wl, power: 0, factor: 0, share: 0, theta: 0, halfPhase: 0, thetas: [Infinity, -Infinity], issue: found.issue || null });
  seen.power += power;
  seen.share += power * share;
  if (!found.issue) {
    seen.factor += power * found.factor;
    seen.theta += power * found.centre.thetaRad;
    seen.halfPhase += power * found.centre.halfPhase;
    seen.thetas = [Math.min(seen.thetas[0], found.centre.thetaRad), Math.max(seen.thetas[1], found.centre.thetaRad)];
  }
  matchingCrossings.set(id, list);
}
// The light a crystal with a material doubled in the last trace: its
// wavelength and power, the share of it that is s, the conversion factor its
// phase matching leaves, the angle of its harmonic to the optic axis (and
// the angles its rays span) and ΔkL/2, averaged over its rays by power.
export const matchingReading = elementId => (matchingCrossings.get(elementId) || []).map(({ power, share, factor, theta, halfPhase, thetas, ...c }) => {
  const mean = sum => (power > 0 ? sum / power : 0);
  return { ...c, power, share: mean(share), factor: mean(factor), thetaRad: mean(theta), halfPhase: mean(halfPhase), spreadRad: Math.max(0, thetas[1] - thetas[0]) };
});

// The order of the harmonic each converting mode or specimen channel makes.
const HARMONIC_ORDER = { shg: 2, thg: 3 };
// The harmonic a ray makes, as the fields its child carries: wavelength and
// spectrum, the pulse record and the GDD (docs/physics/harmonic-pulses.md).
// A Gaussian band narrows as the harmonic's does (√n in frequency), whether
// the ray carries it whole or is one wavelength sample of it, each sample
// moving to its place in the harmonic's band and the harmonic starting a path
// phase of its own at the crystal. Colours that a prism or grating has spread
// apart do not meet in the crystal, so each doubles alone and the pulse has no
// duration; any other spectrum is scaled with the wavelength, as wide as sums
// of its frequencies reach.
function harmonicLight(ray, order, crystalId, kind) {
  const apart = Boolean(ray.dispersed || ray.pathPhase?.fanned);
  const modelled = !apart && !ray.pulseBorrowed;
  const cascade = ray.pulse?.sechHarmonic?.order || 1, shape = ray.pulse?.sechHarmonic ? 'sech2' : ray.pulse?.pulseShape;
  const widthRatio = harmonicRatios(shape, order * cascade).width / harmonicRatios(shape, cascade).width;
  const profile = ray.spec || ray.sliceSpec;
  const cell = sampleCell(ray);
  const gddFs2 = Number.isFinite(ray.gdd) ? ray.gdd : 0;
  // The spectrum a filtered pulse arrives with, where this ray is all of it.
  const pieces = Array.isArray(ray.trainPieces) && ray.trainPieces.length ? (carriesWholeTrain(ray) ? ray.trainPieces : null)
    : !cell && ray.bw > 0 ? ray.pulse?.filteredPieces : null;
  // A harmonic of a cut band stays one, whatever is known of its duration.
  const cutBand = cutBandOf(ray);
  const pulseOf = (wl, bw = 0) => (ray.pulse ? { pulse: { ...harmonicPulse(ray.pulse, order, { crystalId, kind, wl, bw, pathGddFs2: gddFs2, modelled, pieces }), ...(cutBand ? { cutBand } : {}) } } : {});
  // A Gaussian harmonic keeps 1/n of the pump's GDD on the ray. The duration of
  // any other is stated where it is made, with that GDD in it, and what
  // disperses it starts at the crystal's exit.
  const timingOf = ({ pulse }) => (pulse?.dispersionNote ? { gdd: 0, groupDelayDifferenceFs: 0 } : {
    gdd: gddFs2 / order,
    groupDelayDifferenceFs: (Number.isFinite(ray.groupDelayDifferenceFs) ? ray.groupDelayDifferenceFs : 0) * widthRatio / order,
  });
  // A sample of an intact Gaussian band has a place in the harmonic's. What a
  // filter left of one does not: its harmonic lies where sums of the
  // frequencies left can, each sample at n times its own.
  const intact = Boolean(ray.spec) || (Boolean(ray.pulse) && !cutBand);
  if (!apart && intact && profile?.kind === 'gauss') {
    const map = nm => harmonicWavelength(nm, profile.center, order, widthRatio);
    const spec = gaussianSpectrum(profile.center / order, profile.fwhm * widthRatio / (order * order));
    const pulse = pulseOf(spec.center), timing = timingOf(pulse);
    if (ray.spec) return { wl: spec.center, bw: spec.fwhm, spec, ...timing, ...pulse };
    const wl = map(ray.wl), lo = cell && map(cell[0]), hi = cell && map(cell[1]);
    if (wl > 0 && (!cell || (lo > 0 && hi > 0))) {
      return {
        wl, bw: 0, spec: null, sliceSpec: spec, spectralContinuum: ray.spectralContinuum, harmonicSample: true, ...timing, ...pulse,
        ...(Number.isFinite(ray.spectralLo) && cell ? { spectralLo: lo, spectralHi: hi, spectralWidthNm: hi - lo } : {}),
        ...(Number.isFinite(ray.fanLo) && cell ? { fanLo: lo, fanHi: hi } : {}),
      };
    }
  }
  const wl = ray.wl / order, pulse = pulseOf(wl, (ray.bw || 0) / order);
  return {
    wl, bw: (ray.bw || 0) / order, spec: scaleSpectrum(ray.spec, 1 / order), ...timingOf(pulse), ...pulse,
    ...(cell ? { sliceSpec: scaleSpectrum(ray.sliceSpec, 1 / order), spectralContinuum: ray.spectralContinuum, harmonicSample: !apart,
      ...(Number.isFinite(ray.spectralLo) ? { spectralLo: cell[0] / order, spectralHi: cell[1] / order, spectralWidthNm: (cell[1] - cell[0]) / order } : {}),
      ...(Number.isFinite(ray.fanLo) ? { fanLo: cell[0] / order, fanHi: cell[1] / order } : {}) } : {}),
  };
}

export function metalensReading(elementId) {
  return [...(metalensHits.get(elementId)?.values() || [])]
    .sort((a, b) => a.wavelengthNm - b.wavelengthNm);
}
export function objectivePupilFill(elementId) {
  const seen = objectivePupilHits.get(elementId);
  if (!seen || seen.pupilRadius <= 0) return null;
  const fill = seen.beamRadius / seen.pupilRadius;
  // Uniform round beam through a round stop: the surviving fraction is the
  // area ratio. Qualitative, like every other power number here, but it gets
  // the shape of the trade right — doubling the fill costs three quarters.
  const transmitted = fill <= 1 ? 1 : 1 / (fill * fill);
  return {
    pupilDiameter: 2 * seen.pupilRadius,
    beamDiameter: 2 * seen.beamRadius,
    fill,
    transmitted,
  };
}

function hexChannels(color) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return match ? match.slice(1).map(channel => parseInt(channel, 16)) : [255, 255, 255];
}

// Add wavelength colors in display space. This is intentionally a qualitative
// visualization of ray composition, not a calibrated camera response curve.
function mixedWavelengthColor(hits) {
  if (!hits?.length) return '#d8e7ee';
  let red = 0, green = 0, blue = 0;
  for (const hit of hits) {
    const weight = Math.max(0, Number.isFinite(hit.power) ? hit.power : 0);
    const [r, g, b] = hexChannels(wavelengthToColor(hit.wl));
    red += r * weight;
    green += g * weight;
    blue += b * weight;
  }
  const peak = Math.max(red, green, blue, 1e-9);
  const channel = value => Math.round(255 * value / peak).toString(16).padStart(2, '0');
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

// Wavefront convergence straight from the traced ray slopes at the face.
// Fitting ray angle against ray height is size-independent and stays valid
// through a focus, unlike differencing the beam's drawn width between two
// planes (which quantizes to noise wherever the beam is narrow).
function detectorConvergence(hits) {
  const pts = [];
  for (const h of hits) {
    if (!Number.isFinite(h.dx) || !Number.isFinite(h.tx)) continue;
    const weight = Math.max(0, Number(h.power) || 0);
    if (!(weight > 0)) continue;
    const tlen = Math.hypot(h.tx, h.ty);
    if (!(tlen > 1e-9)) continue;
    const tx = h.tx / tlen, ty = h.ty / tlen;   // unit tangent (across the face)
    const along = h.dx * tx + h.dy * ty;         // transverse direction component
    const axial = h.dx * -ty + h.dy * tx;        // component along the face normal
    pts.push({
      height: (h.u - 0.5) * (h.aperture || tlen),
      theta: Math.atan2(along, Math.abs(axial)),
      weight,
      wl: hitMeanWavelength(h),
    });
  }
  if (pts.length < 2) return null;
  // A retained fluorescence tail or highly attenuated branch is still real
  // light, but it must not steer the fitted wavefront as much as the main
  // beam. Each hit counts by the watts it delivers (the caller weighs the
  // hits by their sources' power), not one vote per tracing sample.
  const totalWeight = pts.reduce((sum, point) => sum + point.weight, 0);
  if (!(totalWeight > 0)) return null;
  const mh = pts.reduce((sum, point) => sum + point.height * point.weight, 0) / totalWeight;
  const mt = pts.reduce((sum, point) => sum + point.theta * point.weight, 0) / totalWeight;
  let num = 0, den = 0;
  for (const point of pts) {
    const fraction = point.weight / totalWeight;
    num += fraction * (point.height - mh) * (point.theta - mt);
    den += fraction * (point.height - mh) ** 2;
  }
  // A spread is weighted too: the extreme values would let a negligible ray
  // far from the beam multiply the reading. N evenly spaced rays of equal
  // power span sqrt(12 (N-1)/(N+1)) standard deviations, so with the
  // effective number of rays (sum w)^2 / sum w^2 this is exactly their
  // edge-to-edge span, and a faint ray barely moves it. It never exceeds the
  // span itself: heavier edge rays must not widen the cone past the
  // outermost rays.
  const sumSquares = pts.reduce((sum, point) => sum + point.weight ** 2, 0);
  const effectiveRays = totalWeight ** 2 / sumSquares;
  const weightedSpan = (variance, values) => Math.min(Math.max(...values) - Math.min(...values),
    Math.sqrt(12 * variance * (effectiveRays - 1) / (effectiveRays + 1)));
  // Every ray at the same height (to rounding, relative to where on the
  // face they land): the face sits on a focus. There is no slope to fit,
  // but the rays' angles still span the cone they converged in; rays at one
  // height and one angle are a single ray, with nothing to report.
  const reach = Math.max(1, ...pts.map(point => Math.abs(point.height)));
  const focus = focusConvergence(pts, totalWeight, mt, weightedSpan);
  if (!(den > 1e-18 * reach * reach)) return focus && { ...focus, waistAheadMm: 0 };
  // Close to the focus the face still reads it, with how far away the waist
  // lies: an exact hit is near impossible to place by hand.
  const waistAheadMm = focus && waistWithinFocusZone(pts, focus);
  if (Number.isFinite(waistAheadMm)) return { ...focus, waistAheadMm };
  const fittedSlope = num / den; // radians of tilt per mm of height
  const width = weightedSpan(den, pts.map(point => point.height));
  const fullAngleDeg = Math.abs(fittedSlope) * width * 180 / Math.PI;
  const slope = fullAngleDeg < 1e-12 ? 0 : fittedSlope;
  return {
    slopePerMm: slope,
    fullAngleDeg: slope === 0 ? 0 : fullAngleDeg,
    diverging: slope > 0,
  };
}

// The centre of the light one hit carries. A lamp's `wl` is its brightest
// line and a continuum's may sit off its middle, so read the spectrum the
// hit carries where it has one.
function hitMeanWavelength(hit) {
  const readable = ['lines', 'gauss', 'flat'].includes(hit.spec?.kind) || Array.isArray(hit.spec?.w);
  const center = readable ? spectrumStats(hit.spec)?.center : null;
  if (Number.isFinite(center) && center > 0) return center;
  if (hit.spectralContinuum && Number.isFinite(hit.spectralLo) && Number.isFinite(hit.spectralHi)) {
    return (hit.spectralLo + hit.spectralHi) / 2;
  }
  return hit.wl;
}

// The light at a detector face that sits on its focus: the full cone of the
// arriving rays, weighed like the fitted cone either side of the focus. For
// a slow cone the two agree and the reading runs on continuously through
// the focus; for a steep one the fit, taking angle as linear in height,
// overstates the cone either side, and this is the true one. Also the
// waist and Rayleigh range of an ideal Gaussian beam focused in that cone
// at the light's mean wavelength. The geometric spot is a point; the waist
// is the diffraction limit a real beam cannot beat there.
function focusConvergence(pts, totalWeight, meanTheta, weightedSpan) {
  const variance = pts.reduce((sum, point) => sum + point.weight / totalWeight * (point.theta - meanTheta) ** 2, 0);
  // One angle too, to rounding (the same relative threshold as the heights,
  // on angles of order a radian): a single ray, not a focus.
  if (!(variance > 1e-18)) return null;
  const cone = weightedSpan(variance, pts.map(point => point.theta));
  const fullAngleDeg = cone * 180 / Math.PI;
  const coloured = pts.filter(point => Number.isFinite(point.wl) && point.wl > 0);
  const colouredWeight = coloured.reduce((sum, point) => sum + point.weight, 0);
  const focus = { slopePerMm: null, fullAngleDeg, diverging: false, atFocus: true };
  if (!(colouredWeight > 0)) return focus;
  const wavelengthNm = coloured.reduce((sum, point) => sum + point.wl * point.weight, 0) / colouredWeight;
  const { w0Mm, zRMm } = gaussianFocus(wavelengthNm, Math.sin(Math.min(Math.PI / 2, cone / 2)));
  if (![w0Mm, zRMm].every(value => Number.isFinite(value) && value > 0)) return focus;
  return { ...focus, wavelengthNm, waistMm: w0Mm, rayleighMm: zRMm };
}

// How many Rayleigh ranges either side of the waist a face still reads the
// focus plane: there the beam is at most sqrt(10) times its waist.
export const FOCUS_ZONE_RAYLEIGH = 3;

// Where the waist lies along the beam from the face (positive: further
// along), when the face is within FOCUS_ZONE_RAYLEIGH Rayleigh ranges of it;
// otherwise null. The rays are taken in the face's own frame (across it, and
// along its normal) and handed to the specimens' bundleFocus, which measures
// along the beam's axis, so a tilted face reads the same distance as a square
// one. A cone too slow to place its focus has none; it is judged by the
// power-weighted cone, since bundleFocus takes the outermost rays and a
// negligible stray one would pass.
function waistWithinFocusZone(pts, focus) {
  if (!(focus.rayleighMm > 0) || !(focus.wavelengthNm > 0)) return null;
  if (!(focus.fullAngleDeg * Math.PI / 360 > MIN_HALF_ANGLE)) return null;
  const rays = pts.map(point => ({ p: { x: point.height, y: 0 }, d: { x: Math.sin(point.theta), y: Math.cos(point.theta) }, w: point.weight }));
  const waist = bundleFocus(rays, focus.wavelengthNm);
  if (!waist.ok) return null;
  return Math.abs(waist.zMm) <= FOCUS_ZONE_RAYLEIGH * focus.rayleighMm ? waist.zMm : null;
}

const MAX_SPECTRUM_SAMPLES = 24;
// Bands are drawn as a curve rather than as stems, so they can afford far
// more points than the line budget without the plot becoming unreadable.
const MAX_BAND_SAMPLES = 384;

// Reduce a broadband profile to a bounded number of samples by merging
// neighbours. Grouping only ever merges adjacent wavelengths, so a bucket
// holding more than one really does span a range of colours.
// Split one source's spectral components into connected groups: any two
// whose supports overlap describe the same stretch of spectrum and must be
// resampled together, while components separated by a gap are separate
// measurements. Resampling all of them onto one shared grid instead makes
// the grid as coarse as the widest gap, which reports every narrow line
// several times wider than it is and fills the gaps with samples.
function clusterBySupport(components) {
  const entries = components
    .map(component => ({ component, support: spectrumSupport(component.spec) }))
    .filter(entry => entry.support && entry.support[1] > entry.support[0])
    .sort((a, b) => a.support[0] - b.support[0]);
  const clusters = [];
  for (const entry of entries) {
    const open = clusters[clusters.length - 1];
    if (open && entry.support[0] <= open.hi) {
      open.hi = Math.max(open.hi, entry.support[1]);
      open.components.push(entry.component);
    } else {
      clusters.push({ lo: entry.support[0], hi: entry.support[1], components: [entry.component] });
    }
  }
  return clusters;
}

function bucketize(ordered, limit) {
  if (ordered.length <= limit) return ordered;
  const stride = ordered.length / limit;
  return Array.from({ length: limit }, (_, index) => {
    const start = Math.floor(index * stride);
    const end = Math.max(start + 1, Math.floor((index + 1) * stride));
    const group = ordered.slice(start, end);
    const power = group.reduce((sum, sample) => sum + sample.power, 0);
    const wavelength = power > 0
      ? group.reduce((sum, sample) => sum + sample.wavelength * sample.power, 0) / power
      : group[0].wavelength;
    return {
      wavelength, power,
      continuum: group.length > 1 || group.some(sample => sample.continuum),
      sourceId: group[0].sourceId,
      bandId: group[0].bandId,
      // Merged bins span from the first sample to the last, plus one bin.
      widthNm: group.length > 1
        ? Math.abs(group[group.length - 1].wavelength - group[0].wavelength) + (group[0].widthNm || 0)
        : group[0].widthNm,
    };
  });
}

function bucketizeSpectrum(samples) {
  const ordered = [...samples.values()].sort((a, b) => a.wavelength - b.wavelength);
  // Discrete lines are summarized separately from any continuum, so a laser
  // line alongside a broadband source is never averaged into the band — it
  // is a peak at one wavelength, not part of a smear across a range. Bands
  // are summarized per source for the same reason. If there are more line
  // peaks than the display budget, adjacent peaks are power-preservingly
  // summarized rather than silently dropping measured light.
  const lines = ordered.filter(sample => !sample.continuum);
  const band = ordered.filter(sample => sample.continuum);
  // Grouped per connected band rather than per source: bucketizing across a
  // gap would merge the far side of one line with the near side of the next
  // and report the join as a single very wide sample.
  const byBand = new Map();
  for (const sample of band) {
    const key = sample.bandId || sample.sourceId || '';
    const list = byBand.get(key) || [];
    list.push(sample);
    byBand.set(key, list);
  }
  // Discrete peaks and a sampled curve want different budgets. A dozen
  // stems is already a crowded plot, but a curve needs enough points to
  // keep whatever structure the band actually has -- several overlapping
  // passbands read as one band, and summarising it down to a couple of
  // dozen points would smooth its peaks back into a blob.
  const perBandLimit = Math.max(12, Math.floor(MAX_BAND_SAMPLES / Math.max(1, byBand.size)));
  const keptBand = [...byBand.values()].flatMap(list => bucketize(list, perBandLimit));
  const keptLines = lines.length <= MAX_SPECTRUM_SAMPLES
    ? lines
    : Array.from({ length: MAX_SPECTRUM_SAMPLES }, (_, index) => {
      const start = Math.floor(index * lines.length / MAX_SPECTRUM_SAMPLES);
      const end = Math.max(start + 1, Math.floor((index + 1) * lines.length / MAX_SPECTRUM_SAMPLES));
      const group = lines.slice(start, end);
      const power = group.reduce((sum, sample) => sum + sample.power, 0);
      return {
        wavelength: power > 0
          ? group.reduce((sum, sample) => sum + sample.wavelength * sample.power, 0) / power
          : group[0].wavelength,
        power,
        continuum: false,
        sourceId: group.every(sample => sample.sourceId === group[0].sourceId) ? group[0].sourceId : null,
        widthNm: null,
      };
    });
  return [...keptBand, ...keptLines]
    .sort((a, b) => a.wavelength - b.wavelength)
    .map(sample => ({ ...sample, color: wavelengthToColor(sample.wavelength) }));
}

function addSample(samples, wl, power, continuum = false, sourceId = null, widthNm = null, bandId = null) {
  // Keyed by source as well as wavelength: the spectrometer's relative mode
  // scales each source's own contribution to its own peak, which it cannot
  // do once two sources at the same colour have been added together.
  //
  // `bandId` additionally names which connected stretch of spectrum a
  // continuum sample belongs to. One source can deliver several bands that
  // do not touch -- an AOTF selecting three lines out of one supercontinuum
  // is the standard case -- and everything downstream has to keep them
  // apart, or a summary spanning the gaps ends up describing light that is
  // not there.
  const wavelength = Math.round(wl * 10) / 10;
  const key = `${sourceId || ''}|${continuum ? 'band' : 'line'}|${bandId || ''}|${wavelength}`;
  const sample = samples.get(key)
    || { wavelength, power: 0, continuum: false, sourceId: sourceId || null, bandId: bandId || null, widthNm: null };
  sample.power += power;
  if (continuum) sample.continuum = true;
  // A band sampled more finely than the 0.1 nm slot drops several grid
  // points into one slot: the slot holds their power together and spans
  // their widths together, or its density (power / width) comes out as many
  // times too high as points it merged -- 16x for a 10 ps pulse's 0.09 nm
  // band. Each band calls this once per grid point, so the widths add.
  if (widthNm > 0) sample.widthNm = continuum ? (sample.widthNm || 0) + widthNm : Math.max(sample.widthNm || 0, widthNm);
  samples.set(key, sample);
}

// The tracer only ever traces one geometric ray per spatial sample — a
// broadband source's actual spectral shape (Gaussian laser line, flat
// supercontinuum, or whatever survived a filter) is carried analytically as
// `hit.spec`, not by physically splitting the ray into wavelength samples.
// Without expanding it here, a spectrometer aimed straight at a broadband
// laser would show a single spike at its centre wavelength instead of the
// real curve.
// The arriving hits that one of the camera's reconstructed powers was built from.
const hitsOfEntry = (entry, hits) => hits.filter(hit => (hit.sourceId || null) === (entry.sourceId || null)
  && Math.abs(Number(hit.wl) - Number(entry.wavelength)) < 1e-7
  && Boolean(hit.spectralContinuum || hit.spec || hit.bw > 0) === Boolean(entry.continuum)
  && (!entry.continuum || entry.pathKey === null || (hit.pathKey || null) === (entry.pathKey || null)));

// Light from several sources on one detector is weighed by the watts each
// delivers: a hit's power is its fraction of its own source's emission, so
// on its own a 1 uW seed and a 1 W pump would draw equally tall. The weights
// are rescaled to keep the spectrum's total where it was -- the detector's
// signal, which other readouts compare it with -- so only the balance
// between sources changes. When any source has no power setting there are no
// watts to compare, and the fractions stand as before.
function hitsWeighedByWatts(hits) {
  const live = hits.filter(hit => Number.isFinite(hit.power) && hit.power > 0);
  const originOf = hit => hit.originId || hit.sourceId || null;
  if (new Set(live.map(originOf)).size < 2 && !live.some(hit => hit.paidBy)) return hits;
  const wattsOf = hit => wattsPerPower({ originId: originOf(hit), paidBy: hit.paidBy });
  if (live.some(hit => !(wattsOf(hit) >= 0))) return hits;
  const fractions = live.reduce((sum, hit) => sum + hit.power, 0);
  const weighed = live.reduce((sum, hit) => sum + hit.power * wattsOf(hit), 0);
  if (!(weighed > 0)) return hits;
  const scale = fractions / weighed;
  return hits.map(hit => (Number.isFinite(hit.power) && hit.power > 0
    ? { ...hit, power: hit.power * wattsOf(hit) * scale } : hit));
}

function detectorSpectrum(allHits) {
  const hits = hitsWeighedByWatts(allHits);
  const samples = new Map();
  const bands = new Map();
  for (const hit of hits) {
    if (!Number.isFinite(hit.power) || hit.power <= 0) continue;
    let spec = hit.spec || null;
    if (!spec && hit.spectralContinuum) {
      const width = Math.max(0, Number(hit.spectralWidthNm) || 0);
      const lo = Number.isFinite(hit.spectralLo) ? hit.spectralLo : hit.wl - width / 2;
      const hi = Number.isFinite(hit.spectralHi) ? hit.spectralHi : hit.wl + width / 2;
      spec = flatSpectrum(lo, hi);
    }
    // A lamp's lines are the light itself, not a curve to resample: each
    // arrives at its own wavelength with its own share of the hit. Put on the
    // band grid below, a line counts only where a grid point lands within its
    // nominal half-width, which for mercury is the two ends of the span and
    // nothing in between.
    if (spec?.kind === 'lines') {
      for (const line of spectrumSamples(spec) || []) {
        addSample(samples, line.wl, hit.power * line.weight, false, hit.sourceId, null);
      }
      continue;
    }
    if (spec) {
      const source = hit.sourceId || null;
      const list = bands.get(source) || [];
      list.push({ spec, power: hit.power });
      bands.set(source, list);
      continue;
    }
    if (Number.isFinite(hit.wl)) addSample(samples, hit.wl, hit.power, false, hit.sourceId, null);
  }
  // Every connected band across every source, collected before any is
  // sampled: they share one display budget, and a band cannot choose how
  // finely to sample itself until it knows how many others it is sharing
  // with. Choosing the grid to fit the budget rather than summarising down
  // to it afterwards is what keeps peak heights honest -- merging finished
  // samples at a fractional stride averages some peaks with their
  // neighbours and leaves others alone, which tilts an envelope that should
  // be symmetric.
  const allClusters = [];
  for (const [sourceId, allComponents] of bands) {
    clusterBySupport(allComponents).forEach((cluster, clusterIndex) => {
      allClusters.push({ ...cluster, sourceId, bandId: `${sourceId || ''}#${clusterIndex}` });
    });
  }
  const perBandGrid = Math.max(48, Math.floor(MAX_BAND_SAMPLES / Math.max(1, allClusters.length)));

  {
    for (const { lo, hi, components, sourceId, bandId } of allClusters) {
    if (!(hi > lo)) continue;
    // The grid has to resolve the narrowest thing inside the cluster, not
    // just span its ends. Overlapping passbands -- several AOTF channels
    // whose wings touch, say -- are one connected band carrying fine
    // structure, and a grid sized only to the cluster's width would average
    // that structure away and report a smooth blob where there are peaks.
    const finest = Math.min(...components.map(component => {
      const stats = spectrumStats(component.spec);
      const [componentLo, componentHi] = spectrumSupport(component.spec);
      const width = stats?.fwhm > 0 ? stats.fwhm : (componentHi - componentLo);
      return width > 0 ? width : hi - lo;
    }));
    const count = Math.max(48, ...components.map(c => c.spec.interference ? c.spec.w.length : 0), Math.min(perBandGrid,
      Math.ceil((hi - lo) / Math.max(1e-9, finest / 6)) + 1));
    const step = (hi - lo) / (count - 1);
    const powers = Array(count).fill(0);
    let targetPower = 0;
    for (const component of components) {
      const [componentLo, componentHi] = spectrumSupport(component.spec);
      const integrationSteps = component.spec.interference ? Math.max(256, component.spec.w.length - 1) : 256;
      const integrationStep = (componentHi - componentLo) / integrationSteps;
      let area = 0;
      for (let i = 0; i <= integrationSteps; i++) {
        const weight = spectrumWeight(component.spec, componentLo + integrationStep * i);
        area += weight * (i === 0 || i === integrationSteps ? 0.5 : 1);
      }
      area *= integrationStep;
      if (!(area > 0)) continue;
      targetPower += component.power;
      // A flat slice is binned by how much of each display bin it covers.
      // Point-sampling it would count a grid point on the edge two adjacent
      // slices share in both of them: the slices a prism or glass rod cuts a
      // flat continuum into then showed a spike twice the band's height at
      // every junction.
      const flat = component.spec.kind === 'flat';
      for (let i = 0; i < count; i++) {
        const wl = lo + step * i;
        const weight = flat
          ? Math.max(0, Math.min(wl + step / 2, componentHi) - Math.max(wl - step / 2, componentLo)) / step
          : spectrumWeight(component.spec, wl) * (i === 0 || i === count - 1 ? 0.5 : 1);
        powers[i] += component.power * weight / area * step;
      }
    }
    const sampledPower = powers.reduce((sum, power) => sum + power, 0);
    const scale = sampledPower > 0 ? targetPower / sampledPower : 0;
    for (let i = 0; i < count; i++) {
      addSample(samples, lo + step * i, powers[i] * scale, true, sourceId, step, bandId);
    }
    }
  }
  return bucketizeSpectrum(samples);
}

function cameraAdjustedSpectrum(hits, camera) {
  const continuumOf = value => Boolean(value.spectralContinuum || value.spec || value.bw > 0 || value.continuum);
  const keyOf = value => JSON.stringify([
    value.sourceId || null,
    Number(value.wavelength ?? value.wl).toFixed(9),
    continuumOf(value) ? 'continuum' : 'line',
    continuumOf(value) ? (value.pathKey || null) : null,
  ]);
  const quadraturePower = hit => {
    const power = Math.max(0, Number(hit.power) || 0);
    if (hit.sampleGrid !== 'edges' || !(hit.sampleCount > 1) || !Number.isInteger(hit.sample)) return power;
    const endpoint = hit.sample === 0 || hit.sample === hit.sampleCount - 1;
    return power * hit.sampleCount / (hit.sampleCount - 1) * (endpoint ? 0.5 : 1);
  };
  const final = new Map();
  for (const entry of camera.spectralPowers || []) {
    const key = keyOf(entry);
    final.set(key, (final.get(key) || 0) + Math.max(0, Number(entry.power) || 0));
  }
  const raw = new Map();
  for (const hit of hits) {
    const key = keyOf(hit);
    raw.set(key, (raw.get(key) || 0) + quadraturePower(hit));
  }
  const adjusted = hits.map(hit => {
    const key = keyOf(hit);
    const denominator = raw.get(key) || 0;
    const target = final.get(key) || 0;
    return { ...hit, power: denominator > 0 ? quadraturePower(hit) * target / denominator : 0 };
  });
  return detectorSpectrum([...adjusted.filter(hit => !camera.spectralSourceIds?.includes(hit.sourceId)), ...(camera.coherentSpectra || [])]);
}

function coherentCameraPolarization(camera, hits) {
  let total = 0, s1 = 0, s2 = 0, s3 = 0;
  const stateOf = hit => {
    if (hit.stokes && Number.isFinite(hit.stokes.s1)
        && Number.isFinite(hit.stokes.s2) && Number.isFinite(hit.stokes.s3)) {
      return hit.stokes;
    }
    if (typeof hit.pol === 'number') return linearStokes(hit.pol);
    if (hit.pol === 'c') return { s1: 0, s2: 0, s3: 1 };
    if (hit.pol === undefined || hit.pol === null) return { s1: 0, s2: 0, s3: 0 };
    return null;
  };
  const sameState = (left, right) => left && right
    && Math.abs(left.s1 - right.s1) < 1e-7
    && Math.abs(left.s2 - right.s2) < 1e-7
    && Math.abs(left.s3 - right.s3) < 1e-7;

  // Each reconstructed contribution is a fraction of its own source. It is
  // weighed by the watts that source delivers, as the other sensors' mean is
  // (hitsWeighedByWatts). A contribution is keyed by `sourceId`, which a
  // specimen relabels to itself when it emits, so the source whose watts
  // count is found on the contribution's own hits: `originId`, the laser
  // that pumped it. Should one contribution gather several origins (one
  // specimen excited by two lasers), its watts are their mean, weighed by
  // each origin's share of the arriving hits.
  const originOf = hit => hit.originId || hit.sourceId || null;
  const contributions = [];
  for (const entry of camera.spectralPowers || []) {
    const power = Math.max(0, Number(entry.power) || 0);
    if (!(power > 1e-12)) continue;
    const matching = hitsOfEntry(entry, hits);
    if (!matching.length) return null;
    const states = matching.map(stateOf);
    const state = states[0];
    // The scalar field reconstruction can rescale a contribution only when
    // all of its routes share one Stokes state. A spatially varying Jones
    // mixture needs a vector-field camera model; report that honestly rather
    // than reusing the pre-interference ray average.
    if (!state || states.some(candidate => !sameState(state, candidate))) return null;
    const shares = new Map();
    for (const hit of matching) {
      const share = Number.isFinite(hit.power) && hit.power > 0 ? hit.power : 0;
      for (const [id, part] of payersOf({ originId: originOf(hit), paidBy: hit.paidBy })) {
        shares.set(id, (shares.get(id) || 0) + share * part);
      }
    }
    contributions.push({ power, state, shares });
  }
  const origins = new Set(contributions.flatMap(c => [...c.shares.keys()]));
  const watts = new Map([...origins].map(id => [id, sourceWattsById.get(id)]));
  // No watts to compare when only one source arrives, or when any source
  // has no power setting: the fractions stand, as in hitsWeighedByWatts.
  const rated = origins.size > 1 && [...watts.values()].every(w => Number.isFinite(w) && w >= 0);
  const weightOf = ({ power, shares }) => {
    if (!rated) return power;
    let shareSum = 0, wattSum = 0;
    for (const [id, share] of shares) {
      shareSum += share;
      wattSum += share * watts.get(id);
    }
    return shareSum > 0 ? power * wattSum / shareSum : 0;
  };
  const weights = contributions.map(weightOf);
  // The weights are rescaled to the fractions' total before any threshold:
  // the 1e-12 floors compare contributions with each other, and watts left
  // in them would turn that into a physical floor that a nanowatt beam
  // behind an ND filter fell under.
  const fractions = contributions.reduce((sum, c) => sum + c.power, 0);
  const weighed = weights.reduce((sum, w) => sum + w, 0);
  const scale = rated && weighed > 0 && Number.isFinite(weighed) ? fractions / weighed : (rated ? 0 : 1);
  contributions.forEach(({ state }, index) => {
    const weight = weights[index] * scale;
    if (!(Number.isFinite(weight) && weight > 0)) return;
    total += weight;
    s1 += state.s1 * weight;
    s2 += state.s2 * weight;
    s3 += state.s3 * weight;
  });
  if (!(total > 1e-12)) return { polarization: 'No detected field', stokes: null };
  const stokes = { s1: s1 / total, s2: s2 / total, s3: s3 / total };
  return { polarization: polarizationDescription(stokes), stokes };
}

// Shown on a reading whose gates could not be timed against the pulse train.
const GATE_AFTER_INTERFERENCE = 'Gate after interference applies its average transmission; gating synchronised to the pulse train is not resolved';

const averageGateTransmission = pulse => averageThroughGates(pulse).passed;
function averageThroughGates(pulse) {
  if (!pulse?.gates?.length) return { passed: 1, sure: true };
  // After broadband recombination the pulse timing on this ray is one arm's,
  // not the output's. Timing a gate against it made the reading depend on
  // which arm was kept; the gate's own average does not.
  if (pulse.interferenceUnknown) return { passed: meanGateTransmission(pulse), sure: true };
  // Every field that changes the waveform must be in the key. The two output
  // ports of a polarization-modulated PBS differ *only* by their high/low
  // levels, so omitting those made one port silently reuse the other's
  // cached average.
  const key = [pulse.repRateMHz, gatedWidthFs(pulse), pulse.phaseNs, ...pulse.gates.flatMap(g => [
    g.opl, g.frequencyMHz, g.duty, g.phaseNs, g.shape || 'square', g.depth ?? 1,
    g.symmetry ?? 1, g.invert ? 1 : 0, g.high ?? '', g.low ?? '', g.pulsePicking ? 1 : 0, g.closed ? 1 : 0, g.actsOverFs || 0,
  ])].join('|');
  if (!gateTransmissionCache.has(key)) gateTransmissionCache.set(key, gateAverage(pulse));
  return gateTransmissionCache.get(key);
}

function detectorSample(ray, surface, u, oplMm, pathKey, sensorMiss = false) {
  const gateDuty = averageGateTransmission(ray.pulse);
  return {
    power: (Number.isFinite(ray.power) ? ray.power : ray.intensity) * gateDuty,
    // What this branch carries with its gates wide open. `power` above is
    // already duty-averaged, so a time trace built on it would apply the gate
    // a second time. Kept as the factor rather than the product so it stays
    // correct when power is rescaled later (coherent groups do that).
    gateDuty,
    intensity: ray.intensity,
    wl: ray.wl,
    bw: ray.bw || 0,
    spec: ray.spec || null,
    approximation: ray.approximation || null,
    spectralContinuum: ray.spectralContinuum === true,
    spectralWidthNm: Number.isFinite(ray.spectralWidthNm) ? ray.spectralWidthNm : null,
    spectralLo: Number.isFinite(ray.spectralLo) ? ray.spectralLo : null,
    fanLo: Number.isFinite(ray.fanLo) ? ray.fanLo : null,
    fanHi: Number.isFinite(ray.fanHi) ? ray.fanHi : null,
    spectralHi: Number.isFinite(ray.spectralHi) ? ray.spectralHi : null,
    // The profile a fanned-out sample's slice carries, so the duration model
    // can time the light that actually arrives in the slice.
    sliceSpec: ray.sliceSpec || null,
    pulseDescribed: ray.pulseDescribed === true,
    sourceId: ray.sourceId || null,
    sample: Number.isInteger(ray.sample) ? ray.sample : null,
    sampleCount: Number.isInteger(ray.sampleCount) ? ray.sampleCount : null,
    sampleGrid: ray.sampleGrid === 'edges' ? 'edges' : null,
    pathKey,
    oplMm: Number.isFinite(oplMm) ? oplMm : null,
    coherenceId: ray.coherenceId || null,
    spectralSource: ray.spectralSource || null,
    spectralField: ray.spectralField || null,
    phaseValid: ray.phaseValid === true,
    phaseIssue: ray.phaseIssue || null,
    phaseOffset: Number.isFinite(ray.phaseOffset) ? ray.phaseOffset : 0,
    fieldGroupCount: Number.isInteger(ray.fieldGroupCount) ? ray.fieldGroupCount : 1,
    originId: ray.originId || null,
    ...(ray.paidBy ? { paidBy: ray.paidBy } : {}),
    pol: ray.pol,
    stokes: cloneStokes(ray.stokes),
    crystalBranches: ray.crystalBranches || null,
    crystalHistory: ray.crystalBranches ? `${ray.crystalHistory || ''}/${ray.sig || ''}` : '',
    crystalBand: ray.crystalBranches ? crystalBand(ray) : null,
    crystalAt: ray.crystalBranches && Number.isFinite(u)
      ? { x: surface.a.x + (surface.b.x - surface.a.x) * u, y: surface.a.y + (surface.b.y - surface.a.y) * u } : null,
    u,
    sensorMiss,
    // Ray direction at the face, plus the surface tangent, so a wavefront
    // sensor can read convergence from real ray slopes instead of trying to
    // difference the beam's drawn width between two planes.
    dx: ray.dx,
    dy: ray.dy,
    tx: surface.b.x - surface.a.x,
    ty: surface.b.y - surface.a.y,
    aperture: surface.data.aperture || 0,
    detectorType: surface.data.detectorType || 'Detector',
    readoutKind: registry[surface.el?.type]?.readoutKind || 'detector',
    gain: surface.data.gain,
    saturation: surface.data.saturation,
    darkInput: surface.data.darkInput,
    pixels: surface.data.pixels,
    profileScale: surface.data.profileScale,
    interference: surface.data.interference !== false,
    pathDelayNs: Number.isFinite(oplMm) ? oplMm / C_MM_PER_NS : 0,
    gddFs2: Number.isFinite(ray.gdd) ? ray.gdd : 0,
    groupDelayDifferenceFs: Number.isFinite(ray.groupDelayDifferenceFs)
      ? ray.groupDelayDifferenceFs : 0,
    pulse: ray.pulse ? { ...ray.pulse } : null,
    // Where the sample arrived, in what medium, and the phase its path
    // carries since a prism or grating split it (see withPathPhase).
    pathPhase: ray.pathPhase || null,
    arrivalX: surface.a.x + (surface.b.x - surface.a.x) * u,
    arrivalY: surface.a.y + (surface.b.y - surface.a.y) * u,
    ior: Math.min(3, Math.max(1, ray.ior || 1)),
  };
}

// The pulse's GDD from the paths its colours took (docs/physics/ray-path-phase.md).
// Hits of one family -- the wavelength samples of one split -- are read at
// one point, the arrival of the sample nearest the centre wavelength: each
// sample's wave is carried along its own direction to its wavefront through
// that point. A polynomial through their phases gives the GDD at each
// sample's wavelength, as glass gives each sample its own. Each sample's other GDD (before the split, a compressor
// box, a lens's estimated glass) is its running GDD less the glass GDD it
// picked up since the split, which the phase already contains.
//
// Only families whose colours were turned apart are read this way: where
// none was, every sample took the same path and its glass GDD is already
// exact. Returns copies; a family that cannot be read keeps each ray's
// glass GDD, as before this model.
function withPathPhase(hits) {
  const families = new Map();
  for (const h of hits) {
    if (!h.pathPhase) continue;
    const group = families.get(h.pathPhase.family) || [];
    group.push(h);
    families.set(h.pathPhase.family, group);
  }
  if (!families.size) return hits;
  const replaced = new Map();
  const spreads = new Map();
  for (const group of families.values()) {
    if (!group.some(h => h.pathPhase.fanned)) continue;
    const pulse = group[0].pulse;
    const centerNm = Number.isFinite(pulse?.centerWavelengthNm) ? pulse.centerWavelengthNm
      : group.reduce((sum, h) => sum + h.wl, 0) / group.length;
    const ref = group.reduce((best, h) => (Math.abs(h.wl - centerNm) < Math.abs(best.wl - centerNm) ? h : best));
    const u0 = norm({ x: ref.dx, y: ref.dy });
    let angular = 0, lateral = 0;
    const angles = [], offsets = [];
    // Each colour's direction against the centre's (signed), to measure the
    // angular dispersion dθ/dω that is left.
    const turns = [];
    for (const h of group) {
      const u = norm({ x: h.dx, y: h.dy });
      const offset = { x: ref.arrivalX - h.arrivalX, y: ref.arrivalY - h.arrivalY };
      angular = Math.max(angular, Math.abs(u.x * u0.y - u.y * u0.x));
      lateral = Math.max(lateral, Math.abs(offset.x * u0.y - offset.y * u0.x));
      angles.push(Math.atan2(u.x * u0.y - u.y * u0.x, dot(u, u0)));
      turns.push({ omega: 2 * Math.PI * 299.792458 / h.wl, angle: angles[angles.length - 1] });
      offsets.push(offset.x * u0.y - offset.y * u0.x);
    }
    // Where the colours land needs only two of them: it stands where the
    // phase below cannot be fitted (too few colours, one arriving by two
    // paths, a step the path phase does not follow).
    const colourSpread = {
      loNm: Math.min(...group.map(h => h.wl)),
      hiNm: Math.max(...group.map(h => h.wl)),
      angleRad: Math.max(...angles) - Math.min(...angles),
      lateralMm: Math.max(...offsets) - Math.min(...offsets),
      parallel: angular <= PATH_PHASE_ANGLE_RAD,
      overlapping: lateral <= PATH_PHASE_OFFSET_MM,
    };
    colourSpread.radPerNm = colourSpread.angleRad / (colourSpread.hiNm - colourSpread.loNm);
    colourSpread.mmPerNm = colourSpread.lateralMm / (colourSpread.hiNm - colourSpread.loNm);
    if (colourSpread.hiNm > colourSpread.loNm && [colourSpread.angleRad, colourSpread.lateralMm].every(Number.isFinite)) {
      for (const h of group) spreads.set(h, colourSpread);
    }
    if (group.some(h => h.pathPhase.issue)) continue;
    // A colour arriving by two paths, or too few colours to fit.
    if (new Set(group.map(h => h.wl)).size !== group.length || group.length < 3) continue;
    let valid = true;
    const samples = group.map(h => {
      const u = norm({ x: h.dx, y: h.dy });
      if (!(dot(u, u0) > 0.5)) valid = false;
      // The sample's wave at the reference point: its phase at its own
      // arrival, carried along its direction to its wavefront through that
      // point, in the medium at the detector. A tilted colour read at its own
      // crossing of a common plane would take kL/cos δθ where its wave at the
      // point has kL cos δθ, and turn angular dispersion's negative GDD
      // positive.
      const offset = { x: ref.arrivalX - h.arrivalX, y: ref.arrivalY - h.arrivalY };
      const s = offset.x * u.x + offset.y * u.y;
      return { wavelengthNm: h.wl, pathMm: h.pathPhase.pathMm + h.ior * s + h.pathPhase.lensPathMm, cycles: h.pathPhase.cycles };
    });
    const C_NM_PER_FS = 299.792458;
    if (!valid || !samples.every(sample => Number.isFinite(sample.pathMm))) continue;
    const coordinateScaleMm = Math.max(...group.map(h => Math.max(Math.abs(h.arrivalX), Math.abs(h.arrivalY))));
    const fit = pathPhaseFit(samples, centerNm, { loNm: pulse?.spectrumLoNm, hiNm: pulse?.spectrumHiNm, coordinateScaleMm });
    if (!fit) continue;
    // Rounding in the paths can move the GDD by up to gddNoiseFs2. Where
    // that exceeds 1 % (or 0.01 fs²) -- a very narrow band, or a scene far
    // from the origin -- the estimate is kept with that uncertainty, and the
    // duration is checked at both ends of it (see the trains below).
    const uncertain = fit.gddNoiseFs2 > Math.max(PATH_PHASE_RESOLVED * Math.abs(fit.gddFs2), 0.01);
    const pathGddAt = nm => {
      const x = 2 * Math.PI * C_NM_PER_FS * (1 / nm - 1 / centerNm);
      return fit.gddFs2 + fit.todFs3 * x + fit.fodFs4 * x * x / 2;
    };
    const pathSpread = fit.delaySpreadFs;
    const groupDelayDifferenceFs = Number.isFinite(pathSpread)
      ? ref.groupDelayDifferenceFs - ref.pathPhase.glassSpreadFs + pathSpread : null;
    // The duration uses the GDD alone, as it does for glass; say so when the
    // phase beyond it is large inside the bandwidth's FWHM.
    const halfWidthNm = Number.isFinite(pulse?.bandwidthNm) ? pulse.bandwidthNm / 2 : 0;
    const higher = halfWidthNm > 0 && halfWidthNm < centerNm ? Math.max(
      Math.abs(higherOrderPhaseRad(fit, centerNm, centerNm - halfWidthNm)),
      Math.abs(higherOrderPhaseRad(fit, centerNm, centerNm + halfWidthNm))) : 0;
    const pathPhaseNote = [
      lateral > PATH_PHASE_OFFSET_MM ? 'GDD from the ray paths, on the central ray: the colours arrive side by side'
        : 'GDD from the ray paths',
      ...(uncertain ? ['rounding in the traced paths leaves it uncertain; the duration holds across that range'] : []),
      ...(higher > PATH_PHASE_HIGHER_ORDER_RAD ? ['third- and higher-order phase, not in this duration, is large across the bandwidth'] : []),
    ].join('; ');
    for (const h of group) {
      replaced.set(h, {
        ...h, gddFs2: h.gddFs2 - h.pathPhase.glassGddFs2 + pathGddAt(h.wl),
        ...(groupDelayDifferenceFs === null ? {} : { groupDelayDifferenceFs }),
        pathPhaseNote,
        pathPhaseAngular: angular > PATH_PHASE_ANGLE_RAD,
        // The GDD angular dispersion adds over the next metre on the central
        // ray, −k L (dθ/dω)²: whether the colours still diverging matters
        // for the duration (see the trains).
        ...(angular > PATH_PHASE_ANGLE_RAD ? { pathPhaseAngularFs2: angularGddPerMetre(turns, centerNm) } : {}),
        ...(uncertain ? { pathGddUncertaintyFs2: fit.gddNoiseFs2 } : {}),
      });
    }
  }
  if (!replaced.size && !spreads.size) return hits;
  return hits.map(h => {
    const read = replaced.get(h) || h;
    return spreads.has(h) ? { ...read, colourSpread: spreads.get(h) } : read;
  });
}

function recordDetectorHit(ray, hit) {
  const id = hit.surface.el?.id;
  if (!id) return;
  if (!detectorHits.has(id)) detectorHits.set(id, []);
  detectorHits.get(id).push(detectorSample(ray, hit.surface, hit.u, ray.opl, ray.sig || '', false));
}

// The duration of a filtered train, from every piece of spectrum that
// arrives. The path GDD is the power-weighted mean over the arrivals: pieces
// at different wavelengths legitimately carry different GDD, the glass's at
// each. Arrivals at the same wavelength that took paths with different
// dispersion are separate pulses, and then there is no one duration.
function filteredTrainDuration(pulse, hits) {
  const pieces = hits.map(h => pulseSpectrumPiece(h, h.pulse, Math.max(0, h.power || 0)));
  if (pieces.some(piece => !piece)) return pulseDurationAfterDispersion({ ...pulse, filteredPieces: null }, 0, 0);
  // Light that phase matching shaped has a field of its own for each direction it
  // left the crystal in.
  if (hits.some(h => h.pulse?.fieldSignChanges)) {
    hits.forEach((h, i) => { pieces[i] = { ...pieces[i], field: h.pulse?.matchedAt ?? 'plain', signChanges: h.pulse?.fieldSignChanges || [] }; });
  }
  const weight = hits.reduce((sum, h) => sum + Math.max(0, h.power || 0), 0);
  const gdd = weight > 0 ? hits.reduce((sum, h) => sum + (h.gddFs2 || 0) * Math.max(0, h.power || 0), 0) / weight : 0;
  const cNmFs = 299.792458;
  const byWavelength = new Map();
  hits.forEach((h, i) => {
    const key = Math.round(h.wl * 1e6);
    const group = byWavelength.get(key) || [];
    group.push(i);
    byWavelength.set(key, group);
  });
  for (const group of byWavelength.values()) {
    const values = group.map(i => hits[i].gddFs2 || 0);
    const spread = Math.max(...values) - Math.min(...values);
    const halfWidth = Math.max(...group.map(i => Math.PI * cNmFs * (1 / pieces[i].lo - 1 / pieces[i].hi)));
    if (spread * halfWidth * halfWidth / 2 > PATH_PHASE_TOLERANCE_RAD) {
      return { durationFs: null, available: false, model: PATHS_DISAGREE, totalGddFs2: null };
    }
  }
  // One quadratic phase stands for the whole band. Where the glass's GDD
  // differs across the band's own pieces by enough to move the phase at its
  // edge by more than half a radian, that is no longer a description of the
  // pulse -- the neglected part is higher-order dispersion -- and it declines.
  const lo = Math.min(...pieces.map(p => p.lo)), hi = Math.max(...pieces.map(p => p.hi));
  const halfBand = Math.PI * cNmFs * (1 / lo - 1 / hi);
  const deviation = Math.max(...hits.map(h => Math.abs((h.gddFs2 || 0) - gdd)));
  if (deviation * halfBand * halfBand / 2 > 0.5) {
    return { durationFs: null, available: false, model: DISPERSION_UNAVAILABLE.broadGdd, totalGddFs2: null };
  }
  return filteredPulseDuration(pulse, pieces, gdd);
}

// How long a train of pulses is where these samples of it arrive (detectorSample, with the
// path phase read in by withPathPhase), and what that was worked out from. A detector asks it
// for the light on its face, and a crystal or a specimen for each beam that reaches it.
function trainDuration(sourceHits) {
  // Every arrival's own record counts, not just the first: a filter
  // crossing part of a beam marks only the rays it touched, and which
  // half arrives first must not decide whether the train is valid. An
  // invalid record anywhere decides for the train, and records that
  // disagree about phase or duration make it unavailable too.
  const records = [...new Set(sourceHits.map(h => h.pulse))];
  // A filtered record is not invalid: its duration is worked out from the
  // spectrum that arrives. One that is unavailable for another reason
  // still decides for the train.
  const invalidRecord = records.find(r => r.fieldIssue || r.durationUnknown || r.etalonComb);
  const filteredRecord = invalidRecord ? null : records.find(r => r.spectrumReshaped);
  const provenance = r => [r.transformLimited === true, r.spectralPhase || '', r.inputChirp || '',
    r.pulseWidthFs, r.bandwidthNm, r.pulseShape || 'gauss'].join('|');
  const recordsDisagree = !invalidRecord && new Set(records.map(provenance)).size > 1;
  const p = invalidRecord || filteredRecord || sourceHits[0].pulse;
  // (Generated light past a beam displacer is read at its own centre, not
  // at that of the pulse whose record it carries.)
  const centerWavelength = p.fieldIssue === CRYSTAL_GENERATED_ISSUE
    ? sourceHits.reduce((sum, h) => sum + h.wl * Math.max(0, h.power || 0), 0) / sourceHits.reduce((sum, h) => sum + Math.max(0, h.power || 0), 0)
    : Number.isFinite(p.centerWavelengthNm)
      ? p.centerWavelengthNm : sourceHits[0].wl;
  const nearestDistance = Math.min(...sourceHits.map(h => Math.abs(h.wl - centerWavelength)));
  const centerHits = sourceHits.filter(h => Math.abs(Math.abs(h.wl - centerWavelength) - nearestDistance) < 1e-7);
  const weight = centerHits.reduce((sum, h) => sum + Math.max(0, h.power || 0), 0);
  const weighted = key => weight > 0
    ? centerHits.reduce((sum, h) => sum + h[key] * Math.max(0, h.power || 0), 0) / weight
    : centerHits[0]?.[key] || 0;
  const gddFs2 = weighted('gddFs2');
  // The colour a cross-correlation mixes is the one that ARRIVES. Source
  // metadata survives wavelength conversion unchanged -- an SHG crystal
  // rewrites ray.wl but not pulse.centerWavelengthNm -- so a sum-frequency
  // readout built on it would name the emitters' colours rather than the
  // light actually incident on the face.
  const arrivingWeight = sourceHits.reduce((sum, h) => sum + Math.max(0, h.power || 0), 0);
  const arrivingCenterNm = arrivingWeight > 0
    ? sourceHits.reduce((sum, h) => sum + h.wl * Math.max(0, h.power || 0), 0) / arrivingWeight
    : sourceHits[0]?.wl;
  const groupDelayDifferenceFs = weighted('groupDelayDifferenceFs');
  // A sampled envelope answers for itself, at this detector's GDD. When
  // it cannot -- several temporal paths, or a field that no longer fits
  // its window -- the train is unavailable: the analytic model is never
  // asked to stand in for a field that failed.
  const fieldIssue = p.field ? (p.fieldIssue
    || (sourceHits.some(h => h.pulse.field !== p.field || Math.abs(h.gddFs2 - gddFs2) > 1e-6)
      ? 'Multiple temporal paths reach this sensor; their combined envelope is not modeled.' : null)) : null;
  const rawEnvelope = p.field && !fieldIssue ? fieldMetrics(p.field, gddFs2) : null;
  const envelopeScale = p.fieldReferencePower > 0
    ? sourceHits.reduce((sum, h) => sum + Math.max(0, h.power || 0), 0) / p.fieldReferencePower : 1;
  const envelope = rawEnvelope ? {
    ...rawEnvelope, energyJ: rawEnvelope.energyJ * envelopeScale, peakPowerW: rawEnvelope.peakPowerW * envelopeScale,
  } : null;
  // Every centre-wavelength arrival is a path this train took; the model
  // answers only when those paths agree on one duration.
  let duration = p.field
    ? (envelope
      ? { durationFs: envelope.fwhmFs, available: true, model: 'Sampled envelope · argon capillary' }
      : { durationFs: null, available: false, model: fieldIssue || 'Pulse exceeds the numerical time window.' })
    : filteredRecord ? filteredTrainDuration(p, sourceHits)
      : pulseDurationAcrossPaths(p, centerHits.map(h => ({
        gddFs2: h.gddFs2, groupDelayDifferenceFs: h.groupDelayDifferenceFs || 0, weight: h.power,
      })));
  // The duration if the total GDD were shifted by `shift`. A GDD shift δ
  // also moves the band edges' group-delay spread by δ(ω_red − ω_blue),
  // which is what the flat-band model times. For the analytic models
  // (Gaussian, sech², flat band) the duration depends only on how far the
  // total GDD (or, flat-band, the spread) is from zero, so over a range of
  // shifts its extremes lie at the two ends or where that crosses zero:
  // those, and the reading itself, are what `durationsAcross` returns. A
  // filtered spectrum's transform has no such property -- its width can
  // peak inside the range -- and a sampled field has none either, so for
  // those it returns NaN and the caller declines.
  const spreadPerFs2 = gddGroupDelayDifferenceFs(1, p.spectrumLoNm, p.spectrumHiNm) || 0;
  const durationAt = shift => {
    const result = pulseDurationAcrossPaths(p, centerHits.map(h => ({
      gddFs2: h.gddFs2 + shift, groupDelayDifferenceFs: (h.groupDelayDifferenceFs || 0) + shift * spreadPerFs2, weight: h.power,
    })));
    return result?.available === false ? null : result?.durationFs;
  };
  const durationsAcross = (from, to) => {
    if (filteredRecord || p.field) return [NaN];
    const shifts = [from, to,
      ...(Number.isFinite(duration.totalGddFs2) ? [-duration.totalGddFs2] : []),
      ...(Number.isFinite(duration.groupDelayDifferenceFs) && spreadPerFs2 ? [-duration.groupDelayDifferenceFs / spreadPerFs2] : []),
    ].filter(shift => shift >= from && shift <= to);
    return [duration.durationFs, ...shifts.map(durationAt)];
  };
  const holdsAcross = (from, to, tolerance) => {
    const durations = durationsAcross(from, to);
    return durations.every(Number.isFinite)
      && Math.max(...durations) - Math.min(...durations) <= tolerance * duration.durationFs;
  };
  // GDD from the ray paths that rounding leaves uncertain: the duration
  // stands only if it holds across the whole range.
  const gddUncertaintyFs2 = Math.max(0, ...sourceHits.map(h => h.pathGddUncertaintyFs2 || 0));
  if (gddUncertaintyFs2 > 0 && duration?.available !== false
      && !holdsAcross(-gddUncertaintyFs2, gddUncertaintyFs2, PATH_PHASE_DURATION_TOLERANCE)) {
    duration = { durationFs: null, available: false, model: pathPhaseUncertain(gddUncertaintyFs2) };
  }
  // A prism or grating fans the pulse into wavelength samples, and an
  // aperture can then catch only some of them. The duration model assumes
  // the whole band arrives, so where the arriving cells leave part of it
  // uncovered it declines -- after any earlier reason to decline.
  if (duration?.available !== false && recordsDisagree) {
    duration = { durationFs: null, available: false, model: DISPERSION_UNAVAILABLE.recordsDiffer };
  }
  if (duration?.available !== false && !filteredRecord && !fannedBandCovered(p, sourceHits)) {
    duration = { durationFs: null, available: false, model: DISPERSION_UNAVAILABLE.partialFan };
  }
  const colourSpread = mergeColourSpreads(sourceHits.map(h => h.colourSpread));
  // Colours still diverging: the duration depends on where it is read.
  // It stands only if it moves by under 1 % anywhere over the next metre,
  // where angular dispersion adds up to `angularFs2` of GDD (analytic
  // models; a filtered or sampled pulse declines). Where landing places
  // alone show it (no path phase fitted), there is no such GDD to weigh,
  // so any such family declines, whatever the fitted ones say.
  const angularFs2 = Math.min(0, ...sourceHits.map(h => h.pathPhaseAngularFs2 ?? 0));
  let angularNote = null;
  if (duration?.available !== false && sourceHits.some(h => h.colourSpread?.parallel === false && !h.pathPhaseAngular)) {
    duration = { durationFs: null, available: false, model: COLOURS_DIVERGE };
  } else if (duration?.available !== false && sourceHits.some(h => h.pathPhaseAngular)) {
    if (!holdsAcross(angularFs2, 0, PATH_PHASE_ANGULAR_TOLERANCE)) {
      duration = { durationFs: null, available: false, model: PATH_PHASE_ANGULAR };
    } else {
      angularNote = 'on the central ray: the colours leave at slightly different angles, which changes this duration by under 1 % over the next metre';
    }
  }
  // Say where the GDD came from, and that it is the central ray's when
  // the colours arrive side by side.
  const pathNotes = [...new Set(sourceHits.map(h => h.pathPhaseNote).filter(Boolean))];
  const pathNote = angularNote ? `GDD from the ray paths, ${angularNote}`
    : pathNotes.find(note => note !== 'GDD from the ray paths') || pathNotes[0];
  if (pathNote && duration && duration.available !== false) {
    duration = { ...duration, model: duration.model ? `${duration.model} · ${pathNote}` : pathNote };
  }
  return { record: p, gddFs2, groupDelayDifferenceFs, gddUncertaintyFs2, colourSpread, envelope, duration, centerWavelength, arrivingCenterNm };
}

// Qualitative measurement at a one-sided detector face. Scalar detectors use
// relative ray weight; supported broadband fields integrate the aperture
// for every detector, and cameras also resolve their final pixel profile.
// Neither is calibrated optical power.
export function detectorReading(elementId) {
  const hits = detectorHits.get(elementId) || [];
  const nearMisses = (detectorMisses.get(elementId) || [])
    .filter(hit => Number.isFinite(hit.power) && hit.power > 1e-12);
  if (!hits.length && !nearMisses.length) return null;
  // A fully blocked pulse can still geometrically reach the detector. It must
  // not contaminate spectrum, polarization, spot, timing, or source counts.
  const activeHits = hits.filter(h => Number.isFinite(h.power) && h.power > 1e-12);
  const groupedDarkHits = hits.filter(h => h.fieldGroupCount > 1 && h.phaseValid);
  const descriptor = activeHits[0] || groupedDarkHits[0] || nearMisses[0];
  const detectorType = descriptor?.detectorType || 'Detector';
  const readoutKind = descriptor?.readoutKind || 'detector';
  const raySignal = activeHits.reduce((sum, h) => sum + Math.max(0, h.power), 0);
  const reconstructBroadband = [...hits, ...nearMisses].some(h => h.spectralSource && h.phaseValid);
  if (readoutKind !== 'camera' && !reconstructBroadband && raySignal <= 1e-12 && !groupedDarkHits.some(h => h.spectralSource)) return null;
  const cameraHits = readoutKind === 'camera' || reconstructBroadband
    ? [...(activeHits.length ? activeHits : groupedDarkHits), ...nearMisses]
    : activeHits.length ? activeHits : groupedDarkHits;
  if (!cameraHits.length) return null;
  const metadataPower = cameraHits.reduce((sum, hit) => sum + Math.max(0, hit.power), 0);
  let wavelength = cameraHits.reduce((sum, h) => sum + h.wl * h.power, 0) / metadataPower;
  // `bw` is a width about `wl`, which is right for a Gaussian laser line or a
  // flat continuum but not for a line spectrum: a lamp's lines are not
  // centred on its brightest one, so mercury would report 111-760 nm instead
  // of the 365-1014 nm it actually emits. A line spectrum states its own
  // extent, so use that.
  const hitBand = h => (h.spec?.kind === 'lines'
    ? spectrumSupport(h.spec)
    : [h.wl - h.bw / 2, h.wl + h.bw / 2]);
  let bandMin = Math.min(...cameraHits.map(h => hitBand(h)[0]));
  let bandMax = Math.max(...cameraHits.map(h => hitBand(h)[1]));
  const us = activeHits.map(h => h.u);
  const aperture = Math.max(...cameraHits.map(h => h.aperture || 0));
  let spotSpan = us.length ? aperture * (Math.max(...us) - Math.min(...us)) : 0;
  let color = mixedWavelengthColor(cameraHits);
  let spectrum = detectorSpectrum(cameraHits);
  let dark = false;
  let signal = raySignal, outputSignal = signal, saturated = false, profile = null, profileColors = null, centroid = null;
  let depositedProfile = null, depositedSignal = raySignal, profileMode = null, coherentPaths = 0, interference = null;
  let cameraResult = null;
  // How much of each originating source's own emitted power arrived here.
  // Every source launches rays summing to 1, and each interaction scales that
  // weight by what it actually transmits, so this fraction already carries the
  // whole source-to-detector efficiency chain -- split ratios, filter
  // transmission, clipped apertures, chopper duty, conversion efficiency.
  // Attribution is by originId, so a specimen's fluorescence is still charged
  // to the laser that pumped it rather than to the specimen, and light mixed
  // from two lasers to both (`paidBy`).
  const sourceFractions = fractionsBySource(activeHits.map(hit => [hit, Math.max(0, hit.power)]));
  let snr = null, darkOutput = null, gain = null;
  if (readoutKind === 'camera' || reconstructBroadband) {
    const count = readoutKind === 'camera' ? Math.min(64, Math.max(8, Math.round(descriptor.pixels || 16))) : 1;
    const camera = cameraProfileFromHits(cameraHits, count, aperture, {
      interference: descriptor.interference !== false,
    });
    cameraResult = camera;
    profile = camera.profile;
    depositedProfile = camera.depositedProfile;
    depositedSignal = camera.depositedSignal;
    profileColors = camera.profileColors;
    centroid = camera.centroid;
    profileMode = camera.profileMode;
    coherentPaths = camera.coherentPaths;
    interference = camera.interference;
    const upstreamGroupCount = Math.max(1, ...hits.map(hit => hit.fieldGroupCount || 1));
    if (upstreamGroupCount > 1 && profileMode !== 'coherent') {
      profileMode = 'coherent';
      coherentPaths = upstreamGroupCount;
      interference = {
        ...interference,
        applied: true,
        coherentSources: 1,
        pathCount: upstreamGroupCount,
        reason: 'fields were grouped at an upstream recombination surface',
      };
    }
    signal = profile.reduce((sum, value) => sum + value, 0);
    outputSignal = signal;
    spectrum = cameraAdjustedSpectrum(cameraHits, camera);
    dark = profileMode === 'coherent' && signal <= 1e-12;
    if (!(signal > 1e-12) && profileMode !== 'coherent') return null;
    if (dark) {
      wavelength = null;
      bandMin = null;
      bandMax = null;
      spotSpan = 0;
      color = '#5d7380';
    } else {
      const measured = spectrum.filter(sample => Number.isFinite(sample.power) && sample.power > 1e-12);
      const measuredPower = measured.reduce((sum, sample) => sum + sample.power, 0);
      if (measuredPower > 1e-12) {
        wavelength = measured.reduce((sum, sample) => sum + sample.wavelength * sample.power, 0) / measuredPower;
        bandMin = Math.min(...measured.map(sample => sample.wavelength - (sample.widthNm || 0) / 2));
        bandMax = Math.max(...measured.map(sample => sample.wavelength + (sample.widthNm || 0) / 2));
        color = mixedWavelengthColor(measured.map(sample => ({ wl: sample.wavelength, power: sample.power })));
      }
      // Physical support comes from the continuous tube reconstruction, not
      // from the number of occupied output bins. Binning therefore changes
      // resolution without changing the reported beam diameter.
      spotSpan = camera.supportSpan;
    }
  }
  if (readoutKind === 'pmt') {
    gain = Math.max(1, descriptor.gain || 1);
    const saturation = Math.max(1, descriptor.saturation || 100);
    // The dark floor is referred to the photocathode: the equivalent input
    // that would produce the same output as the tube's own dark current. It
    // is amplified by exactly the same gain as the signal, which is why the
    // ratio below does not depend on gain at all — the single most useful
    // thing a PMT model can say, and the one most often assumed otherwise.
    const darkInput = Math.max(0, Number(descriptor.darkInput) || 0);
    outputSignal = Math.min(saturation, signal * gain);
    saturated = signal * gain >= saturation;
    darkOutput = darkInput * gain;
    snr = darkInput > 0 ? signal / darkInput : Infinity;
  }
  if (cameraResult && reconstructBroadband) {
    sourceFractions.splice(0, sourceFractions.length, ...fractionsBySource(cameraResult.spectralPowers.map(entry => {
      const from = hitsOfEntry(entry, cameraHits);
      const paidBy = from.some(hit => hit.paidBy) ? paidByParts(entry.sourceId, from.map(hit => [hit, hit.power])) : null;
      return [{ originId: entry.sourceId, paidBy }, entry.power];
    })));
  }
  const polarizationHits = readoutKind === 'camera' ? cameraHits : activeHits;
  // A ray from an unpolarized source (an LED, a lamp) carries neither a
  // Stokes vector nor a polarization label: it is unpolarized light, the
  // origin of the sphere, and it still counts towards the mix. Without it an
  // LED alone gave no vector at all, and an LED beside a polarized laser read
  // "Mixed" instead of the partly polarized state the two make together.
  const UNPOLARIZED = { s1: 0, s2: 0, s3: 0 };
  // Weighed by the watts each source delivers, as the spectrum is: a hit's
  // power is a fraction of its own source, so otherwise a 3 mW LED beside a
  // 1 mW laser counted as equal and read 50 % polarized instead of 25 %.
  const stokesHits = hitsWeighedByWatts(polarizationHits
    .map(h => (h.stokes || h.pol !== undefined ? h : { ...h, stokes: UNPOLARIZED })))
    .filter(h => h.stokes);
  const numericPol = polarizationHits.filter(h => typeof h.pol === 'number').map(h => h.pol);
  let polarization = 'Unpolarized';
  // The power-weighted mean of every arriving hit's Stokes vector. This is
  // the incoherent sum the Stokes formalism is built for: two equally strong
  // orthogonal beams average to the origin of the Poincare sphere and are
  // genuinely unpolarized, which is a state a single ray cannot represent.
  // Exposed rather than kept local because the polarimeter needs the vector
  // itself, not just the sentence describing it -- deriving them separately
  // let the label and the numbers disagree on one reading.
  let normalizedStokes = null;
  const sw = stokesHits.reduce((sum, h) => sum + Math.max(0, h.power), 0);
  if (stokesHits.length && stokesHits.length === polarizationHits.length && sw > 0) {
    normalizedStokes = {
      s1: stokesHits.reduce((sum, h) => sum + h.stokes.s1 * h.power, 0) / sw,
      s2: stokesHits.reduce((sum, h) => sum + h.stokes.s2 * h.power, 0) / sw,
      s3: stokesHits.reduce((sum, h) => sum + h.stokes.s3 * h.power, 0) / sw,
    };
    polarization = polarizationDescription(normalizedStokes);
  } else if (polarizationHits.every(h => h.pol === 'c')) polarization = 'Circular';
  else if (numericPol.length === polarizationHits.length) {
    const lo = Math.min(...numericPol), hi = Math.max(...numericPol);
    polarization = hi - lo < 0.5 ? `Linear ${Math.round((lo + hi) / 2)}°` : 'Mixed linear';
  } else if (polarizationHits.some(h => h.pol !== undefined)) polarization = 'Mixed';
  if (readoutKind === 'camera' && !dark && cameraResult) {
    // The label and the vector come from the same reconstructed contributions.
    const resolved = coherentCameraPolarization(cameraResult, polarizationHits);
    polarization = resolved ? resolved.polarization : 'Not resolved for camera mix';
    if (resolved) normalizedStokes = resolved.stokes;
  }
  if (dark) {
    polarization = 'No detected field';
    // A coherently cancelled port has no field, so it has no polarization
    // state either. Leaving the vector populated would let a reading say
    // "No detected field" while still handing downstream surfaces a
    // confident DoP of 1.0 -- the same label-versus-numbers split that the
    // polarimeter's own Stokes readout was fixed for.
    normalizedStokes = null;
  }
  const pulsed = withPathPhase(activeHits.filter(h => h.pulse));
  let pulse = null;
  if (pulsed.length) {
    const delays = pulsed.map(h => h.pathDelayNs).filter(Number.isFinite);
    const first = pulsed[0].pulse;
    const hitGroups = new Map();
    for (const h of pulsed) {
      const p = h.pulse;
      const key = p.sourceId || [p.repRateMHz, p.pulseWidthFs, p.phaseNs].join(':');
      const group = hitGroups.get(key) || [];
      group.push(h);
      hitGroups.set(key, group);
    }
    const trains = [...hitGroups.values()].map(sourceHits => {
      const { record: p, gddFs2, groupDelayDifferenceFs, gddUncertaintyFs2, colourSpread, envelope, duration, centerWavelength, arrivingCenterNm } = trainDuration(sourceHits);
      return {
        repRateMHz: p.repRateMHz,
        pulseWidthFs: p.pulseWidthFs,
        ...(p.gateWidthFs ? { gateWidthFs: p.gateWidthFs } : {}),
        phaseNs: p.phaseNs,
        gates: Array.isArray(p.gates) ? p.gates.map(g => ({ ...g })) : [],
        pathDelayNs: Math.min(...sourceHits.map(h => h.pathDelayNs)),
        gddFs2,
        // Only when rounding left the paths' GDD uncertain by this much.
        ...(gddUncertaintyFs2 > 0 ? { gddUncertaintyFs2 } : {}),
        groupDelayDifferenceFs,
        stretchedPulseWidthFs: duration?.durationFs ?? null,
        dispersionModel: duration?.model ?? null,
        // Only where colours split by a prism or grating arrive.
        ...(colourSpread ? { colourSpread } : {}),
        transformLimitFs: duration?.transformLimitFs ?? null,
        inputGddFs2: duration?.inputGddFs2 ?? null,
        totalGddFs2: duration?.totalGddFs2 ?? gddFs2,
        envelope,
        fieldIssue: p.field && !envelope ? duration.model : (p.fieldIssue || null),
        // A cross-correlation is between two specific trains, so it needs each
        // one's own shape and colour rather than the aggregate's -- the whole
        // point is that the two arms differ.
        pulseShape: p.pulseShape || 'gauss',
        centerWavelengthNm: Number.isFinite(arrivingCenterNm) ? arrivingCenterNm : centerWavelength,
      };
    });
    // What a photodiode actually sums. `trains` groups by source, which is
    // what a correlator needs -- two arms, two trains -- but it keeps one
    // representative pulse per source, so branches of the same beam that are
    // gated DIFFERENTLY collapse into whichever arrived first. An AOM's
    // zeroth order is exactly that: a residual that is always present plus
    // the diffracted light handed back while the RF is off. Reported through
    // `trains` alone it looked like it switched fully off.
    //
    // So the time trace gets its own view: one entry per distinct gating,
    // each weighted by the UNGATED intensity arriving on it (the hit's own
    // `power` is already duty-averaged, which would apply the gate twice).
    // Summing these is what a detector does, and the weights are relative to
    // one source beam, so an element that passes only part of the light shows
    // up as a trace that no longer reaches full height.
    const branchGroups = new Map();
    for (const h of pulsed) {
      const gates = Array.isArray(h.pulse.gates) ? h.pulse.gates : [];
      const key = [h.pulse.sourceId || '', ...gates.map(g => [
        g.opl, g.frequencyMHz, g.duty, g.phaseNs, g.shape || 'square', g.depth ?? 1,
        g.symmetry ?? 1, g.invert ? 1 : 0, g.high ?? 1, g.low ?? 0,
      ].join(','))].join('|');
      const group = branchGroups.get(key) || { gates: gates.map(g => ({ ...g })), weight: 0 };
      // Undo the duty averaging already in `power` to recover the level this
      // branch sits at while its gates are open, still on the scale where one
      // whole source beam is 1.
      const duty = Number.isFinite(h.gateDuty) && h.gateDuty > 1e-9 ? h.gateDuty : 1;
      group.weight += Math.max(0, h.power || 0) / duty;
      branchGroups.set(key, group);
    }
    const branches = [...branchGroups.values()];
    const sources = new Set(pulsed.map(h => h.pulse.sourceId).filter(Boolean));
    const trainSettings = new Set(trains.map(p => [p.repRateMHz, p.pulseWidthFs, p.phaseNs].join(':')));
    const mixed = trainSettings.size > 1;
    const trainWeight = trains.length || 1;
    const gddFs2 = trains.reduce((sum, train) => sum + train.gddFs2, 0) / trainWeight;
    const gddValues = trains.map(train => train.gddFs2);
    // Several trains with the same settings share one readout only when they
    // also agree on a duration; otherwise the pairing of train 0's width with
    // the mean GDD would describe no pulse that actually arrives.
    const widths = trains.map(train => train.stretchedPulseWidthFs);
    const trainsAgree = trains.length === 1 || (widths.every(Number.isFinite)
      && (Math.max(...widths) - Math.min(...widths)) / Math.max(1e-9, widths[0]) <= 0.02);
    const duration = mixed ? null : trainsAgree ? trains[0]
      : { stretchedPulseWidthFs: null, dispersionModel: PATHS_DISAGREE, totalGddFs2: null };
    pulse = {
      sources: Math.max(1, sources.size),
      mixed,
      repRateMHz: mixed ? null : first.repRateMHz,
      pulseWidthFs: mixed ? null : first.pulseWidthFs,
      ...(!mixed && first.gateWidthFs ? { gateWidthFs: first.gateWidthFs } : {}),
      phaseNs: mixed ? null : first.phaseNs,
      // The autocorrelator needs the real shape to show what assuming the
      // wrong one would cost, and whether a duration is derivable at all.
      pulseShape: mixed ? null : (first.pulseShape || 'gauss'),
      transformLimited: mixed ? null : first.transformLimited === true,
      trains,
      branches,
      gddFs2,
      gddRangeFs2: [Math.min(...gddValues), Math.max(...gddValues)],
      ...(trains.some(train => train.gddUncertaintyFs2)
        ? { gddUncertaintyFs2: Math.max(...trains.map(train => train.gddUncertaintyFs2 || 0)) } : {}),
      groupDelayDifferenceFs: duration?.groupDelayDifferenceFs ?? null,
      stretchedPulseWidthFs: duration?.stretchedPulseWidthFs ?? null,
      dispersionModel: duration?.dispersionModel ?? null,
      transformLimitFs: duration?.transformLimitFs ?? null,
      inputGddFs2: duration?.inputGddFs2 ?? null,
      totalGddFs2: duration?.totalGddFs2 ?? gddFs2,
      // One reading per source, bluest first.
      ...(trains.some(train => train.colourSpread)
        ? { colourSpreads: trains.map(train => train.colourSpread).filter(Boolean).sort((x, y) => x.loNm - y.loNm || x.hiNm - y.hiNm) } : {}),
      envelope: !mixed && trains.length === 1 ? trains[0].envelope : null,
      fieldIssue: trains.find(t => t.fieldIssue)?.fieldIssue || null,
      ...(pulsed.some(h => h.pulse.interferenceUnknown) ? { interferenceUnknown: true } : {}),
      earliestPathDelayNs: delays.length ? Math.min(...delays) : 0,
      arrivalSpreadPs: delays.length ? (Math.max(...delays) - Math.min(...delays)) * 1000 : 0,
    };
  }
  if (pulse && cameraResult?.spectralSourceIds?.length) {
    pulse = { ...pulse, stretchedPulseWidthFs: null, envelope: null,
      fieldIssue: RECOMBINED_PULSE_UNAVAILABLE, dispersionModel: RECOMBINED_PULSE_UNAVAILABLE,
      interferenceUnknown: true,
      trains: pulse.trains.map(train => ({ ...train, stretchedPulseWidthFs: null,
        fieldIssue: RECOMBINED_PULSE_UNAVAILABLE, dispersionModel: RECOMBINED_PULSE_UNAVAILABLE })) };
  }
  // Caveats riding on the arriving light -- a hollow-core fiber that could
  // only continue it linearly, say. Spectrum, power and every other readout
  // of this detector describe light the model did not fully compute.
  const approximations = [...new Set(activeHits.map(h => h.approximation).filter(Boolean))];
  // Both caveats below are about the light this reading is made of: the
  // routes the aperture integrates (rays that land, or a tube bounded by
  // rays that just miss), and not a beam that only crosses the detector's
  // plane somewhere outside it.
  const readingRoutes = cameraResult
    ? cameraResult.contributingRoutes
    : [{ sourceId: null, pathKey: null, hits: activeHits }];
  if (readingRoutes.some(route => route.hits.some(h => h.pulse?.interferenceUnknown && h.pulse.gates?.length))) {
    approximations.push(GATE_AFTER_INTERFERENCE);
  }
  // Interference is only missing where two routes from one broadband source
  // meet here: a single beam has nothing to interfere with, so its unmodeled
  // carrier phase is no caveat on its power.
  const broadbandRoutes = new Map();
  for (const route of cameraResult?.contributingRoutes || []) {
    if (!route.hits.some(h => h.spectralSource)) continue;
    if (!broadbandRoutes.has(route.sourceId)) broadbandRoutes.set(route.sourceId, new Set());
    broadbandRoutes.get(route.sourceId).add(route.pathKey);
  }
  if (cameraResult?.interference?.fallbackReason && [...broadbandRoutes.values()].some(routes => routes.size > 1)) {
    approximations.push(cameraResult.interference.fallbackReason);
  }
  // Light ran past the weak-branch budget or depth limit somewhere in this
  // trace. Where it would have gone is unknown -- possibly here, from a
  // source that shows no trace in this reading at all -- so every reading
  // says it may be low.
  const weakLightIncomplete = weakLightShortfall.size > 0;
  // The beamsplitter added the powers of fields in partly overlapping
  // states, but each carried on with its own state and phase. A reading that
  // rebuilt the fields of every path it integrates (a camera with
  // interference on, a broadband source's spectral reconstruction) has
  // weighted their interference by the overlap of the two states, so the
  // caveat does not apply to it.
  if (cameraResult?.interference?.applied && !cameraResult.interference.partial) {
    const at = approximations.indexOf(POLARIZATION_NOT_COMBINED);
    if (at >= 0) approximations.splice(at, 1);
  }
  // Step P3: the two beams of a birefringent crystal's split, where both
  // reach this reading or met on the way.
  for (const note of crystalBranchNotes(activeHits.map(h => ({ stokes: h.stokes, power: h.power, crystalBranches: h.crystalBranches, history: h.crystalHistory || h.pathKey, at: h.crystalAt, band: h.crystalBand })))) {
    if (!approximations.includes(note)) approximations.push(note);
  }
  if (weakLightIncomplete) approximations.push(WEAK_LIGHT_NOTE);
  // The mixed light could have gone anywhere, as untraced weak light could.
  if (mixLeftOut.size) approximations.push(MIXING_LEFT_OUT_NOTE);
  if (mixingSameCrossingFromLastTrace()) approximations.push(MIXING_SAME_CROSSING_NOTE);
  const reading = {
    signal,
    approximations,
    ...(weakLightIncomplete ? { weakLightIncomplete: true } : {}),
    samples: readoutKind === 'camera' ? cameraHits.filter(hit => !hit.sensorMiss).length : activeHits.length,
    wavelength,
    bandMin,
    bandMax,
    polarization,
    normalizedStokes,
    spotSpan,
    color,
    spectrum,
    convergence: detectorConvergence(hitsWeighedByWatts(activeHits)),
    pulse,
    detectorType,
    readoutKind,
    outputSignal,
    saturated,
    sourceFractions,
    gain,
    darkOutput,
    snr,
    profile,
    profileScale: activeHits[0]?.profileScale === 'fit' ? 'fit' : 'absolute',
    depositedProfile,
    depositedSignal,
    profileColors,
    centroid,
    profileMode,
    coherentPaths,
    interference,
    dark,
  };
  // The propagated beam parameter (step G1): per branch, in the drawing
  // plane; its Gouy phase assumes a circular beam until G3. Where it exists,
  // the waist of a focus plane is the propagated one, not the cone estimate.
  const beam = detectorBeam(elementId);
  // Each branch's Gouy phase is the one quantity in it that assumes a
  // circular beam (until G3); it carries that scope itself (`gouyScope`)
  // rather than tagging every summary of the reading with it.
  if (beam) reading.beam = beam;
  if (reading.convergence?.atFocus) reading.convergence = focusFromBeam(reading.convergence, beam);
  // What each quantity assumes about the direction out of the drawing plane
  // (issue #313, A5).
  reading.scope = readingScope(reading);
  return reading;
}

// sample the beam nearest to (x,y): returns {wl, bw, pol, intensity} or null
// The pulse duration where a probe sits on a traced path, not where the path
// ends: a path can run on through glass or a compressor past the probe. The
// GDD and group-delay spread in force at that optical path come from the
// path's own dispersion trace, as the travelling pulse packets read them.
// When the tracer cannot state a duration it says so instead of quoting the
// source's configured width.
// The pulse record as it is DRAWN: the on-beam label and the packets use the
// whole-train spectrum where a ray carries one. Everything that computes --
// detectors, the OPA, mixing, generated light -- reads the ray's own record,
// which this never changes.
const drawnPulse = ray => (ray?.pulse && Array.isArray(ray.trainPieces) && ray.trainPieces.length
  ? { ...ray.pulse, spectrumReshaped: true, filteredPieces: ray.trainPieces } : ray?.pulse);

// The polarization on one segment of a traced path: a prism face changes it
// without starting a new path, and records from which segment on.
function segmentPolarization(path, segment) {
  const history = path.polHistory;
  if (!history) return { pol: path.pol, stokes: cloneStokes(path.stokes) };
  let state = history[0];
  for (const entry of history) if (entry.from <= segment) state = entry;
  return { pol: state.pol, stokes: cloneStokes(state.stokes) };
}

// A crystal leaves the wavelength samples of one pulse side by side, each
// with its own GDD, and a probe lands on whichever passes nearest. The
// pulse's duration is read at its centre sample, as a detector reads it
// (detectorReading's centre hits): among the samples of the same beam
// (sampledBeamKey) from one emission (a laser's, or one fiber's relaunch of
// it) on the same segment, however far apart they left the crystal. A lens
// then turns them by a little each; an angle past SAME_WAY_COS is another port
// of a splitter. Colours turned apart by angle are told by coloursApart.
const SAME_WAY_COS = Math.cos(0.2);
function pulseSamples(path, segment) {
  // (A fiber's relaunch is still the pulse its record describes; generated
  // light is not.)
  if (!path.crystalBranches?.length || !(path.spectralCount > 1) || path.pulseBorrowed) return [path];
  const key = sampledBeamKey(path, segment), emission = emissionOfPath.get(path);
  const along = p => norm(sub(p.pts[segment + 1], p.pts[segment]));
  const d = along(path);
  return lastPaths.filter(other => other.pts.length > segment + 1 && emissionOfPath.get(other) === emission
    && sampledBeamKey(other, segment) === key && dot(d, along(other)) > SAME_WAY_COS);
}
// Whether a path's colours have been turned apart by a segment.
const coloursApart = (path, segment) => (path.pathPhase?.apart || path.sampleTurnRadPerNm > FANNED_RAD_PER_NM)
  && segment >= (path.fannedFromSegment ?? 0);
// A path's GDD and group-delay spread at a point of one of its segments.
function dispersionAt(path, segment, along) {
  const a = path.opls?.[segment], b = path.opls?.[segment + 1];
  const opl = Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * along : path.opl;
  return {
    gdd: path.gddTrace ? traceValueAt(path.gddTrace, opl, 'gdd') : (path.gdd || 0),
    spread: path.groupDelayDifferenceTrace
      ? traceValueAt(path.groupDelayDifferenceTrace, opl, 'value') : (path.groupDelayDifferenceFs || 0),
  };
}

// Light behind a crystal is judged with every sample of its pulse, wherever
// they left the face (pulseSamples); other samples with those that travel
// together at the probe (`parts`, see sampledBeam).
function probePulseDuration(path, segment, along, parts = null) {
  const samples = pulseSamples(path, segment);
  const centre = path.pulse?.centerWavelengthNm;
  if (samples.length < 2 || !Number.isFinite(centre)) return pulseDurationOf(path, segment, along, parts);
  return pulseDurationOf(samples.reduce((best, p) => (Math.abs(p.wl - centre) < Math.abs(best.wl - centre) ? p : best)), segment, along,
    samples.map(ray => ({ ray, segment, along, power: ray.segmentPowers?.[segment] ?? ray.power })));
}
// `parts`: the wavelength samples read as one beam with this path, judged
// together as a detector judges what lands on it: every record has to have a
// duration, a band cut by a filter is timed from all its pieces, and an uncut
// one has to be all there.
function pulseDurationOf(path, segment, along, parts) {
  // One sample of a fanned pulse is one colour; the pulse it belongs to is
  // read where its colours arrive together. Samples that never separated (a
  // window at normal incidence) still carry the pulse's glass GDD.
  if (coloursApart(path, segment)) {
    return { durationFs: null, issue: PATH_PHASE_PROBE_NOTE };
  }
  const pulse = drawnPulse(path);
  if (pulse.fieldIssue) return { durationFs: null, issue: pulse.fieldIssue };
  const { gdd, spread } = dispersionAt(path, segment, along);
  // A lone slice of a band is judged the same way, and so is a line made from
  // a filtered pulse.
  if (!parts && (sampleCell(path) || (path.pulse?.spectrumReshaped && !(path.bw > 0)))) parts = [{ ray: path, segment, along, power: path.segmentPowers?.[segment] ?? path.power ?? 1 }];
  // Each colour counts by what a modulator passes of it, as on a detector.
  const passing = parts?.map(part => ({ ...part, power: averagePower(part) })).filter(part => part.power > 0);
  if (passing?.length) parts = passing;
  if (parts?.length) {
    const invalid = parts.find(({ ray }) => ray.pulse?.fieldIssue || ray.pulse?.durationUnknown || ray.pulse?.etalonComb);
    const cut = parts.some(({ ray }) => ray.pulse?.spectrumReshaped);
    if (!invalid && cut) {
      const read = filteredTrainDuration({ ...path.pulse, spectrumReshaped: true },
        parts.map(part => ({ ...part.ray, power: part.power, gddFs2: dispersionAt(part.ray, part.segment, part.along ?? along).gdd })));
      return read?.available !== false && read?.durationFs > 0 ? { durationFs: read.durationFs, issue: null }
        : { durationFs: null, issue: read?.model || 'Pulse duration unavailable' };
    }
    if (invalid && invalid.ray !== path) return pulseDurationOf(invalid.ray, invalid.segment, invalid.along ?? along, [invalid]);
    if (!invalid && !fannedBandCovered(path.pulse, parts.map(part => part.ray))) {
      return { durationFs: null, issue: DISPERSION_UNAVAILABLE.partialFan };
    }
  }
  if (pulse.field) {
    const fwhm = fieldMetrics(pulse.field, gdd)?.fwhmFs;
    return Number.isFinite(fwhm) && fwhm > 0
      ? { durationFs: fwhm, issue: null }
      : { durationFs: null, issue: DISPERSION_UNAVAILABLE.sampled };
  }
  // The samples nearest the record's centre time the pulse, as on a detector.
  // Of a line several samples make they are all of them, and the duration
  // holds where their dispersion agrees.
  const offCentre = ({ ray }) => Math.abs(ray.wl - (Number.isFinite(pulse.centerWavelengthNm) ? pulse.centerWavelengthNm : path.wl));
  const nearest = parts?.length ? Math.min(...parts.map(offCentre)) : 0;
  const centre = (parts || []).filter(part => Math.abs(offCentre(part) - nearest) < 1e-7);
  const derived = centre.length ? pulseDurationAcrossPaths(pulse, centre.map(part => {
    const at = dispersionAt(part.ray, part.segment, part.along ?? along);
    return { gddFs2: at.gdd, groupDelayDifferenceFs: at.spread, weight: part.power };
  })) : pulseDurationAfterDispersion(pulse, gdd, spread);
  if (derived?.available !== false && derived?.durationFs > 0) return { durationFs: derived.durationFs, issue: null };
  return { durationFs: null, issue: derived?.model || 'Pulse duration unavailable' };
}

// Dispersive glass carries a broadband beam on as wavelength samples, so that
// each refracts by its own index. While they travel together they are still
// one beam, and a probe reads them as one. What samples of one beam share on a
// segment: the sampling ray they come from, the optics met -- not the names of the
// ports, which can tell a sample a filter cut from one it passed whole -- and any modulation, by its settings: where each
// wavelength met it, in optical path, and what it made of its polarization
// differ from sample to sample. Null for light that is no sample.
const modulationKey = m => [m.frequencyMHz, m.duty, m.phaseNs, m.shape || '', m.depth ?? null, m.symmetry ?? null, Boolean(m.invert)];
// Light an element generated (a harmonic beside its pump) is a beam of its
// own, and so is each of the two a birefringent crystal splits light into. A
// crystal samples a band as glass does, but follows no path phase: its samples
// are one split by the light and the wave they came from.
function sampleFamily(path) {
  if (path.pathPhase?.family) return path.pathPhase.family;
  const branch = path.spectralCount > 1 ? path.crystalBranches?.at(-1) : null;
  return branch ? `${branch.split}|${branch.branch}` : null;
}
function sampledBeamKey(path, segment) {
  if (!sampleFamily(path) || path.bw > 0) return null;
  const optics = String(path.segmentHistories?.[segment] ?? path.sig ?? '').split('/').filter(step => step.includes(':'));
  return JSON.stringify([path.originId || null, path.sourceId || null, path.pulse?.sourceId || null, photonKey(path), path.pulseBorrowed === true,
    (path.crystalBranches || []).map(b => `${b.crystal}|${b.branch}`), path.sample ?? null, optics, path.polMod ? modulationKey(path.polMod) : null, (path.pulse?.gates || []).map(modulationKey)]);
}
// Entries ({ ray, segment, power }) near a point, with the samples that travel
// together gathered: a list of lists. Whether they do is seen in the light
// itself, whatever the optics on the way: the same direction, within the
// angular dispersion below which the tracer keeps colours together
// (FANNED_RAD_PER_NM), and the same place across the beam. Samples cut in
// one piece of glass are one split (a family); two splits are one beam where
// they hold different parts of the spectrum, as the two sides of a notch met
// before the glass do. Two arms of one pulse hold the same.
// (A window at 45° sets the colours of a femtosecond pulse some 0.01 mm apart,
// a compressor's middle some millimetres.)
const SAMPLES_TOGETHER_MM = 0.1;
const travelTogether = (d1, d2, wl1, wl2) => Math.abs(Math.atan2(cross(d1, d2), dot(d1, d2)))
  <= Math.max(PATH_PHASE_ANGLE_RAD, FANNED_RAD_PER_NM * Math.abs(wl1 - wl2));
function gatherSamples(entries, point) {
  const alone = [], sampled = new Map();
  for (const entry of entries) {
    const key = sampledBeamKey(entry.ray, entry.segment);
    if (!key) { alone.push([entry]); continue; }
    if (!sampled.has(key)) sampled.set(key, []);
    const a = entry.ray.pts[entry.segment], b = entry.ray.pts[entry.segment + 1], d = norm(sub(b, a));
    sampled.get(key).push({ entry, d, offset: cross(sub(point, a), d) });
  }
  for (let left of sampled.values()) {
    while (left.length) {
      const strongest = left.reduce((best, item) => (item.entry.power > best.entry.power ? item : best));
      const together = item => travelTogether(strongest.d, item.d, strongest.entry.ray.wl, item.entry.ray.wl)
        && Math.abs(item.offset - strongest.offset) <= SAMPLES_TOGETHER_MM;
      const near = left.filter(together), familyOf = item => sampleFamily(item.entry.ray);
      const chosen = near.filter(item => familyOf(item) === familyOf(strongest));
      for (const family of new Set(near.map(familyOf))) {
        const others = near.filter(item => familyOf(item) === family), cells = others.map(item => sampleCell(item.entry.ray));
        if (family === familyOf(strongest) || cells.some(cell => !cell)) continue;
        const apart = chosen.every(item => {
          const own = sampleCell(item.entry.ray);
          return own && cells.every(cell => Math.min(own[1], cell[1]) - Math.max(own[0], cell[0]) <= 1e-6 * (cell[1] - cell[0]));
        });
        if (apart) chosen.push(...others);
      }
      alone.push(chosen.map(item => item.entry));
      left = left.filter(item => !chosen.includes(item));
    }
  }
  return alone;
}
// The spectrum samples of one beam make up together, each { ray, power }: the
// one they were cut from where every part of it arrives in proportion, its
// lines for a lamp, and otherwise what each sample's cell holds of it.
// It is tabulated on an even grid fine enough for its narrowest cell or gap,
// up to the longest table; a gap narrower than that still leaves its mark.
const SAMPLED_SPECTRUM_POINTS = 257, SAMPLED_SPECTRUM_MAX_POINTS = 4097;
const SAMPLED_SPECTRUM_TOLERANCE = 1e-3;
function sampledSpectrum(parts) {
  const cells = parts.map(({ ray, power }) => ({ ray, power, cell: sampleCell(ray) })).sort((a, b) => a.ray.wl - b.ray.wl);
  if (cells.some(c => !c.cell)) {
    // Every sample of a pump can make the same fixed line: it is one line.
    const lines = new Map();
    for (const { ray, power } of cells) lines.set(ray.wl, (lines.get(ray.wl) || 0) + power);
    return lineSpectrum([...lines].map(([nm, w]) => ({ nm, w })));
  }
  // Each cell by its own profile: an isolator reshapes every one differently.
  const shape = cells[0].ray.sliceSpec || null, shapeKey = spectrumKey(shape);
  const common = cells.every(c => c.ray.sliceSpec === shape || spectrumKey(c.ray.sliceSpec || null) === shapeKey);
  for (const c of cells) {
    const own = c.ray.sliceSpec, [a, b] = c.cell;
    c.weight = nm => (own ? Math.max(0, spectrumWeight(own, nm)) : 1);
    let sum = 0;
    for (let i = 0; i < 64; i++) sum += c.weight(a + (b - a) * (i + 0.5) / 64);
    c.level = sum > 0 ? c.power / (sum * (b - a) / 64) : 0;
  }
  const lo = cells[0].cell[0], hi = Math.max(...cells.map(c => c.cell[1]));
  const near = 1e-6 * (hi - lo), top = Math.max(...cells.map(c => c.level));
  const whole = common && cells.every((c, i) => Math.abs(c.level - top) <= SAMPLED_SPECTRUM_TOLERANCE * top
    && (i === 0 || Math.abs(c.cell[0] - cells[i - 1].cell[1]) <= near));
  if (whole && !shape) return flatSpectrum(lo, hi);
  if (whole) {
    const [from, to] = spectrumSupport(shape);
    if (Math.abs(from - lo) <= near && Math.abs(to - hi) <= near) return shape;
  }
  const gaps = [];
  let covered = cells[0].cell[1];
  for (const { cell } of cells) {
    if (cell[0] - covered > near) gaps.push([covered, cell[0]]);
    covered = Math.max(covered, cell[1]);
  }
  const detail = Math.min(...cells.map(c => c.cell[1] - c.cell[0]), ...gaps.map(([a, b]) => b - a),
    ...cells.map(({ ray: { sliceSpec: own } }) => (own?.kind === 'sampled' && own.w?.length > 1 ? 4 * (own.hi - own.lo) / (own.w.length - 1) : Infinity)));
  const steps = Math.min(SAMPLED_SPECTRUM_MAX_POINTS, Math.max(SAMPLED_SPECTRUM_POINTS, Math.ceil(4 * (hi - lo) / detail) + 1)) - 1;
  const w = Array.from({ length: steps + 1 }, (_, i) => {
    const nm = lo + (hi - lo) * i / steps;
    return Math.max(0, ...cells.filter(c => nm >= c.cell[0] - near && nm <= c.cell[1] + near).map(c => c.level * c.weight(nm)));
  });
  for (const [a, b] of gaps) w[Math.round(((a + b) / 2 - lo) / (hi - lo) * steps)] = 0;
  const peak = Math.max(...w);
  return peak > 0 ? { kind: 'sampled', lo, hi, w: w.map(v => v / peak) } : null;
}
// The samples of one beam as one reading: what a path carries on this segment
// (wavelength, spectrum, polarization, power), for all of them together.
// `parts` are { ray, segment, power, stokes, ... }; the one nearest the middle
// of the spectrum gives the rest (its pulse, its timing).
// A colour a grating has sent off by itself is a line, as detectors read it:
// its slice of the band only tells the tracer what a filter would cut.
function sampledBeam(parts) {
  if (parts.length === 1 && !Number.isFinite(parts[0].ray.spectralLo)) {
    const [{ ray, segment }] = parts;
    return { ...parts[0], parts, wl: ray.wl, bw: ray.bw || 0, spec: ray.spec || null, ...segmentPolarization(ray, segment) };
  }
  const power = parts.reduce((sum, part) => sum + part.power, 0);
  const oneLine = parts.every(part => part.ray.wl === parts[0].ray.wl && !sampleCell(part.ray));
  const spec = sampledSpectrum(parts), stats = spectrumStats(spec);
  if (!stats || !(power > 0)) return { ...parts[0], parts };
  const main = parts.reduce((best, part) => (Math.abs(part.ray.wl - stats.center) < Math.abs(best.ray.wl - stats.center) ? part : best));
  // Wavelengths can differ in state (after a Faraday element): the beam's is
  // their average in power, partly polarized.
  const states = parts.map(part => segmentPolarization(part.ray, part.segment));
  const same = states.every(state => polarizationKey(state) === polarizationKey(states[0]));
  const mean = key => parts.reduce((sum, part, i) => sum + part.power * (states[i].stokes?.[key] || 0), 0) / power;
  const stokes = same ? null : { s1: mean('s1'), s2: mean('s2'), s3: mean('s3') };
  const state = same ? segmentPolarization(main.ray, main.segment) : { stokes, pol: legacyPolarization(stokes) };
  return { ...main, parts, power, wl: stats.center, bw: oneLine ? 0 : stats.fwhm, spec: oneLine ? null : spec, ...state };
}

// A modulator can stop some wavelengths of a pulse that glass has drawn out and
// pass others. This is `beam` with the colours and the polarization of the light
// that passes, from `parts`, all its samples; its pulse and its path stay those of
// the whole pulse. A beam that is stopped altogether keeps what it was.
function passedLight(beam, parts) {
  if (!beam || !(beam.parts?.length > 1) || !parts.some(part => part.ray.pulse?.gates?.length)) return beam;
  const passed = new Map();
  for (const part of parts) {
    const power = averagePower(part);
    if (!(power > 0)) continue;
    const key = `${part.ray.wl}|${sampleCell(part.ray)}`, known = passed.get(key);
    if (known) known.power += power;
    else passed.set(key, { ...part, power });
  }
  return passed.size ? sampledBeam([...passed.values()]) : beam;
}

// Samples in different states leave an analyzer with gates of different
// levels (after a Faraday element). The time trace sums them as a detector
// does, each by its share of the beam; the beam's own gates are the middle
// sample's.
function sampledGates(ray, parts) {
  const gates = (ray.pulse.gates || []).map(g => ({ ...g }));
  if (!gates.length || !(parts?.length > 1)) return { gates };
  const total = parts.reduce((sum, part) => sum + part.power, 0);
  if (!(total > 0)) return { gates };
  return { gates, branches: parts.map(part => ({
    weight: part.power / total, gates: (part.ray.pulse?.gates || []).map(g => ({ ...g })),
  })) };
}
// The two states such a beam alternates between: each the samples' average, by
// what each sample brings while the modulator is in that state. Where nothing
// passes, by all of it.
function sampledPolMod(ray, parts) {
  const own = ray.polMod || null;
  if (!own || !(parts?.length > 1) || !parts.every(part => part.ray.polMod)) return own;
  const mean = (state, weight, high, low) => {
    // Each colour reaches the modulator at its own time.
    const during = ({ opl, frequencyMHz, phaseNs, duty }) => ({ opl, frequencyMHz, phaseNs, duty, shape: 'square', high, low });
    const passed = parts.map(({ ray: { pulse, polMod }, power }) => power * averageGateTransmission(pulse ? withGate(pulse, during(polMod)) : null));
    const shares = parts.map((part, i) => (passed.some(power => power > 0) ? passed[i] : part.power) * (part.ray.polMod[weight] ?? 1));
    const total = shares.reduce((sum, share) => sum + share, 0);
    if (!(total > 0)) return own[state];
    const of = key => parts.reduce((sum, part, i) => sum + shares[i] * (part.ray.polMod[state]?.[key] || 0), 0) / total;
    return { s1: of('s1'), s2: of('s2'), s3: of('s3') };
  };
  return { ...own, stokesHigh: mean('stokesHigh', 'weightHigh', 1, 0), stokesLow: mean('stokesLow', 'weightLow', 0, 1) };
}

export function probeAt(x, y, tol = 16) {
  let best = null, bestPath = null, bd = tol, bestSegment = 0, bestAlong = 0;
  const p = { x, y };
  for (const r of lastPaths) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const dd = distToSegment(p, r.pts[i], r.pts[i + 1]);
      const intensity = r.segmentIntensities?.[i] ?? r.intensity;
      if (dd < bd - 1e-9 || (Math.abs(dd - bd) <= 1e-9 && intensity > (best?.intensity ?? -Infinity))) {
        bd = dd;
        best = { ...r, intensity };
        bestPath = r;
        const ax = r.pts[i + 1].x - r.pts[i].x, ay = r.pts[i + 1].y - r.pts[i].y;
        const len2 = ax * ax + ay * ay;
        bestSegment = i;
        bestAlong = len2 > 0 ? Math.min(1, Math.max(0, ((x - r.pts[i].x) * ax + (y - r.pts[i].y) * ay) / len2)) : 0;
      }
    }
  }
  // A wavelength sample stands for the beam it is part of.
  const key = best && sampledBeamKey(best, bestSegment);
  let beam = null;
  if (key) {
    const near = [];
    for (const ray of [...lastPowerPaths, ...weakProbeSegments]) {
      for (let i = 0; i < ray.pts.length - 1; i++) {
        const power = Math.max(0, ray.segmentPowers?.[i] ?? ray.power ?? 0);
        if (power > 0 && distToSegment(p, ray.pts[i], ray.pts[i + 1]) <= tol && sampledBeamKey(ray, i) === key) {
          const a = ray.pts[i], v = sub(ray.pts[i + 1], a), len2 = dot(v, v);
          near.push({ ray, segment: i, power, along: len2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), v) / len2)) : 0 });
        }
      }
    }
    const parts = gatherSamples(near, p).find(list => list.some(({ ray }) => ray.sig === best.sig && ray.wl === best.wl));
    if (parts) {
      beam = sampledBeam(parts);
      best = { ...beam.ray, intensity: parts.reduce((sum, { ray, segment }) => sum + (ray.segmentIntensities?.[segment] ?? ray.intensity), 0) };
      bestSegment = beam.segment;
      const a = best.pts[bestSegment], b = best.pts[bestSegment + 1], v = sub(b, a), len2 = dot(v, v);
      bestAlong = len2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), v) / len2)) : 0;
    }
  }
  const duration = best?.pulse ? probePulseDuration(beam ? beam.ray : bestPath, bestSegment, bestAlong, beam?.parts) : null;
  const seen = passedLight(beam, beam?.parts || []);
  return best ? {
    wl: seen?.wl ?? best.wl, bw: (seen?.bw ?? best.bw) || 0, spec: (seen ? seen.spec : best.spec) || null,
    ...(seen ? { pol: seen.pol, stokes: cloneStokes(seen.stokes) } : segmentPolarization(best, bestSegment)),
    intensity: best.intensity,
    // Which source this ray came from, so the probe can quote that source's
    // configured watts, and what its train looks like here -- including any
    // gates picked up on the way, which is what the time plot draws.
    sourceId: best.sourceId || null,
    ...(best.paidBy ? { paidBy: best.paidBy } : {}),
    approximation: best.approximation || null,
    pulse: best.pulse ? {
      repRateMHz: best.pulse.repRateMHz,
      // The width the gates on the way were evaluated with. The duration at
      // this point is a separate field: dispersion after a gate must not
      // change, in hindsight, what that gate let through.
      pulseWidthFs: best.pulse.pulseWidthFs,
      ...(best.pulse.gateWidthFs ? { gateWidthFs: best.pulse.gateWidthFs } : {}),
      durationFs: duration.durationFs,
      durationIssue: duration.issue,
      ...(best.pulse.interferenceUnknown ? { interferenceUnknown: true } : {}),
      phaseNs: best.pulse.phaseNs,
      pulseShape: best.pulse.pulseShape || 'gauss',
      ...sampledGates(best, beam?.parts),
    } : null,
    // A polarization-modulated segment has no single meaningful state, so the
    // probe reports the alternation itself rather than its average.
    polMod: sampledPolMod(best, beam?.parts),
    path: probePathReading(best, bestSegment, bestAlong, beam?.parts.length > 1),
  } : null;
}

// Step T2: the optical path and group delay where a probe sits on a traced
// path, interpolated along the segment as the pulse timing is, with what
// they are measured from and why either may be missing or approximate.
// (`together`: the path stands for wavelength samples that are still one beam.)
function probePathReading(path, segment, along, together = false) {
  const at = (list, end) => {
    const a = list?.[segment], b = list?.[segment + 1];
    if (a === null || b === null) return null;
    if (Number.isFinite(a) && Number.isFinite(b)) return a + (b - a) * along;
    return Number.isFinite(end) ? end : null;
  };
  // Read at the segment: a value that becomes unknown further on (past a
  // fiber, or glass whose fit does not cover the wavelength) is still known
  // before it.
  const phaseMm = at(path.phasePaths, path.phasePathMm);
  const groupMm = at(path.groupPaths, path.groupPathMm);
  const notes = (Array.isArray(path.pathNotes) ? path.pathNotes : [])
    .filter(note => note.from <= segment).map(note => note.text);
  if ((path.loopSum || 1) > 1 + 1e-12) notes.push(PATH_NOTES.loop);
  const wl = Number.isFinite(path.pathWl) ? path.pathWl : path.wl;
  if (path.pathPhase?.fanned || (!together && path.spectralCount > 1 && Math.abs(path.wl - wl) > 0.01)) notes.push(PATH_NOTES.fanned);
  return {
    phaseMm, groupMm,
    groupDelayPs: groupMm === null ? null : groupMm / C_MM_PER_NS * 1000,
    wavelengthNm: wl,
    from: path.pathFrom || path.originId || path.sourceId || null,
    originId: path.originId || null,
    branch: `${path.routePrefix || ''}${path.branch || ''}`,
    routeAmbiguous: Boolean(path.routeAmbiguous),
    notes: path.routeAmbiguous ? [...notes, PATH_NOTES.ambiguous] : notes,
  };
}

// Every ray entering a circle of radius R around (x, y), with the power it
// carries on the segment where it enters (see probePowerAt), its modulators open.
// (`averagePower` leaves out the pulses they stop, as a detector does.)
const averagePower = ({ ray, power }) => power * averageGateTransmission(ray.pulse);
function probeEntries(x, y, R) {
  const p = { x, y };
  const inside = q => Math.hypot(q.x - x, q.y - y) <= R;
  const entries = [];
  for (const r of [...lastPowerPaths, ...weakProbeSegments]) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      if (inside(r.pts[i]) || distToSegment(p, r.pts[i], r.pts[i + 1]) > R) continue;
      // The power the ray carried on this segment, as recorded when it was
      // traced: an element further on that absorbs everything (an ND at 0)
      // must not erase what passed before it.
      const power = r.segmentPowers?.[i];
      if (power > 1e-12) entries.push({ ray: r, segment: i, power });
    }
  }
  return entries;
}

// The light crossing a circular area around (x, y), counted the way a power
// meter counts what reaches its face: every ray that enters the circle, with
// its average power where it enters, attributed to the source it originated from
// (sourceFractions, as detectorReading gives them). A ray is counted when it
// crosses into the circle, not while it is inside, so light split, reflected
// or converted within the area is not counted a second time; light emitted
// inside the area is not counted at all. Returns null when nothing enters.
// Step P3: the warnings of the beams a probe's circle takes in, each placed
// along the stretch of its segment inside the circle (two beams crossing
// anywhere in the circle meet there).
function probeCrystalNotes(x, y, entries, radius) {
  return crystalBranchNotes(entries.filter(e => e.ray.crystalBranches?.length).map(e => {
    const r = e.ray, a = r.pts[e.segment], b = r.pts[e.segment + 1];
    return {
      stokes: segmentPolarization(r, e.segment).stokes, power: e.power, crystalBranches: r.crystalBranches,
      history: `${r.crystalHistory || ''}/${r.segmentHistories?.[e.segment] ?? r.sig}`,
      at: chordInCircle(a, b, x, y, radius), band: crystalBand(r),
    };
  }));
}
// The part of the segment a→b inside the circle of radius R about (x, y),
// as { a, b }; the nearest point when it only touches.
function chordInCircle(a, b, x, y, R) {
  const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - x, fy = a.y - y;
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - R * R;
  const D = B * B - 4 * A * C;
  if (!(A > 0) || D < 0) return { x: a.x, y: a.y };
  const t0 = Math.max(0, (-B - Math.sqrt(D)) / (2 * A)), t1 = Math.min(1, (-B + Math.sqrt(D)) / (2 * A));
  const at = t => ({ x: a.x + dx * t, y: a.y + dy * t });
  return t1 >= t0 ? { a: at(t0), b: at(t1) } : at(Math.min(1, Math.max(0, -B / (2 * A))));
}

export function probePowerAt(x, y, radius) {
  const entries = probeEntries(x, y, Math.max(1e-6, Number(radius) || 0));
  if (!entries.length) return null;
  return {
    sourceFractions: fractionsBySource(entries.map(entry => [entry.ray, averagePower(entry)])), entries: entries.length,
    // Step P3: what the beams of a crystal's split leave this reading.
    crystalNotes: probeCrystalNotes(x, y, entries, Math.max(1e-6, Number(radius) || 0)),
    // As for a detector: dropped light could have crossed this circle.
    ...(weakLightShortfall.size ? { weakLightIncomplete: true } : {}),
  };
}

// A route's pulses pass the probe where its power does. Where a part of them is late they
// pass twice (arrival-split.js), as they arrive at a crystal: `opl` is when, as path for a
// pulse with the offset of `reference`.
function arrivalsAtProbe(list, reference) {
  const pathOf = e => e.opl + offsetPathMm(e.ray.pulse, reference), { pulse } = list[0].ray;
  const mean = () => [{ list, opl: list.reduce((sum, e) => sum + e.power * pathOf(e), 0) / list.reduce((sum, e) => sum + e.power, 0) }];
  // What each ray has met up to here: an optic further on says nothing about this place.
  const metOf = e => e.ray.segmentMets?.[e.segment] ?? e.ray.met;
  if (!(pulse?.repRateMHz > 0) || list.every(e => metOf(e) === metOf(list[0]))) return mean();
  // Beside a mirror some rays pass here before it and some after. It is on the way of all, and
  // so no delay of some: a ray that has passed what is next for another is compared at the
  // place where it met that. Next is what the other comes to in the same direction, with no
  // turn before it that the first ray has not made: a mirror can also send light back to an
  // optic, or round to it, which says nothing about its way out.
  const lastOf = met => met.slice(met.lastIndexOf('/') + 1), MET_ALIKE = Math.SQRT1_2;
  const metAtSegment = ({ ray }, i) => ray.segmentMets?.[i] ?? (ray.met || '');
  const directionOf = ({ ray: { pts } }, i) => (pts[i + 1] ? norm(sub(pts[i + 1], pts[i])) : null);
  const aheadOf = e => (e.ray.met || '').slice(metOf(e).length);
  const others = [...new Map(list.map(e => [aheadOf(e), e])).values()].filter(aheadOf);
  const comesNext = (other, optic, along, known) => {
    for (let i = other.segment; i < other.ray.pts.length - 1; i++) {
      const met = metAtSegment(other, i), next = metAtSegment(other, i + 1).slice(met.length).split('/').slice(1), way = directionOf(other, i), after = directionOf(other, i + 1);
      if (next.includes(optic)) return dot(way, along) > MET_ALIKE;
      if (after && dot(way, after) < MET_ALIKE && !next.every(name => known.includes(name))) return false;
    }
    return false;
  };
  const nextForAnother = e => {
    const known = metOf(e).split('/').slice(1), optic = lastOf(metOf(e));
    let into = e.segment - 1;
    while (into > 0 && metAtSegment(e, into).length === metOf(e).length) into--;
    const along = directionOf(e, into);
    return Boolean(optic && along) && others.some(other => comesNext(other, optic, along, known));
  };
  const compared = list.map(e => {
    let { segment } = e;
    while (segment > 0 && nextForAnother({ ray: e.ray, segment })) segment--;
    return segment === e.segment ? e : { ...e, segment, along: 1, opl: e.ray.opls[segment + 1] };
  });
  // A ray that comes here both before and after it is one ray still.
  const judged = compared.filter((e, i) => compared.findIndex(other => other.ray.sample === e.ray.sample) === i);
  const rays = judged.map(e => {
    const { ray: r, segment: i, along } = e, a = r.pts[i], b = r.pts[i + 1], long = Math.hypot(b.x - a.x, b.y - a.y), group = (r.opls[i + 1] - r.opls[i]) / long;
    return { place: r.sample, path: pathOf(e), weight: e.power, met: metOf(e), at: { x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along }, d: { x: (b.x - a.x) / long, y: (b.y - a.y) / long }, index: group > 0 ? group : 1 };
  });
  // How long the pulse is here, where all of its rays agree on that.
  const lengths = list.map(e => (e.ray.gddTrace !== undefined && probePulseDuration(e.ray, e.segment, e.along, e.parts)?.durationFs) || pulse.pulseWidthFs);
  const lengthFs = Math.max(...lengths) - Math.min(...lengths) > 0.01 * Math.max(...lengths) ? pulse.pulseWidthFs : Math.max(...lengths);
  const parts = splitArrivals(rays, { apartMm: lengthFs * 1e-6 * C_MM_PER_NS })?.map(part => {
    const own = new Set(part.rays.map(at => judged[at].ray.sample));
    return { list: list.filter(e => own.has(e.ray.sample)), path: part.path };
  });
  if (!parts) return mean();
  // The beam comes when it would without the delays: the mean of all that pass here.
  const lateOf = part => part.path - parts[0].path, power = list.reduce((sum, e) => sum + e.power, 0);
  const whole = parts.reduce((all, part) => part.list.reduce((sum, e) => sum + e.power * (pathOf(e) - lateOf(part)), all), 0) / power;
  return parts.map(part => ({ list: part.list, opl: whole + lateOf(part) }));
}

// The distinct beams crossing the same circle, for the probe's spectrum,
// wavelength, polarization and time views. Rays are one beam when they come
// from the same source with the same spectrum, polarization and pulse train
// -- the sampling rays of a wide beam, say. Two pulsed arms of one laser
// (a pump-probe pair split from it) are two beams when they arrive more than
// a pulse length apart, so their delay can be read. Each beam has the shape
// of a probeAt reading plus `power` (its fraction of its source's emitted
// power, averaged over the pulses its modulators pass and stop) and `arrivalNs`, when its pulses pass the centre of the circle.
// Sorted by wavelength; empty when nothing crosses.
export function probeBeamsAt(x, y, radius) {
  const crossing = probeEntries(x, y, Math.max(1e-6, Number(radius) || 0));
  const round = (v, d) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v ?? null);
  // Everything that makes two contributions look or behave differently: the
  // whole spectrum, the polarization state and its modulation, and the pulse
  // train with every setting of every gate on it (Andrea, #192).
  const specKey = spec => (spec ? JSON.stringify(spec, (k, v) => (typeof v === 'number' ? round(v, 6) : v)) : null);
  const gateKey = g => [round(g.opl, 6), round(g.frequencyMHz, 9), round(g.duty, 6), round(g.phaseNs, 9), g.shape || '',
    round(g.depth, 6), round(g.high, 6), round(g.low, 6), round(g.symmetry, 6), Boolean(g.invert)];
  const groups = new Map();
  for (const entry of crossing) {
    const r = entry.ray, i = entry.segment, a = r.pts[i], b = r.pts[i + 1];
    const ax = b.x - a.x, ay = b.y - a.y, len2 = ax * ax + ay * ay;
    const along = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * ax + (y - a.y) * ay) / len2)) : 0;
    const o0 = r.opls?.[i], o1 = r.opls?.[i + 1];
    entry.along = along;
    entry.opl = Number.isFinite(o0) && Number.isFinite(o1) ? o0 + (o1 - o0) * along : (r.opl || 0);
    Object.assign(entry, segmentPolarization(r, i), { wl: r.wl, bw: r.bw || 0, spec: r.spec || null });
  }
  // The wavelength samples of one beam are gathered into it first.
  const entries = gatherSamples(crossing, { x, y }).map(parts => (sampledBeamKey(parts[0].ray, parts[0].segment) ? sampledBeam(parts) : parts[0]));
  for (const entry of entries) {
    const r = entry.ray, { pol, stokes } = entry;
    const pulse = r.pulse;
    const key = JSON.stringify([
      r.originId || null, round(entry.wl, 3), round(entry.bw, 3), specKey(entry.spec),
      typeof pol === 'number' ? round(pol, 1) : pol ?? null,
      stokes ? [round(stokes.s1, 3), round(stokes.s2, 3), round(stokes.s3, 3)] : null,
      r.polMod ? JSON.stringify(r.polMod, (k, v) => (typeof v === 'number' ? round(v, 6) : v)) : null,
      // The offset of light made from two beams makes up for each ray's own way: such
      // light is told by those two beams, and its gates against its own offset.
      pulse ? [round(pulse.repRateMHz, 9), pairOf(r) ? pairOf(r).train : round(pulse.phaseNs || 0, 9), round(pulse.pulseWidthFs, 3), pulse.pulseShape || '',
        (pulse.gates || []).map(g => gateKey(pairOf(r) ? { ...g, phaseNs: (g.phaseNs || 0) - (pulse.phaseNs || 0) } : g))] : null,
    ]);
    const group = groups.get(key) || new Map();
    // Within one kind of light, contributions are told apart by the route
    // they took (the tracer's branch string, through fibers too): the sampling
    // rays of one beam share a route, however far apart a lens puts their path
    // lengths, while two arms of a split beam do not.
    const route = `${fullRoute(r).replace(/:w\d+(?=>|$)/g, ':w')}${pairOf(r) ? `>${pairOf(r).route}` : ''}`;
    const list = group.get(route) || [];
    list.push(entry);
    group.set(route, list);
    groups.set(key, group);
  }
  // Step P3: the two beams of a birefringent crystal's split, where both
  // cross the circle or met on the way.
  const crystalNotes = probeCrystalNotes(x, y, crossing, Math.max(1e-6, Number(radius) || 0));
  const beams = [];
  for (const group of groups.values()) {
    const reference = [...group.values()][0][0].ray.pulse;
    const routes = [...group.values()].flatMap(list => arrivalsAtProbe(list, reference)).map(({ list, opl }) => {
      const power = list.reduce((sum, e) => sum + e.power, 0);
      // Of the samples of one beam, each has its own gates.
      const average = list.reduce((sum, e) => sum + (e.parts || [e]).reduce((all, part) => all + averagePower(part), 0), 0);
      const main = list.reduce((best, e) => (e.power > best.power ? e : best));
      return { power, average, main, opl, parts: list.flatMap(e => e.parts || [e]), paidBy: paidByParts(main.ray.originId, list.map(e => [e.ray, e.power])) };
    });
    // Routes whose pulses land at the same instant within one repetition
    // period, to 1 % of a pulse duration, are one beam: arms of equal length,
    // or the round trips of a synchronously pumped cavity a whole number of
    // periods apart. Anything later is a separate beam, however small the
    // delay -- 200 fs of arm difference must stay readable. Continuous light
    // has no instant to compare: its routes are one beam.
    const pulse = routes[0].main.ray.pulse;
    // Folding by the period is exact only for a bare train. A gated train
    // delayed by one period meets its modulation at another point, so its
    // arms stay apart at any delay (Andrea, #192: two arms 12.5 ns apart
    // behind a 10 MHz AOM had the gate open on one and closed on the other).
    const periodMm = pulse?.repRateMHz > 0 && !(pulse.gates || []).length ? C_MM_PER_NS * 1000 / pulse.repRateMHz : null;
    const toleranceMm = C_MM_PER_NS * Math.max(0, pulse?.pulseWidthFs || 0) * 1e-6 * 0.01;
    const phaseOf = route => (periodMm ? ((route.opl % periodMm) + periodMm) % periodMm : pulse ? route.opl : 0);
    const clusters = [];
    for (const route of routes.sort((p, q) => phaseOf(p) - phaseOf(q))) {
      const last = clusters.at(-1);
      const apart = last ? phaseOf(route) - phaseOf(last.at(-1)) : Infinity;
      if (!pulse || (last && apart <= toleranceMm)) last ? last.push(route) : clusters.push([route]);
      else clusters.push([route]);
    }
    if (periodMm && clusters.length > 1
        && phaseOf(clusters[0][0]) + periodMm - phaseOf(clusters.at(-1).at(-1)) <= toleranceMm) {
      clusters[0].unshift(...clusters.pop());
    }
    for (const cluster of clusters) {
      const power = cluster.reduce((sum, route) => sum + route.average, 0);
      const strongest = cluster.reduce((best, route) => (route.power > best.power ? route : best));
      const { main } = strongest;
      const r = main.ray;
      const opl = strongest.opl - offsetPathMm(r.pulse, reference);
      const duration = r.pulse && r.gddTrace !== undefined ? probePulseDuration(r, main.segment, main.along, main.parts) : null;
      const propagationNs = opl / C_MM_PER_NS;
      const seen = passedLight(main, cluster.flatMap(route => route.parts));
      beams.push({
        wl: seen.wl, bw: seen.bw, spec: seen.spec, pol: seen.pol, stokes: cloneStokes(seen.stokes),
        intensity: r.segmentIntensities?.[main.segment] ?? r.intensity,
        sourceId: r.sourceId || null, originId: r.originId || null,
        paidBy: paidByParts(r.originId, cluster.map(route => [{ originId: r.originId, paidBy: route.paidBy }, route.power])),
        approximation: (r.crystalBranches?.length && crystalNotes.length
          ? [r.approximation, ...crystalNotes].filter(Boolean).join('. ') : r.approximation) || null,
        polMod: sampledPolMod(r, main.parts),
        power, oplMm: opl, routes: cluster.length,
        // When the pulses pass: the flight time to here, plus when the source
        // emitted them. The first alone is what a plot shifts a train by,
        // since the train's own record already carries its emission phase.
        propagationNs,
        arrivalNs: propagationNs + (Number.isFinite(r.pulse?.phaseNs) ? r.pulse.phaseNs : 0),
        pulse: r.pulse ? {
          repRateMHz: r.pulse.repRateMHz,
          pulseWidthFs: r.pulse.pulseWidthFs,
          ...(r.pulse.gateWidthFs ? { gateWidthFs: r.pulse.gateWidthFs } : {}),
          durationFs: duration?.durationFs ?? null,
          durationIssue: duration?.issue ?? null,
          ...(r.pulse.interferenceUnknown ? { interferenceUnknown: true } : {}),
          phaseNs: r.pulse.phaseNs,
          pulseShape: r.pulse.pulseShape || 'gauss',
          ...sampledGates(r, main.parts),
        } : null,
      });
    }
  }
  return beams.sort((p, q) => p.wl - q.wl || p.arrivalNs - q.arrivalNs);
}

// Whether the last trace left out the mixing of a crystal (MIXING_LEFT_OUT_NOTE).
export const mixingLeftOutFromLastTrace = () => mixLeftOut.size > 0;
// Whether it kept the crossings of a crystal that mixes apart (MIXING_SAME_CROSSING_NOTE).
export const mixingSameCrossingFromLastTrace = () => [...mixSameCrossing].some(id => !mixLeftOut.has(id));

// The light the last trace could not follow for want of weak-branch budget
// or at the depth limit, per originating source (fraction of its
// emitted power). Empty when every weak ray was followed to where it ends.
export function weakLightShortfallFromLastTrace() {
  return [...weakLightShortfall].map(([sourceId, fraction]) => ({ sourceId, fraction }));
}

// Every closed loop the last trace summed instead of following: which source's
// light, the loop's round-trip transmission g, and how many interactions one
// round trip takes.
export function loopClosuresFromLastTrace() {
  return loopClosures.map(loop => ({ ...loop }));
}

export function signalHitsFromLastTrace(stageId) {
  return lastSignalHits.filter(hit => hit.stageId === stageId);
}

const MAXLEN = 6000, MAX_DEPTH = 60, MIN_INT = 0.02;
// MIN_INT no longer stops a ray: it is where the drawing starts to dim, and
// what counts as a weak branch against the budget. However faint, a drawn
// beam keeps this fraction of a full-strength beam's opacity (Luca: fainter
// is invisible to a human).
const MIN_VISIBLE_FRACTION = 0.1;
// Coherent branches are amplitudes, so the ordinary ray-visibility cutoff is
// much too large: a 1%-power branch can change an 81%-power branch by 18%.
// This lower budget remains finite; crossing it disables interference for
// the whole source instead of returning a silently incomplete field sum.
const MIN_COHERENT_INT = 1e-4;
// How co-propagating mixed light is drawn: a band wide enough that no single
// wavelength stands for it has no colour of its own, so it is painted as the
// pale mix rather than as whichever wavelength happens to sit in the middle.
const MIXED_LIGHT_COLOR = '#cbd8ea';
const MIN_RETAINED_POWER_INT = 1e-12;
// The least share of what reaches it that a filter, a dichroic, a notch or
// an isolator passes on of faint light the tracer keeps on purpose (a leak):
// below it the light stops there. Other light stops below 1e-4 of what
// arrives (spectrum.js BLOCK); Luca allowed leaks down to 1e-5 or 1e-6, not
// further, so that the bench does not fill with light no one would see.
export const WEAK_LIGHT_FLOOR = 1e-6;
// How many rays one shaper hit may leave with, across all of its layers. It
// bounds a stack that multiplies rays (orders x wavelengths x speckle grains),
// and every layer sizes its own sampling to fit rather than overflowing and
// being truncated — see the shaper case in interact().
const SHAPER_RAY_CAP = 24;
const LOW_POWER_MEASUREMENT_SURFACES = new Set(['detector', 'retina', 'specimen', 'attenuate', 'fluor', 'fiberin']);

// Carrier phase is exact only through explicitly supported component
// topologies. Several unrelated elements deliberately share the generic
// `mirror` surface kind (galvos, retroreflectors and faceted OAPs), so a
// surface-kind allowlist would incorrectly turn their geometric approximation
// into a wave-optics model.
function carrierPhaseIssue(surface) {
  const type = surface.el?.type;
  if (surface.kind === 'detector') return null;
  // A retina that only absorbs ends the path like any detector; one that
  // reflects is not a coherent mirror model.
  if (surface.kind === 'retina') {
    return Number(surface.data?.refl) > 0 ? 'carrier phase is not modeled for retinal reflection' : null;
  }
  if (surface.kind === 'split' && type === 'bs') return null;
  if (surface.kind === 'delay' && type === 'delayline') return null;
  // A phase object only lengthens the optical path, without bending the
  // ray or splitting it, so the carrier phase through it stays exact.
  if (surface.kind === 'phaseplate' && type === 'phaseplate') return null;
  // A phase modulator does the same, uniformly across the beam and driven by
  // a voltage: still no bending, no splitting, so the carrier stays exact.
  if (surface.kind === 'phasemod' && type === 'phasemodulator') return null;
  if (surface.kind === 'mirror' && type === 'mirror') {
    const reflectivity = Math.min(100, Math.max(0, Number(surface.data.refl ?? 100)));
    return reflectivity >= 100
      ? null
      : 'carrier phase is not modeled for partial-mirror coatings';
  }
  return `carrier phase is not modeled through ${type || surface.kind}`;
}

function markIncompleteCoherence(ray, reason) {
  if (companionMode) return;
  if (!ray.phaseValid || !ray.coherenceId || incompleteCoherenceIds.has(ray.coherenceId)) return;
  incompleteCoherenceIds.set(ray.coherenceId, reason);
}

function invalidateIncompleteCameraFields() {
  if (!incompleteCoherenceIds.size) return;
  for (const hits of [...detectorHits.values(), ...detectorMisses.values()]) for (const hit of hits) {
    const issue = hit.coherenceId && incompleteCoherenceIds.get(hit.coherenceId);
    if (!issue) continue;
    hit.phaseValid = false;
    hit.phaseIssue = issue;
  }
}

const phaseWrap = phase => Math.atan2(Math.sin(phase), Math.cos(phase));
export const POLARIZATION_NOT_COMBINED = 'Coherent beams met at a beamsplitter in polarization states that are neither identical nor orthogonal; it added their powers, and this reading does not rebuild their partial interference';
export const POLARIZATION_ORTHOGONAL = 'Coherent beams met at a beamsplitter in orthogonal polarization states; their powers add exactly, but the polarization of their sum depends on their relative phase, which is not modelled, so the state shown is their power-weighted average';
const quantized = (value, scale) => Math.round(value * scale);

function coherentChildKey(ray, surface, child) {
  return JSON.stringify([
    surfaceInteractionKey(surface), ray.coherenceId, ray.sample, Number(ray.wl).toFixed(9),
    ray.sig, child.tag || 'w',
  ]);
}

function polarizationKey(ray) {
  // Rounded to nine decimals, with −0 written as 0: a reflection changes the
  // sign of s2 and s3, and a round-off term such as the 1e-16 in linear 90°
  // must not make two equal states look different.
  if (ray.stokes) return 's:' + [ray.stokes.s1, ray.stokes.s2, ray.stokes.s3]
    .map(value => Number.isFinite(value) ? (Math.round(value * 1e9) / 1e9 + 0).toFixed(9) : 'x').join(':');
  return Number.isFinite(ray.pol) ? `p:${Number(ray.pol).toFixed(9)}` : 'unpolarized';
}

function recordCoherentArrival(ray, hit, children, arrivals) {
  if (!arrivals || hit.surface.kind !== 'split' || hit.surface.el?.type !== 'bs'
      || !ray.coherenceId || !Number.isInteger(ray.sample) || (!ray.phaseValid && !ray.spectralSource)
      || !(ray.intensity > 0) || !(ray.power > 0)) return;
  const positionKey = `${quantized(hit.p.x, 1e6)}:${quantized(hit.p.y, 1e6)}`;
  // Fields are batched by where they meet, not by the state they arrive in:
  // a reflection changes the state (reflectPolarization), so two arms that
  // reach the splitter in different states can leave a port in the same one.
  // What leaves each port is grouped by its outgoing state below.
  const batchKey = JSON.stringify([
    surfaceInteractionKey(hit.surface), ray.coherenceId, ray.sample,
    Number(ray.wl).toFixed(9), positionKey,
  ]);
  const incomingKey = `${quantized(ray.dx, 1e8)}:${quantized(ray.dy, 1e8)}`;
  for (const child of children) {
    const intensity = child.intensity !== undefined ? child.intensity : ray.intensity;
    const power = child.power !== undefined ? child.power
      : ray.power * (child.intensity !== undefined && ray.intensity > 0
        ? child.intensity / ray.intensity : 1);
    if (!(power > 0) || !(intensity > 0)) continue;
    const outgoing = {
      stokes: 'stokes' in child ? child.stokes : ray.stokes,
      pol: 'pol' in child ? child.pol : ray.pol,
    };
    arrivals.push({
      batchKey,
      incomingKey,
      stateKey: polarizationKey(outgoing),
      stokes: outgoing.stokes || null,
      outputKey: `${quantized(child.d.x, 1e8)}:${quantized(child.d.y, 1e8)}`,
      childKey: coherentChildKey(ray, hit.surface, child),
      power,
      intensity,
      weightUnit: power / intensity,
      spectralSource: ray.spectralSource || null,
      phaseValid: ray.phaseValid,
      phaseIssue: ray.phaseIssue,
      spectralTerms: ray.spectralSource && ray.phaseValid ? spectralTermsAt(ray.spectralField, power, ray.opl,
        (ray.phaseOffset || 0) + (child.phaseShift || 0)) : null,
      outputPhase: (ray.phaseOffset || 0) + (child.phaseShift || 0),
      opl: ray.opl,
      coherenceLengthMm: ray.coherenceLengthMm || 0,
      wavelengthMm: ray.wl * 1e-6,
      phase: 2 * Math.PI * ray.opl / (ray.wl * 1e-6)
        + (Number.isFinite(ray.phaseOffset) ? ray.phaseOffset : 0)
        + (Number.isFinite(child.phaseShift) ? child.phaseShift : 0),
      fieldGroupCount: Number.isInteger(ray.fieldGroupCount) ? ray.fieldGroupCount : 1,
    });
  }
}

function extendCoherentPlan(arrivals, plan = new Map()) {
  const next = new Map(plan);
  const batches = new Map();
  for (const arrival of arrivals) {
    if (!batches.has(arrival.batchKey)) batches.set(arrival.batchKey, []);
    batches.get(arrival.batchKey).push(arrival);
  }
  for (const batch of batches.values()) {
    if (new Set(batch.map(item => item.incomingKey)).size < 2) continue;
    const outputs = new Map();
    for (const item of batch) {
      if (!outputs.has(item.outputKey)) outputs.set(item.outputKey, []);
      outputs.get(item.outputKey).push(item);
    }
    for (const port of outputs.values()) {
      if (new Set(port.map(item => item.incomingKey)).size < 2) continue;
      // Fields are combined only with fields that leave in the same state.
      // Orthogonal states add their powers exactly. States that are neither
      // identical nor orthogonal would interfere in part: here their powers
      // are added and the reading says so. Each field carries on with its own
      // state and phase, so a reading that rebuilds the fields downstream (a
      // camera, a broadband reconstruction; camera-profile.js) still weights
      // their cross term by the overlap of the two states, and drops the
      // caveat.
      const states = new Map();
      for (const item of port) {
        if (!states.has(item.stateKey)) states.set(item.stateKey, []);
        states.get(item.stateKey).push(item);
      }
      const groups = [...states.values()];
      for (const fields of groups) {
        if (new Set(fields.map(item => item.incomingKey)).size >= 2) combineCoherentFields(fields, next);
      }
      // Orthogonal states add their powers exactly, but the state of their
      // sum depends on their relative phase, which the ray's Stokes vector
      // does not carry: the reading says its polarization is an average.
      const relations = groups.flatMap((a, i) => groups.slice(i + 1).map(b =>
        polarizationRelation(a[0].stokes, b[0].stokes)));
      const note = relations.includes('partial') ? POLARIZATION_NOT_COMBINED
        : relations.includes('orthogonal') ? POLARIZATION_ORTHOGONAL : null;
      if (!note) continue;
      for (const field of port) {
        next.set(field.childKey, {
          ...(next.get(field.childKey) || { power: field.power, intensity: field.intensity,
            phaseOffset: field.outputPhase, fieldGroupCount: field.fieldGroupCount }),
          polarizationNote: note,
        });
      }
    }
  }
  return next;
}

// One group of fields that leave a splitter port in the same state, combined
// coherently.
function combineCoherentFields(fields, next) {
  if (fields.some(field => field.spectralSource)) {
    const representative = [...fields].sort((a, b) => a.childKey.localeCompare(b.childKey))[0];
    const terms = fields.flatMap(field => field.spectralTerms || []);
    const result = fields.every(field => field.phaseValid && field.spectralSource === fields[0].spectralSource)
      ? spectralFieldResult(fields[0].spectralSource, terms) : null;
    for (const field of fields) {
      if (!result) {
        next.set(field.childKey, { power: field.power, intensity: field.intensity,
          phaseOffset: field.outputPhase, fieldGroupCount: field.fieldGroupCount,
          phaseIssue: fields.some(f => !f.phaseValid && f.phaseIssue)
            ? `Broadband interference unavailable: ${fields.find(f => !f.phaseValid && f.phaseIssue).phaseIssue}; powers added without interference`
            : SPECTRAL_UNAVAILABLE, phaseValid: false });
        continue;
      }
      const keep = field === representative;
      next.set(field.childKey, {
        power: keep ? result.power : 0,
        intensity: keep ? result.power / field.weightUnit : 0,
        phaseOffset: field.outputPhase,
        fieldGroupCount: fields.reduce((sum, item) => sum + item.fieldGroupCount, 0),
        retainZeroField: keep && result.power <= 1e-12,
        coherentlySuppressed: !keep,
        spec: result.spec,
        spectralField: { source: fields[0].spectralSource, power: result.power,
          terms: terms.map(t => ({ amplitude: t.amplitude,
            opdMm: t.opdMm - field.opl, phaseRad: t.phaseRad - field.outputPhase })) },
      });
    }
    return;
  }
  const reference = fields[0].phase;
  let re = 0, im = 0;
  for (const field of fields) {
    const relative = phaseWrap(field.phase - reference);
    const amplitude = Math.sqrt(field.power);
    re += amplitude * Math.cos(relative);
    im += amplitude * Math.sin(relative);
  }
  // Fully coherent result. Its phase is what continues downstream: with
  // partial coherence the ports move toward each other, so the phase
  // matters progressively less, and at zero visibility they are equal.
  const groupedPhase = reference + Math.atan2(im, re);
  // Power is built the way partial coherence actually works, rather than
  // from the vector sum above: every field contributes its own power
  // unconditionally, and each *pair* contributes an interference term
  // scaled by how well those two fields still overlap in time. A pair
  // whose paths differ by much more than the source's coherence length
  // simply adds its power and makes no fringe. With an ideal source every
  // visibility is 1 and this reduces exactly to |sum of amplitudes|^2.
  let groupedPower = 0;
  for (const field of fields) groupedPower += Math.max(0, field.power);
  for (let i = 0; i < fields.length; i++) {
    for (let j = i + 1; j < fields.length; j++) {
      const a = fields[i], b = fields[j];
      // A pair is only as coherent as the shorter of the two envelopes.
      const lengths = [a.coherenceLengthMm, b.coherenceLengthMm].filter(value => value > 0);
      const coherenceLengthMm = lengths.length ? Math.min(...lengths) : 0;
      const visibility = fringeVisibility(a.opl - b.opl, coherenceLengthMm);
      if (visibility <= 0) continue;
      groupedPower += 2 * Math.sqrt(Math.max(0, a.power) * Math.max(0, b.power))
        * Math.cos(phaseWrap(a.phase - b.phase)) * visibility;
    }
  }
  groupedPower = Math.max(0, groupedPower);
  const representative = [...fields].sort((a, b) => a.childKey.localeCompare(b.childKey))[0];
  const fieldGroupCount = fields.reduce((sum, field) => sum + field.fieldGroupCount, 0);
  for (const field of fields) {
    const keep = field === representative;
    next.set(field.childKey, {
      power: keep ? groupedPower : 0,
      intensity: keep && field.weightUnit > 0 ? groupedPower / field.weightUnit : 0,
      phaseOffset: keep
        ? phaseWrap(groupedPhase - 2 * Math.PI * field.opl / field.wavelengthMm)
        : 0,
      fieldGroupCount,
      retainZeroField: keep && groupedPower <= 1e-12,
      coherentlySuppressed: !keep,
    });
  }
}

function coherentPlansEqual(left, right) {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    const other = right.get(key);
    if (!other || Math.abs(value.power - other.power) > 1e-12
        || Math.abs(value.intensity - other.intensity) > 1e-10
        || Math.abs(phaseWrap(value.phaseOffset - other.phaseOffset)) > 1e-10
        || value.fieldGroupCount !== other.fieldGroupCount
        || value.retainZeroField !== other.retainZeroField
        || value.coherentlySuppressed !== other.coherentlySuppressed
        || value.polarizationNote !== other.polarizationNote
        || value.phaseValid !== other.phaseValid
        || JSON.stringify(value.spectralField) !== JSON.stringify(other.spectralField)) return false;
  }
  return true;
}
const BAND_SELECTING_SURFACES = new Set(['filter', 'dichroic', 'etalon']);

// Two beams count as "different colours" for wave mixing only if they are
// resolvably apart; the same laser sampled twice must not mix with itself.
const MIXING_MIN_SEPARATION_NM = 1;
// Which photons converted light was made of: how many from each light it began
// with, a difference frequency's counted negative. The sums of a pulse with
// 1064 and with 1550 nm leave one crystal in the same train and are two beams.
// Kept on the ray, as steady light has no pulse record, with the name of the
// light it was written for: a new train starts a count of its own.
// Counts cannot tell which beams the photons came in -- two arms of one laser
// count alike -- so a sum or difference frequency also carries its two beams
// (`pair`, see mixedIdentity), and what is made from it keeps them.
const lightName = light => light.pulse?.sourceId || light.originId || light.sourceId || '';
const photonCounts = light => (light.photons && light.photons.of === lightName(light) ? light.photons.counts : { [lightName(light)]: 1 });
const pairOf = light => light.photons?.pair || null;
const photonRecord = (child, counts, pair) => ({ of: lightName(child), counts, ...(pair ? { pair } : {}) });
function photonsFrom(child, ...inputs) {
  const counts = {};
  for (const [light, times] of inputs) {
    for (const [from, n] of Object.entries(photonCounts(light))) counts[from] = (counts[from] || 0) + n * times;
  }
  return photonRecord(child, Object.fromEntries(Object.entries(counts).filter(([, n]) => n).sort(([a], [b]) => (a < b ? -1 : 1))),
    child.pair || pairOf(inputs[0][0]));
}
const photonKey = light => Object.entries(photonCounts(light)).map(([from, n]) => (n === 1 ? from : `${n}×${from}`)).join('+');
// A child's record. Light made in another way (an OPO's signal and idler, a
// fixed line, a specimen's channel) is a light of its own, named by the light
// that made it, the element and the port. A port named after a sample's own wavelength states
// its photons instead.
function childPhotons(r, c, surface) {
  if ('photons' in c) return c.photons;
  if (!('wl' in c) || !('parametricPath' in c || generatesLight(surface))) return r.photons;
  return generatedPhotons(r, { originId: r.originId, sourceId: r.sourceId, pulse: 'pulse' in c ? c.pulse : r.pulse }, surface.el?.id, c.tag);
}
function generatedPhotons(from, child, elementId, port) {
  return photonRecord(child, { [`(${photonKey(from)})›${elementId || ''}:${port ?? ''}`]: 1 }, pairOf(from));
}

// The wavelength samples dispersive glass cuts from one pulse are one pulse,
// not colours to sum with each other: its harmonic already holds the sums of
// its own frequencies. `bandKey` names the pulse and the band of it a sample
// belongs to, null for light that is no part of one. A metalens and a fiber pass
// a sample on as a bare line, which is marked as one (`bandSample`); a filter can
// split a pulse that is not sampled into parts too (`cuts`).
// What the samples of a pulse make with another beam is one light too: it
// shares its pair and its photons (`pair.sampled`, see mixedIdentity).
const isSample = ray => Boolean(ray.pulse && (pairOf(ray)?.sampled || ray.bandSample || sampleCell(ray)));
const bandKey = ray => (ray.pulse && (ray.cuts || pairOf(ray)?.named || isSample(ray)) ? bandName(ray) : null);
// The same for any light, '' where it has no pulse: a pulse that is not sampled is
// named like one that is.
function bandName(ray) {
  if (!ray.pulse) return '';
  // Mixed light is named by the two beams that made it, and by what of them did.
  const pair = pairOf(ray), light = pair ? [pair.train, pair.bands, photonKey(ray)] : [ray.pulse.sourceId || '', ray.originId || ''];
  return JSON.stringify([...light, cutBandOf(ray) || 'whole']);
}
// The part of a pulse's spectrum that filters and AOTFs left, null for an uncut
// one. A crystal hands it on to the harmonic (`cutBand` on the record), which
// may be cut again. What reshapes a pulse without cutting it, as an etalon
// does, is told by the route its samples share.
function cutBandOf(ray) {
  if (!ray.pulse) return null;
  const here = ray.cuts ? cutsName(ray.cuts) : ray.pulse.spectrumReshaped ? withoutSampleMarks(fullRoute(ray)) : null;
  return here === null ? ray.pulse.cutBand || null : [ray.pulse.cutBand, here].filter(Boolean).join('|');
}
// What has been selected from a pulse travels with its light as `cuts`, sampled
// or not: the wavelengths filters left it (`lo` to `hi`), whatever their order,
// and the AOTF channels it came through (`lines`, `windows`). `of` is the pulse they were
// cut from; light made of it starts anew, `before` holding the name so far.
const cutsName = ({ before, lo, hi, lines }) => [before, `${lo}..${hi}`, ...lines].filter(Boolean).join('|');
function cutsThrough(ray, kind, ports, child) {
  // Mixed light starts anew: what had been selected of the two is in its pair.
  if (child.photons?.pair && child.photons.pair.train !== pairOf(ray)?.train) return null;
  const had = ray.cuts || null;
  if (!ports || !ray.pulse) return had;
  const of = ray.pulse.sourceId || '', region = pulseBandRegion(ray.pulse);
  const now = had?.of === of ? had : { of, before: had ? cutsName(had) : '', lo: -Infinity, hi: Infinity, lines: [], windows: [] };
  const through = line => ({ ...now, lines: [...new Set([...now.lines, line])].sort() });
  if (kind === 'aotf') {
    // Channels outside what is left of the pulse select nothing from it.
    const band = ports.bandFor(child, { lo: Math.max(region?.lo ?? -Infinity, now.lo), hi: Math.min(region?.hi ?? Infinity, now.hi) });
    return band ? { ...through(band.name), windows: [...now.windows, band.window], lo: Math.max(band.lo, now.lo), hi: Math.min(band.hi, now.hi) } : had;
  }
  const { lo, hi, dented } = stretchThrough(ports, child, region, child.wl ?? ray.wl);
  if (lo > now.lo || hi < now.hi) return { ...now, lo: Math.max(lo, now.lo), hi: Math.min(hi, now.hi) };
  return dented ? through('dented') : had;
}
// The stretch of a pulse's spectrum, from edge to edge, that leaves by a
// child's port together with light at `wl`: neighbours that both come through
// are one stretch, `dented` where they do so unequally, and light on an edge
// belongs to the side that does.
function stretchThrough(ports, child, region, wl) {
  const shape = ports.shapeFor(child);
  const edges = [...new Set(ports.edges)].filter(edge => !region || (edge > region.lo && edge < region.hi)).sort((a, b) => a - b);
  const whole = { lo: -Infinity, hi: Infinity };
  if (!shape || !edges.length) return whole;
  const ends = [Math.min(edges[0], wl) - 1, ...edges, Math.max(edges.at(-1), wl) + 1];
  const passed = ends.slice(1).map((end, i) => shape((ends[i] + end) / 2)), open = passed.map(share => share > 0);
  let from = open.findIndex((passes, i) => passes && wl >= ends[i] && wl <= ends[i + 1]);
  if (from < 0) return whole;
  let to = from;
  while (open[from - 1]) from--;
  while (open[to + 1]) to++;
  return { lo: from ? ends[from] : -Infinity, hi: to < open.length - 1 ? ends[to + 1] : Infinity, dented: passed.slice(from, to + 1).some(share => share !== passed[from]) };
}
// The band itself, for light of one pulse that has been cut in two ways, as in
// two arms: `light` is what was cut, `has` says whether a wavelength is in it.
function bandOf(ray) {
  if (!ray.pulse) return null;
  const { sourceId = '', cutBand = '', spectrumReshaped } = ray.pulse;
  const cuts = ray.cuts?.of === sourceId ? ray.cuts : null;
  const before = cuts ? cuts.before : ray.cuts ? cutsName(ray.cuts) : spectrumReshaped ? withoutSampleMarks(fullRoute(ray)) : '';
  // The outermost samples lie right at the ends of the pulse's own band.
  const emitted = pulseBandRegion(ray.pulse), margin = emitted ? 0.1 * (emitted.hi - emitted.lo) : 0;
  const region = emitted && { lo: emitted.lo - margin, hi: emitted.hi + margin }, inside = (wl, { lo, hi }) => wl >= lo - 1e-6 && wl <= hi + 1e-6;
  const whole = region && cuts ? { lo: Math.max(region.lo, cuts.lo), hi: Math.min(region.hi, cuts.hi) } : region;
  const main = whole && inside(ray.wl, region) ? mainStretches(whole, cuts ? cuts.windows.filter(({ out }) => !out) : []) : [];
  const has = wl => main.some(stretch => inside(wl, stretch)) && !cuts?.windows.some(({ wls, half, out }) => out && wls.some(at => Math.abs(wl - at) <= half));
  return { light: JSON.stringify([...(pairOf(ray) ? [pairOf(ray).train, pairOf(ray).bands, photonKey(ray)] : [sourceId, ray.originId || '']), cutBand, before]), has, middles: main.map(({ lo, hi }) => (lo + hi) / 2).filter(has) };
}
// The stretches between `lo` and `hi` where the AOTF channels light came through
// pass, all together, at least half of their most: whatever their order, and
// also where something else took the middle of a channel away. Two channels that
// are apart can leave two such stretches.
const passedStretches = new Map();
function mainStretches({ lo, hi }, channels) {
  if (!channels.length || !(hi > lo)) return [{ lo, hi }];
  const key = [lo, hi, ...channels.map(({ wls, half }) => `${wls[0]}±${half}`).sort()].join('|');
  if (passedStretches.has(key)) return passedStretches.get(key);
  const shapes = channels.map(({ wls, half }) => aotfChannelTransmission({ wl: wls[0] }, 2 * half)), through = wl => shapes.reduce((share, shape) => share * shape(wl), 1);
  const steps = Math.min(4000, Math.max(200, Math.ceil(20 * (hi - lo) / Math.min(...channels.map(({ half }) => half)))));
  const points = Array.from({ length: steps + 1 }, (_, i) => { const wl = lo + (hi - lo) * i / steps; return { wl, share: through(wl) }; });
  // Every peak and dip itself, so that the result does not depend on where the
  // steps happen to fall.
  for (let i = 1; i < steps; i++) {
    const [before, here, after] = [points[i - 1], points[i], points[i + 1]].map(({ share }) => share);
    if (here === before && here === after) continue;
    const sign = here >= before && here >= after ? 1 : here <= before && here <= after ? -1 : 0;
    if (!sign) continue;
    let [a, b] = [points[i - 1].wl, points[i + 1].wl];
    for (let n = 0; n < 60; n++) { const c = a + (b - a) / 3, d = b - (b - a) / 3; if (sign * through(c) < sign * through(d)) a = c; else b = d; }
    points.push({ wl: (a + b) / 2, share: through((a + b) / 2) });
  }
  points.sort((a, b) => a.wl - b.wl);
  // Equal peaks differ in the last digits only.
  const half = Math.max(...points.map(({ share }) => share)) / 2 * (1 - 1e-9), stretches = [];
  const edge = (inner, outer) => {
    for (let n = 0; n < 40; n++) { const mid = (inner + outer) / 2; if (through(mid) >= half) inner = mid; else outer = mid; }
    return inner;
  };
  if (half > 0) points.forEach(({ wl, share }, i) => {
    if (share < half) return;
    if (!(points[i - 1]?.share >= half)) stretches.push({ lo: i ? edge(wl, points[i - 1].wl) : wl, hi: wl });
    stretches.at(-1).hi = points[i + 1]?.share < half ? edge(wl, points[i + 1].wl) : wl;
  });
  if (passedStretches.size >= 256) passedStretches.clear();
  passedStretches.set(key, stretches);
  return stretches;
}
// Two beams of one pulse are the same light where the band of one holds the
// other's wavelength or the middle of a stretch of it: only parts that are apart sum with each other.
const beamBands = new WeakMap();   // probe beam record -> its bandOf
const emittedPulses = new WeakMap();   // probe beam record -> its emittedPulse
// The laser of light that is still the pulse it emitted, its wavelength, and how many samples
// it was split into. Null for light that was filtered, or mixed from two beams.
function emittedPulse(ray) {
  const region = pulseBandRegion(ray.pulse);
  if (!region || cutBandOf(ray) || ray.pulse.spectrumReshaped || ray.pulseBorrowed || pairOf(ray) || !rayWithinPulseBand(ray, region)) return null;
  return { laser: ray.originId, wl: ray.pulse.centerWavelengthNm, samples: ray.spectralCount || 1 };
}
const oneBand = (a, b) => Boolean(a.bandKey && a.bandKey === b.bandKey)
  || ((a.bandKey || b.bandKey) ? overlapping(a.band || beamBands.get(a), b.band || beamBands.get(b), a.wl, b.wl) : false);
const overlapping = (a, b, wlA, wlB) => Boolean(a && b && a.light === b.light && (a.has(wlB) || b.has(wlA) || b.middles.some(a.has) || a.middles.some(b.has)));
const mixes = (a, b) => Math.abs(a.wl - b.wl) >= MIXING_MIN_SEPARATION_NM && !oneBand(a, b);

// Incoherent emission (fluorescence, its multiphoton cousins, spontaneous
// Raman) is isotropic, but a microscope only ever collects the small solid
// angle its optics subtend — which sits on the beam axis, forward and back.
// Sampling that emission uniformly spends nearly every ray on directions no
// optic will ever see. These rays are instead drawn from a distribution
// denser along the axis, each still carrying an equal share of the power, so
// the total is unchanged and the directions that can actually be captured
// are the ones sampled finely. The glow is still drawn all the way round.
const AXIS_BIAS = 5;
// How far the drawn glow reaches, and how far away an optic can still
// collect it. Real collection optics sit well outside the few centimetres
// the glow is drawn over, so the two are separate numbers.
const EMISSION_GLOW_MM = 25;
// The drawing strength isotropic emission is launched with.
const EMISSION_DRAW_INT = 0.25;
const EMISSION_CAPTURE_MM = 100;

// Angles sampled with density proportional to 1 + AXIS_BIAS * cos^2 around
// `axisAngle`, by inverting that distribution's CDF. Equal-probability
// sampling means every ray still carries the same power. The offsets from
// the axis depend only on the count and bias, and every emission spot asks
// for the same few, so they are computed once.
const emissionOffsets = new Map();
function emissionAngles(count, axisAngle, bias = AXIS_BIAS) {
  const key = `${count}|${bias}`;
  if (!emissionOffsets.has(key)) emissionOffsets.set(key, emissionAngleOffsets(count, bias));
  return emissionOffsets.get(key).map(offset => axisAngle + offset);
}
function emissionAngleOffsets(count, bias) {
  const total = 2 * Math.PI * (1 + bias / 2);
  // CDF of the density, measured from the axis direction.
  const cdf = u => (u * (1 + bias / 2) + bias * Math.sin(2 * u) / 4) / total;
  const offsets = [];
  for (let i = 0; i < count; i++) {
    const target = (i + 0.5) / count;
    let lo = 0, hi = 2 * Math.PI;
    for (let step = 0; step < 40; step++) {
      const mid = (lo + hi) / 2;
      if (cdf(mid) < target) lo = mid; else hi = mid;
    }
    offsets.push((lo + hi) / 2);
  }
  return offsets;
}
// Below this the two pulses barely meet and the signal is reported as absent
// rather than as a vanishing sliver. The inspector's timing warning says so
// at the same threshold.
export const MIN_OVERLAP = 0.02;
const clampConversion = value => Math.min(MAX_CONVERSION, Math.max(0, Number(value) || 0));

// The wavelength one signal channel produces for a ray of wavelength rayWl.
// Single-beam channels scale the incident colour. Mixing channels (SFG,
// CARS) need a second, different colour present at the same spot, supplied
// by the caller as `incidentWls` — the wavelengths measured arriving at
// this specimen during the mixing probe pass in traceScene(). Returns null
// when the channel cannot produce anything for this ray, which is exactly
// what makes CARS/SFG silent under single-beam illumination.
// Stimulated Raman: a modulated beam drives gain on an unmodulated one at
// the same spot, so the modulation crosses over between colours without any
// new wavelength appearing. That is what makes SRS detectable at all — a
// photodiode on the receiving beam, read on the oscilloscope, sees a
// modulation that is only there because the specimen is Raman-active.
//
// The transferred gate copies the donor's timing verbatim (frequency, duty,
// phase and the optical path the modulation was imposed at) and swaps in a
// shallower depth, so the two trains stay phase-locked. This assumes the two
// sources are synchronous, which is what a real SRS setup arranges.
// Returns null when there is nothing to transfer.
// Record the colour and, for SRS, whatever intensity modulation this beam is
// already carrying, so the real pass afterwards can mix and transfer.
// A beam is sampled by several rays, which must not be recorded as several
// beams -- but two trains of the same colour arriving at different times are
// two beams, and collapsing them by wavelength alone would make the result
// depend on which source happened to be traced first.
// What makes two arriving rays the same beam: where they came from and what
// train they carry. Deliberately NOT the accumulated path -- a focused beam is
// sampled by rays whose paths differ across the cone, and those are one beam
// arriving, not a spread of beams to be timed against each other. What made
// them counts too: one crystal can make a colour from two pairs, only one of
// them with light of an earlier crystal, and only that part is the earlier
// crystal's own light when it returns there.
//
// At a mixing crystal (`withGates: 'settings'`) a gate is told by its settings
// alone. The way to a modulator that stands at an angle differs from ray to
// ray, and these are one beam: gateGroups holds what the gates do to each.
function probeBeamKey(ray, { withGates = true } = {}) {
  const pulse = ray.pulse, mixed = Boolean(pairOf(ray) && pulse), settings = withGates === 'settings';
  // The offset of a pulse made from two beams makes up for each ray's own way,
  // so it differs across one beam: such a pulse is told by its two beams.
  const gates = withGates ? (pulse?.gates || [])
    .map(g => (settings && g.ways ? `average|${g.settings}${mixed ? '' : `|${g.phaseNs}`}` : `${settings ? '' : `${g.opl}|`}${g.frequencyMHz}|${g.duty}|${settings && mixed ? '' : g.phaseNs}|${g.shape || ''}`)).join(';') : '*';
  return [
    ray.wl.toFixed(9), fullRoute(ray) || pulse?.sourceId || '',
    pulse?.repRateMHz ?? '', mixed ? `${pairOf(ray).train}:${pairOf(ray).route}` : pulse?.phaseNs ?? '', pulse?.pulseWidthFs ?? '', gates,
    ...(ray.parametricPath?.length ? [[...ray.parametricPath].sort().join('+')] : []),
  ].join('/');
}
// The rays of a beam that its gates treat alike, for a beam at a mixing crystal:
// their pulse, the average its gates pass (`passes`), the group's part of the
// beam (`share`), and where across the beam its rays are.
const crystalBeamRays = new WeakMap();   // probe beam record -> its rays' pulses and power
const crystalRay = (ray, weight) => ({ pulse: ray.pulse, weight, place: Number.isInteger(ray.sample) ? `${ray.sample}/${ray.sampleCount || 1}` : null });
function gateGroups(beam) {
  const rays = (beam.pulse?.gates?.length && crystalBeamRays.get(beam)) || [{ pulse: beam.pulse, weight: 1, place: null }];
  const groups = new Map(), all = rays.reduce((sum, ray) => sum + ray.weight, 0);
  for (const { pulse, weight, place } of rays) {
    const pattern = gatePattern(pulse), share = all > 0 ? weight / all : 1 / rays.length;
    let group = groups.get(pattern);
    if (!group) {
      // Rays whose gates pass nothing give nothing, so they meet nothing: also
      // where the average is sampled and only just misses an open moment.
      const { passed: passes, sure, cuts = false } = averageThroughGates(pulse);
      groups.set(pattern, group = { pattern, passes, cuts, sure: passes > 0 || sure, pulse: passes > 0 ? pulse : { ...pulse, gates: [...pulse.gates, CLOSED_GATE] }, share: 0, places: new Map() });
    }
    group.share += share;
    if (place) group.places.set(place, (group.places.get(place) || 0) + share);
  }
  return [...groups.values()];
}
const gatePattern = pulse => (pulse?.gates?.length ? JSON.stringify([pulse.phaseNs, pulse.gates.map(({ ways, singles, ...gate }) => gate)]) : '');
// How much of two beams meets, group by group; all of it adds up to 1. Beams of
// one source (`alike`) meet ray by ray, as a pulse and its own harmonic do;
// others, and what is left over, in proportion to the groups' shares.
function gateMeetings(mine, theirs, alike) {
  const met = mine.map(() => theirs.map(() => 0));
  if (alike && mine.length > 1 && theirs.length > 1) {
    const at = (groups, place) => groups.map(group => group.places.get(place) || 0), total = shares => shares.reduce((sum, x) => sum + x, 0);
    for (const place of new Set(mine.flatMap(a => [...a.places.keys()]))) {
      const a = at(mine, place), b = at(theirs, place), both = Math.min(total(a), total(b));
      if (both > 0) a.forEach((x, i) => b.forEach((y, j) => { met[i][j] += both * x / total(a) * y / total(b); }));
    }
  }
  const restA = mine.map((a, i) => Math.max(0, a.share - met[i].reduce((sum, x) => sum + x, 0)));
  const restB = theirs.map((b, j) => Math.max(0, b.share - met.reduce((sum, row) => sum + row[j], 0)));
  const rest = restB.reduce((sum, x) => sum + x, 0);
  return met.map((row, i) => row.map((x, j) => x + (rest > 1e-12 ? restA[i] * restB[j] / rest : 0)));
}
// The way light has come, also through fibers, which start a new `branch`.
// (Not for spontaneous emission: each ray of its fan has a name of its own, and
// a fiber makes one beam of those it collects. What is kept is which arrival of a pulse
// made it, as those are not one: `arrivalMarks`, the ends of the tags that say so, which no
// ID of an element can be, as its tag follows it.)
const fullRoute = light => `${light.incoherent ? arrivalMarks(light.routePrefix) : light.routePrefix || ''}${light.branch || ''}`;
const arrivalMarks = route => [...(route || '').matchAll(/(?:>:|_)(arrival\d+)(?=>|$)/g)].map(([, mark]) => `>:${mark}`).join('');
// A route without the numbers of the wavelength samples in it. A sample's mark
// can stand anywhere in a step's name: a grating's follows the order (`m1w2`),
// and an SLM names one step after all its layers (`m0m1w2m-1`). The orders and
// lenslets around it are kept, as those are ways of their own.
const withoutSampleMarks = route => route.replace(/:[^>:]*/g, step => step.replace(/w\d+/g, 'w')).replace(/(:[oe])\d+(?=>|$)/g, '$1');

// The parametric elements (OPAs, crystals) a beam has been through, merged
// from several beams without repeats: light made from two beams carries both
// histories, so it cannot be fed back into an element either one went through.
function unionPath(...paths) {
  const merged = [];
  for (const path of paths) for (const id of Array.isArray(path) ? path : []) if (id && !merged.includes(id)) merged.push(id);
  return merged;
}

// Whether a ray is its whole pulse train as it arrives: it carries a spectrum
// of its own that spans everything the train's spectrum (`trainPieces`) holds.
// A wavelength sample of a fanned-out band, or one side of a notch, is only
// part of the train -- the rest may miss the port -- and is not timed from it.
function carriesWholeTrain(ray) {
  const pieces = ray.pulse && Array.isArray(ray.trainPieces) ? ray.trainPieces : [];
  if (!pieces.length || sampleCell(ray) || !(ray.bw > 0) || !ray.spec || ray.spec.kind === 'lines') return false;
  const [lo, hi] = spectrumSupport(ray.spec);
  const tolerance = 1e-6 * Math.max(1, hi - lo);
  return Math.min(...pieces.map(p => p.lo)) >= lo - tolerance && Math.max(...pieces.map(p => p.hi)) <= hi + tolerance
    && Math.min(...pieces.map(p => p.lo)) <= lo + tolerance && Math.max(...pieces.map(p => p.hi)) >= hi - tolerance;
}

// A sum or difference frequency belongs to the two beams that made it, and
// carries them as `photons.pair`: whose light the two were (`train`), and by
// which routes they came (`route`). Its pulse record names one of the two, the
// one it is timed by, which two pairs can have in common. The wavelength is no
// part of it, so the samples of one pulse stay one train.
const pairIdentities = new WeakMap();   // probe beam record -> its lightIdentity
const beamRoutes = new WeakMap();   // probe beam record -> its wayOf
const beamBand = new WeakMap();   // probe beam record -> its heldBand
const beamRays = new WeakMap();   // probe beam record -> its raysOf
// The rays that light consists of, stage by stage: a source numbers its rays, a fiber
// sends out rays of its own (`numberedBy`), which stand for all that went into it
// (`from`), and mixed light has those of both its parents as well. Map: stage -> Set.
function raysOf(light) {
  const rays = new Map((light.from || []).map(([stage, those]) => [stage, new Set(those)]));
  (pairOf(light)?.rays || []).forEach((parent, i) => { for (const [stage, those] of parent) rays.set(`${i}~${stage}`, those); });
  const own = light.numberedBy || light.originId || '';
  return addRays(rays, new Map([[own, [Number.isInteger(light.sample) ? `${light.sample}/${light.sampleCount || 1}` : '']]]));
}
function addRays(into, more) {
  for (const [stage, those] of more) {
    const all = new Set(into.get(stage));
    for (const ray of those) all.add(ray);
    into.set(stage, all);
  }
  return into;
}
// It is made of both beams alike, in an order of their own: the shorter wavelength
// emits it, and which of the two that is can change from one sample of a pulse to
// the next. `bands` is what had been selected of the two, and `way` how they came.
function lightIdentity(light) {
  const pair = pairOf(light);
  return pairIdentities.get(light) || {
    train: pair ? [pair.train, photonKey(light)] : [light.originId || '', light.sourceId || '', light.pulse?.sourceId || ''],
    route: [withoutSampleMarks(fullRoute(light)), pair?.route || ''], band: bandName(light), sampled: isSample(light), named: bandKey(light) !== null, way: wayOf(light), held: heldBand(light), rays: raysOf(light),
  };
}
function mixedIdentity(ray, partner) {
  const both = [lightIdentity(ray), lightIdentity(partner)].map(light => [JSON.stringify([light.train, light.band, light.route]), light]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, light]) => light);
  const way = both.flatMap((light, i) => light.way.split('>').filter(Boolean).map(step => `${i}~${step}`)).join('>');
  return {
    train: shortHash(JSON.stringify(both.map(light => light.train))), route: shortHash(JSON.stringify(both.map(light => light.route))),
    bands: shortHash(JSON.stringify(both.map(light => light.band))), way: way.length > MAX_WAY_LENGTH ? shortHash(way) : way, held: both.map(light => light.held), rays: both.map(light => light.rays),
    // Whether one of the two was a sample of a band, and whether its band had a name.
    ...(both.some(light => light.sampled) ? { sampled: true } : {}), ...(both.some(light => light.named) ? { named: true } : {}),
  };
}
// The optics light met, step by step: for mixed light those of both beams it is made
// of, and then its own from the crystal on. Through many crystals that grows long;
// beyond this length only its name is kept.
const MAX_WAY_LENGTH = 2000;
function wayOf(light) {
  const route = withoutSampleMarks(fullRoute(light)), pair = pairOf(light);
  if (!pair) return route;
  const made = [...route.matchAll(/>[^>]*:(?:e?sfg|dfg)\d*(?=>|$)/g)].at(-1);
  return `${pair.way}${made ? route.slice(made.index) : ''}`;
}
function shortHash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// A specimen's mid-line and its side edges are one specimen: what any of them
// sees is recorded once, under the element.
const probeKeyOf = surface => (surface.kind === 'specimen' && surface.el ? `specimen:${surface.el.id}` : surface.id);

// Whether a ray is already inside this specimen: the last element it went
// through is this one and it starts within the active layer, so it is
// crossing a second of its surfaces on the same pass (its mid-line after a
// side edge, or the reverse) and must not interact again. Light that left
// and came back -- off a mirror that kept its branch -- starts outside.
function crossingSameSpecimen(ray, surface) {
  if (surface.kind !== 'specimen' || !surface.el || !surface.data?.volume) return false;
  const last = String(ray.branch || '').split('>').pop();
  if (!last.startsWith(`${surface.el.id}:`)) return false;
  const { along, mid } = activeRect(surface);
  const rel = sub({ x: ray.x, y: ray.y }, mid);
  const tolerance = 1e-6;
  return Math.abs(dot(rel, perp(along))) <= (Number(surface.data.halfThickness) || 0) + tolerance
    && Math.abs(dot(rel, along)) <= (Number(surface.data.halfWidth) || 0) + tolerance;
}

// How much later a pulse leaves than another of the same train, as path. A pulse made of
// two beams is timed by them: each ray's offset makes up for its own way, so that way and
// offset together are its arrival, whole periods and all.
const offsetPathMm = (pulse, reference) => ((pulse?.phaseNs || 0) - (reference?.phaseNs || 0)) * C_MM_PER_NS;
// Light entering fibers, with one offset for all of one light: what the offsets differ by is
// put into the path. That is the same light written in another way, its gates included, and
// its paths can then be compared.
function withOneOffset(couplings) {
  const references = new Map();
  return couplings.map(c => {
    if (!pairOf(c) || !(c.pulse?.repRateMHz > 0)) return c;
    const light = `${c.beam.id}:${c.end}:${c.originId || ''}:${c.pulse.sourceId || ''}`;
    if (!references.has(light)) references.set(light, c.pulse);
    const { phaseNs = 0 } = references.get(light), late = (c.pulse.phaseNs || 0) - phaseNs;
    if (!late) return c;
    const gates = c.pulse.gates?.map(gate => ({ ...gate, phaseNs: (gate.phaseNs || 0) - late }));
    return { ...c, opl: (c.opl || 0) + late * C_MM_PER_NS, pulse: { ...c.pulse, phaseNs, ...(gates ? { gates } : {}) } };
  });
}

function recordProbeBeam(surface, ray, hit = null) {
  if (companionMode) return;
  const probeKey = probeKeyOf(surface);
  let seen = specimenProbe.get(probeKey);
  if (!seen) specimenProbe.set(probeKey, seen = []);
  recordInto(seen, surface, ray, hit);
}
// The rays of a pulsed beam as they were recorded, from which its arrivals are told.
const beamParts = new WeakMap();   // probe beam record -> [{ surface, ray, hit, path }]
// The same for as long as the record is used, of the beams at a crystal or a specimen:
// how long the pulse is there is worked out from them (pulseHere).
const arrivedRays = new WeakMap();
function recordInto(seen, surface, ray, hit) {
  // A beam coming back through a specimen (off a mirror behind) is a
  // separate crossing, recorded beside the first: see passSuffix.
  const element = surface.kind === 'specimen' ? surface.el?.id || null : null;
  const suffix = passSuffix(ray, element);
  const crystal = surface.kind === 'transmit';
  // A beam is one also behind a slanted modulator, which each of its rays reaches at a
  // time of its own.
  const bySettings = crystal || Boolean(element);
  const key = probeBeamKey(ray, { withGates: bySettings ? 'settings' : true }) + suffix;
  const weight = Math.max(0, ray.intensity || 0);
  const already = seen.find(b => b.key === key);
  // The record keeps one ray's pulse. Where the offset differs from ray to ray
  // (light made from two beams), the difference counts as path, so that the
  // mean is that of the arrivals.
  const path = (ray.opl || 0) + (already && pairOf(ray) ? offsetPathMm(ray.pulse, already.pulse) : 0);
  // A beam sampled by several rays is one beam: its power is theirs together,
  // and it arrives when its power arrives.
  const power = Math.max(0, Number(ray.power) || 0);
  const sample = Number.isInteger(ray.sample) ? ray.sample : null;
  const distance = sample === null ? 0 : Math.abs(sample - ((ray.sampleCount || 1) - 1) / 2);
  // The dispersion the beam carries here, weighted like its arrival time, so
  // an OPA can time the pulse as it arrives. Kept only when there is any.
  const gdd = Number.isFinite(ray.gdd) ? ray.gdd : 0;
  const spread = Number.isFinite(ray.groupDelayDifferenceFs) ? ray.groupDelayDifferenceFs : 0;
  const dispersed = gdd || spread ? { gddSum: weight * gdd, spreadSum: weight * spread, gddRange: [gdd, gdd] } : null;
  if (already) {
    // Pick an actually surviving ray nearest the beam centre. A fixed edge
    // sample may have missed an upstream mirror or the objective pupil.
    const representative = specimenEmissionSamples.get(already);
    if (distance < representative.distance || (distance === representative.distance && sample < representative.sample)) {
      specimenEmissionSamples.set(already, { sample, distance });
    }
    if (dispersed || already.gddRange) {
      // Rays of the beam that came undispersed count in the range as zero.
      const range = already.gddRange || [0, 0];
      already.gddRange = [Math.min(range[0], gdd), Math.max(range[1], gdd)];
      already.gddSum = (already.gddSum || 0) + weight * gdd;
      already.spreadSum = (already.spreadSum || 0) + weight * spread;
    }
    if (already.paidBy || ray.paidBy) already.paidBy = paidByParts(already.originId, [[already, already.power], [ray, power]]);
    crystalBeamRays.get(already)?.push(crystalRay(ray, power || weight));
    if (hit) beamPlaces.get(already)?.rays.push(focusRay(ray, hit, power || weight));
    const matched = matchedBeams.get(already);
    if (matched) { const more = sPower(ray, power || weight); matched.w += more.w; matched.s += more.s; matched.switched ||= more.switched; }
    addRays(beamRays.get(already), raysOf(ray));
    already.intensity += weight;
    already.power += power;
    already.oplWeight += weight;
    already.oplSum += weight * path;
    already.oplMin = Math.min(already.oplMin, path);
    (arrivedRays.get(already) || beamParts.get(already))?.push({ surface, ray: { ...ray }, hit, path });
    if (already.focusRays && hit) already.focusRays.push(focusRay(ray, hit, weight));
    if (ray.speckle) already.speckle = true;
    return;
  }
  const beam = {
    key,
    branch: ray.branch || null,
    wl: ray.wl, opl: ray.opl,
    oplSum: weight * (ray.opl || 0), oplWeight: weight, oplMin: ray.opl || 0,
    // The arriving spectrum, so a process that mixes this beam can use its
    // width -- including whatever a filter upstream did to it.
    bw: ray.bw, spec: ray.spec, ...(bandKey(ray) ? { bandKey: bandKey(ray) } : {}),
    // How often it has been through this element before.
    ...(crossingsOf(ray, surface.el?.id) ? { crossing: crossingsOf(ray, surface.el?.id) } : {}),
    intensity: weight,
    // The fraction of its source's emitted power this beam brings, and which
    // source that is: with the source's watt setting, the beam's watts.
    power,
    originId: ray.originId || null,
    ...(ray.paidBy ? { paidBy: ray.paidBy } : {}),
    ...(ray.photons ? { photons: ray.photons } : {}),
    ...(ray.approximation?.includes(MIXING_AVERAGED_NOTE) ? { averaged: true } : {}),
    // As the whole train arrives: a pulse an earlier element reshaped keeps
    // that element's record, and what a later filter left of it travels
    // beside the record (`trainPieces`). Read only by the OPA's ports.
    pulse: ray.pulse ? { ...ray.pulse } : null,
    ...(carriesWholeTrain(ray) ? { arrivingPulse: { ...drawnPulse(ray) } } : {}),
    gates: (ray.pulse?.gates || []).map(g => ({ ...g })),
    // Only light that went through a parametric element has a history.
    ...(ray.parametricPath?.length ? { parametricPath: unionPath(ray.parametricPath) } : {}),
    ...(dispersed || {}),
    // Where each sampling ray crosses a volume specimen, so the beam's focus
    // can be found from all of them together. Speckle has no focus to find.
    ...(surface.data?.volume && hit ? { focusRays: [focusRay(ray, hit, weight)] } : {}),
    ...(ray.speckle ? { speckle: true } : {}),
  };
  specimenEmissionSamples.set(beam, { sample, distance });
  if (hit) beamPlaces.set(beam, { rays: [focusRay(ray, hit, power || weight)], body: bodyOf(surface) });
  if (crystal) matchedBeams.set(beam, sPower(ray, power || weight));
  beamRays.set(beam, raysOf(ray));
  pairIdentities.set(beam, { ...lightIdentity(ray), rays: beamRays.get(beam) });
  beamRoutes.set(beam, wayOf(ray));
  beamBand.set(beam, heldBand(ray));
  if (bySettings) toldBySettings.add(beam);
  if (bySettings) crystalBeamRays.set(beam, [crystalRay(ray, power || weight)]);
  probeBaseKeys.set(beam, probeBeamKey(ray, { withGates: false }) + suffix);
  if (element) probeElements.set(beam, element);
  if (ray.pulse) beamBands.set(beam, bandOf(ray));
  if (ray.pulse) emittedPulses.set(beam, emittedPulse(ray));
  if (ray.pulse?.repRateMHz > 0) {
    const parts = [{ surface, ray: { ...ray }, hit, path }];
    if (sample !== null && !ray.speckle) beamParts.set(beam, parts);
    if (bySettings) arrivedRays.set(beam, parts);
  }
  seen.push(beam);
}

// How long the drawn body of a crystal is: beams that cross anywhere inside it meet.
const CRYSTAL_BODY_MM = 28;
// The rectangle the light can meet in: the drawn crystal, or a specimen's layer.
function bodyOf(surface) {
  if (surface.kind === 'specimen') {
    const { along, mid } = activeRect(surface);
    return { along, mid, halfWidth: Number(surface.data?.halfWidth) || 0, halfThickness: Number(surface.data?.halfThickness) || 0 };
  }
  const across = sub(surface.b, surface.a), width = Math.hypot(across.x, across.y);
  if (surface.kind === 'opapump' || surface.kind === 'opaseed') {
    // From the port inwards.
    const inwards = mul(rotPt(1, 0, surface.el?.rot || 0), CRYSTAL_BODY_MM / 2);
    return { along: norm(across), mid: add(mul(add(surface.a, surface.b), 0.5), inwards), halfWidth: width / 2, halfThickness: CRYSTAL_BODY_MM / 2 };
  }
  return { along: norm(across), mid: mul(add(surface.a, surface.b), 0.5), halfWidth: width / 2, halfThickness: surface.kind === 'transmit' ? CRYSTAL_BODY_MM / 2 : 0 };
}
// From where to where a line through p along the unit vector d runs inside it.
function insideBody({ along, mid, halfWidth, halfThickness }, p, d) {
  const rel = sub(p, mid), normal = perp(along);
  let from = -Infinity, to = Infinity;
  for (const [at, step, half] of [[dot(rel, along), dot(d, along), halfWidth], [dot(rel, normal), dot(d, normal), halfThickness]]) {
    if (Math.abs(step) < 1e-9) continue;
    from = Math.max(from, Math.min((-half - at) / step, (half - at) / step));
    to = Math.min(to, Math.max((-half - at) / step, (half - at) / step));
  }
  return Number.isFinite(from) && Number.isFinite(to) && to > from ? { fromMm: from, toMm: to } : { fromMm: 0, toMm: 0 };
}
// How much later than its beam as a whole a ray comes to where it crosses the element: light
// is made there and then, so on a tilted element each ray makes it at a time of its own. It
// is told from the beam's mean point and direction, and is none on average over its rays.
const ownWays = new WeakMap();   // where the rays of a beam cross (beamPlaces) -> how late one at p along d is
function ownWayMm(ray, hit, beam) {
  const places = beamPlaces.get(beam), rays = places?.rays;
  if (!hit || !rays?.length) return 0;
  if (!ownWays.has(places)) {
    const all = rays.reduce((sum, { w }) => sum + w, 0), mean = of => rays.reduce((sum, one) => sum + (all > 0 ? one.w / all : 1 / rays.length) * of(one), 0);
    const p = { x: mean(one => one.p.x), y: mean(one => one.p.y) }, d = norm({ x: mean(one => one.d.x), y: mean(one => one.d.y) });
    const way = at => dot(add(at.d, d), sub(at.p, p)) / Math.max(0.1, 1 + dot(at.d, d)), usual = mean(way);
    ownWays.set(places, at => way(at) - usual);
  }
  return (ray.ior || 1) * ownWays.get(places)({ p: hit.p, d: { x: ray.dx, y: ray.dy } });
}
// The path that light made of two beams has when it leaves with this ray. When the two meet
// is told as the ray's own beam arrives (meetInTime), whichever of them comes in pulses.
const madeAtMm = (ray, hit, own) => ray.opl - ownWayMm(ray, hit, own);
// Where the rays of a beam cross an element: probe beam record, or a ray that has
// none, -> { rays, body }.
const beamPlaces = new WeakMap();
const toldBySettings = new WeakSet();   // probe beam records whose key names a gate by its settings
const spacePairs = new WeakMap();   // probe beam record -> its partner -> spaceBetween

// How much of two beams at one element is in the same place (beam-overlap.js):
// { factor, apartMm, angleDeg, state }. `state` is 'apart' where they do not
// meet, and 'opposite' where they run against each other, which no phase
// matching allows unless the process has none to meet (`headOn`). It is a
// condition of every process that needs both beams, whatever the pulse timing.
export function spaceBetween(a, b, { orderA = 1, orderB = 1, headOn = false, shift = null } = {}) {
  const together = { factor: 1, apartMm: 0, angleDeg: 0, lagMm: 0, state: null };
  if (a === b || !beamPlaces.has(a) || !beamPlaces.has(b)) return together;
  if (shift) return measureSpace(a, b, orderA, orderB, headOn, shift);
  if (!spacePairs.has(a)) spacePairs.set(a, new WeakMap());
  const known = spacePairs.get(a), name = `${orderA}|${orderB}|${headOn}`;
  if (!known.has(b)) known.set(b, new Map());
  if (!known.get(b).has(name)) known.get(b).set(name, measureSpace(a, b, orderA, orderB, headOn));
  return known.get(b).get(name);
}
// `shift` moves the second beam, for two that an element brings together itself.
function measureSpace(a, b, orderA, orderB, headOn, shift = null) {
  const one = beamAxis(a), second = beamAxis(b), two = second && shift ? { ...second, p: add(second.p, shift) } : second;
  if (!one || !two) return { factor: 0, apartMm: null, angleDeg: null, lagMm: 0, state: 'apart' };
  const cosine = dot(one.d, two.d), against = cosine < OPPOSITE_COSINE;
  // Against each other, only the place counts: the second beam as if it came back.
  const towards = against ? mul(two.d, -1) : two.d, flip = against ? -1 : 1;
  const middle = mul(add(one.p, two.p), 0.5), along = norm(add(one.d, towards)), across = perp(along);
  const line = (beam, d, way) => {
    const rel = sub(beam.p, middle);
    return { xMm: dot(rel, across), zMm: dot(rel, along), angleRad: Math.atan2(dot(d, across), dot(d, along)), radiusMm: s => beam.radiusMm(way * s),
      ...(beam.focus ? { focusMm: way * beam.focus.zMm, zRMm: beam.focus.zRMm } : {}) };
  };
  // They can meet where both are inside the element. Beams that cross a thin one
  // side by side at a slant are never there at the same z: then in between.
  const inside = [[a, one, one.d], [b, two, towards]].map(([beam, axis, d]) => {
    const start = dot(sub(axis.p, middle), along), step = dot(d, along), { fromMm, toMm } = insideBody(beamPlaces.get(beam).body, beam === b && shift ? sub(axis.p, shift) : axis.p, d);
    return [start + fromMm * step, start + toMm * step];
  });
  let fromMm = Math.max(...inside.map(([from]) => from)), toMm = Math.min(...inside.map(([, to]) => to));
  if (fromMm > toMm) fromMm = toMm = (fromMm + toMm) / 2;
  const { factor, apartMm, atMm } = overlapInSpace(line(one, one.d, 1), line(two, towards, flip), { orderA, orderB, fromMm, toMm });
  // How much more way than the first the second beam has from where it is timed to
  // where the two meet.
  const onwards = (axis, d) => (atMm - dot(sub(axis.p, middle), along)) / dot(d, along);
  const lag = onwards(two, towards) * flip - onwards(one, one.d), lagMm = Math.abs(lag) < 1e-9 ? 0 : lag;
  const angleDeg = Math.acos(Math.min(1, Math.max(-1, cosine))) / D2R;
  const state = factor < MIN_SPACE_OVERLAP ? 'apart' : against && !headOn ? 'opposite' : null;
  return { factor: state ? 0 : factor, apartMm, angleDeg, lagMm, state };
}
// The overlap in time of two beams at one element, where they meet and not where each
// of them crosses its surface: a slanted one is reached earlier on one side. It
// is told from the first beam's arrival at the surface, as light leaves from there.
// Both pulses count with the duration they have here (pulseHere). `unknownLength` names
// those for which it is not known, and matters: two that come together overlap anyway.
export function meetInTime(a, b, orders = {}, { records = [a, b], headOn = false } = {}) {
  const { lagMm } = spaceBetween(...records, { ...orders, headOn });
  const [one, two] = [asItArrives(a, records[0]), asItArrives(b, records[1])];
  const overlap = mixOverlap(one, lagMm ? { ...two, opl: two.opl + lagMm } : two, orders);
  if (!(overlap.comparable && overlap.skewNs > 1e-6)) return overlap;
  const unknown = records.filter(record => record && pulseHere(record)?.issue).map(record => record.wl);
  return unknown.length ? { ...overlap, unknownLength: unknown } : overlap;
}
// The pulse of a beam as it comes to a crystal or a specimen, null for one that is not
// pulsed: { widthFs, laterMm, phase, issue }.
//
// Its duration is what a detector in the same place reads (trainDuration): glass, filters,
// compressors, prisms and gratings on the way have changed the one it left with. Where that
// is not known, `issue` says why, and the beam is timed as it left its source.
//
// A pulse that glass or a metalens split into colours is one pulse as long as these travel
// on top of each other. All of them then come at the mean time of its light: that each
// colour comes at a time of its own is the stretch, which the duration already holds.
// `laterMm` is how much later than this colour alone, told where this one crosses the
// element. Colours that lie apart in space each come at their own time.
const beamLists = new WeakMap();   // probe beam record -> the beams it reached its element with
const pulsesHere = new WeakMap();   // those beams -> each of them -> its pulseHere
function pulseHere(record) {
  if (!(record?.pulse?.repRateMHz > 0) || !arrivedRays.has(record)) return null;
  const list = beamLists.get(record) || NO_BEAMS;
  if (!pulsesHere.has(list)) pulsesHere.set(list, new Map());
  const known = pulsesHere.get(list);
  if (known.has(record)) return known.get(record);
  const colours = strongestFirst(factsOf(record, list)), all = inOnePlace(colours) ? colours : [record];
  const length = lengthHere(all), places = all.length > 1 ? all.map(placeOf) : [];
  all.forEach((beam, i) => known.set(beam, length.issue ? length : { ...length, laterMm: all.length > 1 ? meanPathAt(i, all, places) - beam.opl : 0 }));
  return known.get(record);
}
function lengthHere(beams) {
  // Each ray as a detector here would have it, its modulators open: they change no duration.
  const samples = beams.flatMap(beam => arrivedRays.get(beam).map(({ surface, ray, hit, path }) => ({
    ...detectorSample(ray, surface, 0, path), power: Math.max(0, Number.isFinite(ray.power) ? ray.power : ray.intensity || 0),
    ...(hit ? { arrivalX: hit.p.x, arrivalY: hit.p.y } : {}),
  })));
  const { record, duration } = trainDuration(withPathPhase(samples)), fs = duration?.durationFs;
  if (duration?.available === false || !(fs > 0)) return { issue: (duration?.model || 'Pulse duration unavailable').replace(/reach(es)? this detector/, 'arrive$1 here') };
  // A change that nobody can read, as by the glass of a thin lens, is none: the light made then
  // is as long as before, and a detector takes it for as long as the harmonics beside it.
  const left = beams[0].pulse.pulseWidthFs;
  return {
    widthFs: Math.abs(fs - left) <= 1e-3 * left ? left : fs, issue: null,
    // The spectral phase of a Gaussian pulse, as in arrivingPulse.
    phase: record.pulseShape !== 'sech2' && duration.transformLimitFs > 0 && Number.isFinite(duration.totalGddFs2)
      ? { tau0Fs: duration.transformLimitFs, gddFs2: duration.totalGddFs2 } : null,
  };
}
const placeOf = beam => { const axis = beamPlaces.has(beam) ? beamAxis(beam) : null; return axis && { ...axis, ior: arrivedRays.get(beam)[0].ray.ior || 1 }; };
// The mean path of these beams, by their power, each told where the i-th of them crosses.
function meanPathAt(i, beams, places) {
  const here = places[i], total = beams.reduce((sum, beam) => sum + (beam.power || 0), 0);
  return beams.reduce((sum, beam, j) => {
    const there = places[j], onwards = here && there && i !== j ? there.ior * dot(add(there.d, here.d), sub(here.p, there.p)) / Math.max(0.1, 1 + dot(there.d, here.d)) : 0;
    return sum + (total > 0 ? (beam.power || 0) / total : 1 / beams.length) * (beam.opl + offsetPathMm(beam.pulse, beams[i].pulse) + onwards);
  }, 0);
}
// A beam, or a ray timed as its beam, with the arrival and the duration its pulse has here.
function asItArrives(beam, record) {
  const here = pulseHere(record);
  if (!here || here.issue || !(beam?.pulse?.repRateMHz > 0)) return beam;
  return { ...beam, opl: beam.opl + here.laterMm, pulse: { ...beam.pulse, pulseWidthFs: here.widthFs } };
}
// The durations of two beams here, for the light they make (mixPulse).
const arrivingFs = (...records) => records.map(record => pulseHere(record)?.widthFs);
// A beam's axis where it crosses an element, and its radius along it: half the
// width its rays span, or the diffraction limit of their cone if that is more. A
// beam of one ray, a simple line, counts as LINE_BEAM_RADIUS_MM.
function beamAxis(beam) {
  const { rays } = beamPlaces.get(beam), all = rays.reduce((sum, ray) => sum + ray.w, 0);
  const mean = of => rays.reduce((sum, ray) => sum + (all > 0 ? ray.w / all : 1 / rays.length) * of(ray), 0);
  const way = { x: mean(ray => ray.d.x), y: mean(ray => ray.d.y) };
  if (!(Math.hypot(way.x, way.y) > 1e-9)) return null;
  const d = norm(way), side = perp(d), start = { x: mean(ray => ray.p.x), y: mean(ray => ray.p.y) };
  // Where each ray is in the plane square to the beam, not where it meets a slanted
  // surface: the rays of a cone reach that at different places along the beam.
  const across = ray => {
    const rel = sub(ray.p, start), slope = dot(ray.d, side) / dot(ray.d, d);
    return [dot(rel, side) - dot(rel, d) * slope, slope];
  };
  const p = add(start, mul(side, mean(ray => (dot(ray.d, d) > 0.1 ? across(ray)[0] : 0))));
  const lines = rays.filter(ray => dot(ray.d, d) > 0.1).map(across);
  const spread = i => Math.max(...lines.map(x => x[i])) - Math.min(...lines.map(x => x[i]));
  if (lines.length < 2 || (spread(0) < 1e-9 && spread(1) < 1e-9)) return { p, d, focus: null, radiusMm: () => LINE_BEAM_RADIUS_MM };
  const found = bundleFocus(rays, beam.wl), focus = found.ok ? found : null;
  return { p, d, focus, radiusMm: s => {
    let lo = Infinity, hi = -Infinity;
    for (const [at, slope] of lines) { const x = at + slope * s; if (x < lo) lo = x; if (x > hi) hi = x; }
    return Math.max((hi - lo) / 2, focus?.w0Mm || 1e-4);
  } };
}
// Which of the rays that reached an element is nearest the middle of them, null where
// they are not numbered.
const centralSamples = new WeakMap();   // probe beam record -> its centralSample
function centralSample(beam) {
  const rays = (beamPlaces.get(beam)?.rays || []).filter(ray => Number.isInteger(ray.sample));
  if (!rays.length) return null;
  if (centralSamples.has(beam)) return centralSamples.get(beam);
  const all = rays.reduce((sum, ray) => sum + ray.w, 0), mean = of => rays.reduce((sum, ray) => sum + (all > 0 ? ray.w / all : 1 / rays.length) * of(ray), 0);
  const middle = { x: mean(ray => ray.p.x), y: mean(ray => ray.p.y) }, way = { x: mean(ray => ray.d.x), y: mean(ray => ray.d.y) };
  // At a focus all of them are in one place: then the one along the axis.
  const nearer = (a, b) => {
    for (const off of [ray => Math.hypot(ray.p.x - middle.x, ray.p.y - middle.y), ray => Math.hypot(ray.d.x - way.x, ray.d.y - way.y)]) {
      const by = off(a) - off(b);
      if (Math.abs(by) > 1e-9) return by < 0;
    }
    return a.sample < b.sample;
  };
  const { sample } = rays.reduce((best, ray) => (nearer(ray, best) ? ray : best));
  centralSamples.set(beam, sample);
  return sample;
}
// The power that this ray's beam brings now. Its record is from planning, before the crystals
// on the way took their share, which every ray of it lost alike.
function arrivingPower(ray, record) {
  const planned = beamPlaces.get(record)?.rays.find(({ sample }) => sample === ray.sample)?.w;
  if (!record || !Number.isFinite(record.power) || !(planned > 0) || !Number.isFinite(ray.power)) return record?.power ?? ray.power;
  return record.power * ray.power / planned;
}
// The beams at a specimen that this ray's beam meets there, itself among them.
function meetingBeams(ray, beams, how = { headOn: true }) {
  const own = placedRecord(ray, beams);
  return own ? (beams || []).filter(beam => !spaceBetween(own, beam, how).state) : beams || [];
}
// The record of this ray's beam at the specimen it is crossing. Light that another
// element made is not among the beams a specimen pairs with, but it arrives as a beam
// too: planning has recorded it (`generatedBeams`). In the first pass of that, before
// there is a record, it counts as meeting everything, so that nothing it makes is
// missed; the passes that follow drop what does not meet.
const placedRecord = (ray, beams) => beamRecordFor(ray, beams) || arrivedAs.get(ray) || null;
const arrivedAs = new WeakMap();   // a ray of generated light -> its record at the specimen it is crossing
function placeRay(ray, surface, hit, data) {
  arrivedAs.delete(ray);
  if (!hit || beamRecordFor(ray, data.incidentBeams) || (planningEmission && !data.generatedBeams)) return;
  const record = beamRecordFor(ray, data.generatedBeams);
  if (!record) beamPlaces.set(ray, { rays: [focusRay({ dx: ray.dx, dy: ray.dy }, hit, 1)], body: bodyOf(surface) });
  else pulseFacts.set(record, headsOf(data.generatedBeams).get(record));
  arrivedAs.set(ray, record || ray);
}

const focusRay = (ray, hit, weight) => ({ p: { x: hit.p.x, y: hit.p.y }, d: { x: ray.dx, y: ray.dy }, w: weight, sample: ray.sample });

// One arrival per beam, weighted by where its power actually is, so that every
// sampling ray of a beam is timed the same way.
function settleProbeBeam(beam) {
  beam.opl = beam.oplWeight > 0 ? beam.oplSum / beam.oplWeight : beam.oplMin;
  return beam;
}
// The beams of one planning pass at one element, each as it arrives. Where a part of a
// pulse is late and nothing in its route says so, its rays make one record although it
// arrives twice (arrival-split.js): each arrival is then a beam of its own, recorded
// from its own rays. The surfaces of one specimen share what they recorded, and so these.
const settledBeams = new WeakMap();   // what an element recorded in one pass -> its settled beams
function settleProbeBeams(recorded) {
  if (!recorded) return [];
  if (!settledBeams.has(recorded)) settledBeams.set(recorded, recorded.flatMap(beam => arrivalsOf(settleProbeBeam(beam))));
  return settledBeams.get(recorded);
}
// How long a pulse is as it arrives, stretched or compressed by what it has come through.
function pulseLengthMm(beam) {
  const arriving = arrivingPulse(arrivalRecord(beam)).pulse?.pulseWidthFs;
  return (arriving > 0 ? arriving : beam.pulse.pulseWidthFs || 0) * 1e-6 * C_MM_PER_NS;
}
const arrivalOf = new WeakMap();   // probe beam record -> the beam it is one arrival of: { key, pulse, rays, mine }
function arrivalsOf(beam) {
  const parts = beamParts.get(beam);
  beamParts.delete(beam);
  if (!parts) return [beam];
  const arrivals = splitArrivals(parts.map(({ ray, path, hit }) => ({ place: ray.sample, path, weight: ray.intensity, met: ray.met, ...(hit ? { at: hit.p, d: { x: ray.dx, y: ray.dy }, index: ray.ior } : {}) })), { apartMm: pulseLengthMm(beam) });
  if (!arrivals) return [beam];
  return arrivals.map(({ rays }, i) => {
    const seen = [], name = `arrival${i + 1}`;
    for (const { surface, ray, hit } of rays.map(at => parts[at])) recordInto(seen, surface, ray, hit);
    const [part] = seen, identity = pairIdentities.get(part);
    beamParts.delete(part);
    arrivalOf.set(part, { key: beam.key, pulse: beam.pulse, rays: parts.map(({ ray, path: at }) => ({ place: ray.sample, path: at })), mine: new Set(rays) });
    // What is made of it says which arrival it was, and so does its way.
    beamRoutes.set(part, `${beamRoutes.get(part)}>:${name}`);
    pairIdentities.set(part, { ...identity, route: [...identity.route, name], way: `${identity.way}>:${name}` });
    // Timed by its own rays, as any beam is: where it meets another one tells the rest
    // (meetInTime), also on a tilted element that its side of the beam reaches later.
    return Object.assign(settleProbeBeam(part), { key: `${beam.key}|${name}` });
  });
}
// Of the arrivals of one beam, the one that a ray of it belongs to: a real ray comes by
// the way it was planned by, so its place across the beam tells, and its path where it
// has another place.
function ownArrival(ray, arrivals) {
  const known = arrivalOf.get(arrivals[0]);
  if (!known || arrivals.length < 2) return arrivals[0] || null;
  const path = (ray.opl || 0) + (pairOf(ray) ? offsetPathMm(ray.pulse, known.pulse) : 0);
  const off = i => Math.abs(known.rays[i].path - path), same = known.rays.findIndex(({ place }) => place === ray.sample);
  const nearest = same >= 0 ? same : known.rays.reduce((best, _, i) => (off(i) < off(best) ? i : best), 0);
  return arrivals.find(beam => arrivalOf.get(beam).mine.has(nearest)) || null;
}
const wholeKey = beam => arrivalOf.get(beam)?.key ?? beam.key;
// What it is called whatever its gates, the name of its arrival included.
const ungatedKey = beam => `${probeBaseKeys.get(beam)}${beam.key.slice(wholeKey(beam).length)}`;
// Which arrival of its light a beam at a specimen is, as a mark on what it makes there, ''
// where there is one only. The parts of a beam that glass or a plate has given ways of
// their own are told apart by their time, and so are the arrivals of one record.
const groupedBy = (list, nameOf) => {
  const groups = new Map();
  for (const item of list) groups.set(nameOf(item), [...(groups.get(nameOf(item)) || []), item]);
  return [...groups.values()];
};
const arrivalMarkOf = new WeakMap();   // incident beams -> Map: beam -> its mark
function arrivalMark(beam, beams) {
  if (!beam || !beams) return '';
  if (!arrivalMarkOf.has(beams)) {
    const marks = new Map();
    for (const light of groupedBy(beams.filter(one => one.pulse?.repRateMHz > 0), one => JSON.stringify([one.originId, one.wl.toFixed(6), one.pulse.repRateMHz]))) {
      // Timed where the first of them stands: a slanted specimen is reached earlier on one side.
      const at = one => one.opl + offsetPathMm(one.pulse, light[0].pulse) + spaceBetween(light[0], one, { headOn: true }).lagMm;
      // In the order of time, an arrival is as long as its first pulse, for all beams alike.
      const arrivals = [];
      for (const item of light.map(one => ({ one, at: at(one), lengthMm: pulseLengthMm(one) })).sort((a, b) => a.at - b.at || a.lengthMm - b.lengthMm)) {
        if (!arrivals.length || item.at - arrivals.at(-1)[0].at > arrivals.at(-1)[0].lengthMm) arrivals.push([]);
        arrivals.at(-1).push(item);
      }
      if (arrivals.length > 1) arrivals.forEach((items, i) => { for (const { one } of items) marks.set(one, `_arrival${i + 1}`); });
    }
    arrivalMarkOf.set(beams, marks);
  }
  return arrivalMarkOf.get(beams).get(beam) || '';
}

// The record of the beam this ray belongs to, so a ray is timed as its beam
// rather than against whichever ray of another beam happened to be sampled.
// A specimen's stimulated Raman channel adds a gate to the beam it passes on
// in the real trace only (the probe applies none), so a specimen further
// along also accepts the one beam on the same path with the same train,
// whatever its gates.
function beamRecordFor(ray, beams) {
  const list = beams || [];
  const key = probeBeamKey(ray, { withGates: list.some(beam => toldBySettings.has(beam)) ? 'settings' : true });
  const exact = list.filter(beam => wholeKey(beam) === key + passSuffix(ray, probeElements.get(beam)));
  if (exact.length) return ownArrival(ray, exact);
  const base = probeBeamKey(ray, { withGates: false });
  const same = list.filter(beam => probeBaseKeys.get(beam) === base + passSuffix(ray, probeElements.get(beam)));
  return new Set(same.map(wholeKey)).size === 1 ? ownArrival(ray, same) : null;
}

// Which time a ray is crossing a specimen: every crossing adds the specimen
// to the ray's branch, in the probe and in the real trace alike, so the
// times it is already there are the crossings before this one. The first
// crossing has no suffix; light that comes back off a mirror is a second
// one, a beam of its own. (A direction would not do: near the apex of a wide
// cone a tilted specimen is crossed from both sides by one beam.)
function passSuffix(ray, element) {
  if (!element) return '';
  const before = String(ray?.branch || '').split('>').filter(step => step.startsWith(`${element}:`)).length;
  return before ? `|pass${before + 1}` : '';
}

// One incoherent fan per arriving excitation branch, powered by all the
// sampling rays that reached this specimen. Angular ray count then changes
// sampling, never the total emitted weight. This remains a qualitative gain,
// not a two-photon cross-section, focal intensity or curing calculation.
function incoherentExcitation(ray, data) {
  const record = beamRecordFor(ray, data.incidentBeams);
  const representative = record && specimenEmissionSamples.get(record);
  return {
    emitting: representative ? (ray.sample ?? null) === representative.sample : ray.sample == null || ray.sample === 0,
    power: record ? record.power : ray.power,
    // One ray emits for all: what it emits says for which arrival, where there are several.
    arrival: arrivalMark(record, data.incidentBeams),
  };
}

// A ray as its beam arrives: the same pulse train, timed where the beam's
// power is. Falls back to the ray itself when there is no record.
function rayAsBeam(ray, beams) {
  const record = beamRecordFor(ray, beams) || arrivedAs.get(ray);
  return { wl: ray.wl, opl: record ? pathAsBeam(ray, record) : ray.opl, pulse: ray.pulse, bw: ray.bw, spec: ray.spec };
}
// The path that its beam arrives by, for this ray's pulse. The path of a record goes with the
// offset of the record's own pulse: of light made from two beams each ray has another one.
const pathAsBeam = (ray, record) => record.opl - (pairOf(ray) ? offsetPathMm(ray.pulse, record.pulse) : 0);

// The two transmission levels a gate swings its beam between, as the beam
// actually sees them: `high` holds during the first `duty` of each period and
// `low` for the rest, with the per-shape defaults and any inversion applied.
function gateEffectiveLevels(gate) {
  const depth = Math.min(1, Math.max(0, gate.depth ?? 1));
  const square = !gate.shape || gate.shape === 'square';
  const high = Number.isFinite(gate.high) ? gate.high : 1;
  const low = Number.isFinite(gate.low) ? gate.low : (square ? 0 : 1 - depth);
  return gate.invert ? { high: 1 - high, low: 1 - low } : { high, low };
}

// The beams that can drive stimulated Raman in this one: those that meet it, or all where
// none does. A beam that its modulator never lets through drives nothing (`closed`), and
// does not stand in the way of one that comes (`partners`). `donors` are those of them
// that carry a modulation, or run at another rate, which is one of its own. Shared with
// the inspector's warning.
export function ramanDonors(beam, beams, timed = true) {
  const record = beamPlaces.has(beam) ? beam : null, others = partnersOf(beam, beams, { kind: 'srs', timed }), rate = beam.pulse?.repRateMHz;
  const meeting = others.filter(other => !spaceBetween(record, other, { headOn: true }).state), near = meeting.length ? meeting : others;
  const partners = near.filter(other => comeTogether(other)), otherRate = b => b.pulse?.repRateMHz > 0 && rate > 0 && Math.abs(b.pulse.repRateMHz - rate) > 1e-9 * Math.max(b.pulse.repRateMHz, rate);
  return { partners, donors: partners.filter(b => b.gates?.length || otherRate(b)), closed: near.filter(b => !partners.includes(b)) };
}
const COMPOSITE_NOTE = 'the modulated beam passes more than one modulator, and a composite modulation is not modelled';
export function srsTransferGate(channel, ray, incidentBeams, elementId, scale = 1) {
  // Only a beam that meets this one can drive it. Where none does, one that would
  // if it did says why nothing is transferred.
  const own = placedRecord(ray, incidentBeams), beams = incidentBeams || [], self = own || { ...rayAsBeam(ray, beams), bandKey: bandKey(ray), band: bandOf(ray) };
  const { partners, donors, closed } = ramanDonors(self, beams, channel.requireOverlap !== false);
  if (own && !comeTogether(own)) return null;
  if (!(ray.pulse?.gates || []).length && !donors.length) {
    for (const donor of closed) {
      channelOverlap(channel, ray, donor, beams, elementId, 0);
      if (donor.gates?.length > 1) recordSrsNote(elementId, COMPOSITE_NOTE);
    }
    return null;
  }
  const modulatedPartners = partners.filter(b => b.gates?.length);
  // A partner at another repetition rate is a modulation of its own: a train
  // at f/n meets one pulse in n of a train at f (see trainRatioTransfer).
  const rate = ray.pulse?.repRateMHz;
  const otherRate = partners.filter(b => b.pulse?.repRateMHz > 0 && rate > 0 && Math.abs(b.pulse.repRateMHz - rate) > 1e-9 * Math.max(b.pulse.repRateMHz, rate));
  if (otherRate.length) {
    if ((ray.pulse?.gates || []).length || modulatedPartners.length) {
      recordSrsNote(elementId, 'the beams run at different repetition rates and one is modulated as well, and a modulation on top of the slower train is not modelled');
      return null;
    }
    if (otherRate.length > 1) {
      recordSrsNote(elementId, 'more than one beam at another repetition rate could drive it, and only a single partner is modelled');
      return null;
    }
    return trainRatioTransfer(channel, ray, otherRate[0], beams, elementId, scale);
  }
  // What this model covers is one unmodulated beam receiving the modulation of
  // one other beam through one modulator. Anything beyond that is not drawn,
  // and says so, rather than being drawn as though it were modelled.
  if ((ray.pulse?.gates || []).length) {
    // This beam is itself modulated, so it is the donor of the usual pair --
    // unless another beam is modulated too.
    if (modulatedPartners.length) {
      recordSrsNote(elementId, 'both beams are modulated, and transfer between two modulated beams is not modelled');
    }
    return null;
  }
  if (modulatedPartners.length > 1) {
    recordSrsNote(elementId, 'more than one modulated beam could drive it, and only a single modulated partner is modelled');
    return null;
  }
  const donor = modulatedPartners[0];
  if (donor.gates.length > 1 || donor.gates[0].ways) {
    // The donor's transmission is the product of every modulator it passed; a
    // single gate cannot carry that, and keeping only one of them would draw a
    // transfer while the donor is blocked.
    recordSrsNote(elementId, COMPOSITE_NOTE);
    return null;
  }
  // Both pulses must be at the spot together for the interaction to happen.
  // A donor that its modulator leaves steady transfers nothing.
  const { high, low } = gateEffectiveLevels(donor.gates[0]);
  const overlap = channelOverlap(channel, ray, donor, beams, elementId, Math.abs(high - low) > 1e-9 ? scale : 0).factor;
  if (!(overlap > 0)) return null;
  const depth = Math.min(0.5, Math.max(0.01, channel.transferEff ?? 0.1)) * overlap * scale;
  if (!(depth > 0)) return null;
  // The two beams are not symmetric. Energy flows from the blue photon to
  // the red one, so when the PUMP (the shorter wavelength) carries the
  // modulation the Stokes beam is amplified while the pump is on — that is
  // stimulated Raman GAIN, and the receiving beam rises above its
  // unmodulated level. When the STOKES beam carries it, the pump is
  // depleted while the Stokes is on — stimulated Raman LOSS, a dip.
  const [receiver, giver] = rolesOf(self, donor, beams, { kind: 'srs', timed: channel.requireOverlap !== false });
  const receiverIsStokes = giver.wl < receiver.wl;
  const sign = receiverIsStokes ? 1 : -1;
  // Whichever of the donor gate's two levels actually lets the donor through
  // is when the transfer happens. That is not always the gate's `high` half:
  // a polarization modulator read through an analyzer can block its beam
  // during `high` and pass it during `low`, and putting the effect on `high`
  // regardless landed a loss while the donor was off -- which reads, against
  // the donor, as a gain. So each level of the transferred gate follows how
  // much of the donor that level passes.
  const levels = { high, low };
  const brightest = Math.max(levels.high, levels.low);
  const darkest = Math.min(levels.high, levels.low);
  if (!(brightest - darkest > 1e-9)) return null; // the donor is not modulated
  // A normalised display proxy, not a Raman transfer law: any donor contrast is
  // stretched to the full authored excursion, so a donor swinging 0.8 to 1.0
  // transfers as much as one swinging 0 to 1, and a steady donor transfers
  // nothing. The depth is transferEff times the temporal overlap.
  const follow = level => 1 + sign * depth * (level - darkest) / (brightest - darkest);
  // A gate is evaluated at its own beam's emission time. The donor photons that
  // meet a receiver pulse at the specimen left their source earlier or later
  // by the difference in the two paths -- by a whole pulse period, even, when
  // the arms differ by one -- so the transferred gate is moved by that path
  // difference to ask the donor about the photons that are actually there.
  const receiverOpl = rayAsBeam(ray, beams).opl;
  let pathShift = (Number.isFinite(receiverOpl) ? receiverOpl : 0) - (Number.isFinite(donor.opl) ? donor.opl : 0) - spaceBetween(placedRecord(ray, beams), donor, { headOn: true }).lagMm;
  // Those photons are a pulse, which left when its laser sent it and not a little before
  // or after: how far the two pulses miss each other is in the overlap, not in the gate.
  if (rate > 0 && donor.pulse?.repRateMHz > 0) {
    const turnMm = 1000 / rate * C_MM_PER_NS, between = ((donor.pulse.phaseNs || 0) - (ray.pulse.phaseNs || 0)) * C_MM_PER_NS;
    pathShift = between + turnMm * Math.round((pathShift - between) / turnMm);
  }
  // Up to a picosecond a pulse passes a gate whole, and its duration does not matter.
  const lasting = donor.pulse?.repRateMHz > 0 && [donor.pulse, ray.pulse].some(pulse => pulseDurationNs(gatedWidthFs(pulse)) > 0) ? { actsOverFs: gatedWidthFs(donor.pulse) } : {};
  const transferred = source => ({
    opl: source.opl + pathShift, frequencyMHz: source.frequencyMHz, duty: source.duty,
    phaseNs: source.phaseNs, shape: source.shape, symmetry: source.symmetry,
    depth, invert: false, ...lasting,
    high: follow(levels.high),
    low: follow(levels.low),
  });
  // The rays of a wide donor can reach a slanted modulator while it opens or closes. The
  // receiver then follows all of them, each group for its share of the donor.
  const groups = gatesAlike(donor);
  if (groups.length < 2) return transferred(groups[0]?.pulse.gates[0] || donor.gates[0]);
  return averagedPulse(groups.map(({ share, passes, pulse }) => [share, { phaseNs: 0, gates: passes > 0 ? [transferred(pulse.gates[0])] : [] }])).gates[0];
}

// The groups of a beam's rays (gateGroups) that its one modulator really treats
// differently: those that let the same pulses through count as one.
const alikeGroups = new WeakMap();   // probe beam record -> its groups
function gatesAlike(beam) {
  if (alikeGroups.has(beam)) return alikeGroups.get(beam);
  const kept = [], same = (a, b) => Math.abs(a - b) <= 1e-12;
  for (const group of gateGroups(beam)) {
    const { passed } = group.passes > 0 ? averageThroughGates(group.pulse) : { passed: 0 };
    const known = kept.find(one => same(one.passes, passed) && (passed === 0 || same(averageThroughGates({ ...group.pulse, gates: [...one.pulse.gates, ...group.pulse.gates] }).passed, passed)));
    if (known) known.share += group.share;
    else kept.push({ ...group, passes: passed });
  }
  alikeGroups.set(beam, kept);
  return kept;
}

// Stimulated Raman between a train at f and one at f/n: only one pulse in n
// of the faster train meets a pulse of the slower one, so the slower train
// modulates the faster beam at f/n with full depth -- the scheme that needs no
// EOM or AOM -- and a lock-in at f/n reads it there. Each slow pulse carries n
// times the energy at the same average power, so the met pulses change n
// times as much (capped like the EOM case). The slower beam itself meets a
// pulse of the faster one every time: it changes steadily, with nothing to
// lock in on, and is returned as { steady } for its intensity.
function trainRatioTransfer(channel, ray, partner, beams, elementId, scale) {
  const timed = channelOverlap(channel, ray, partner, beams, elementId, scale);
  // With its overlap requirement off the channel is a schematic: the pulses
  // are still picked as the trains dictate, at full strength.
  if (timed.state === 'ignored') {
    const timing = meetInTime(rayAsBeam(ray, beams), partner, {}, { records: [placedRecord(ray, beams), partner], headOn: true });
    if (!(timing.ratio >= 2)) return null;
    Object.assign(timed, { timing });
  }
  if (!(timed.factor > 0) || !(timed.timing?.ratio >= 2)) return null;
  const [receiver, giver] = rolesOf(placedRecord(ray, beams) || ray, partner, beams, { kind: 'srs', timed: channel.requireOverlap !== false });
  const sign = giver.wl < receiver.wl ? 1 : -1;  // gain on the Stokes, loss on the pump
  const transfer = Math.max(0.01, channel.transferEff ?? 0.1);
  const receiverOpl = rayAsBeam(ray, beams).opl;
  if (timed.timing.slower === 'b') {
    const depth = Math.min(0.5, transfer * timed.timing.ratio) * timed.factor * scale;
    if (!(depth > 0)) return null;
    return coincidenceGate(timed.timing, Number.isFinite(receiverOpl) ? receiverOpl : 0, { high: 1 + sign * depth, low: 1 });
  }
  const depth = Math.min(0.5, transfer) * timed.factor * scale;
  return depth > 0 ? { steady: 1 + sign * depth } : null;
}

// How much of a two-beam signal survives the arrival mismatch between the
// beams driving it, judged beam to beam. Channels can opt out, for a schematic
// that is about the signal rather than about timing.
//
// This is the same timing model the crystal's mixing uses: the Gaussian
// overlap integral, coincidence with the nearest pulse of the other train, and
// only trains at one nominal repetition rate — a rate mismatch is reported as
// not modelled rather than waved through at full strength. CARS takes two
// photons from its pump, so the pump's envelope counts twice (twoBeamOrders).
// The pulse of a beam as a whole: averaged over its rays where a slanted modulator treats
// them differently, as in a crystal, and else that of any of them (`alone`).
function wholePulse(beam, alone = beam.pulse) {
  const groups = beam.pulse?.gates?.length ? gateGroups(beam) : [];
  return groups.length > 1 ? averagedPulse(groups.map(({ share, pulse }) => [share, pulse])) : alone;
}
// Whether the modulators on two beams ever let pulses of both through that meet. A closed
// one leaves its beam in the list of what the sources send, but no light to work with.
// The rays of a wide beam can reach a slanted modulator while it opens or closes, so it
// is asked of each group of them that its gates treat alike.
function comeTogether(a, b = null, overlap = null) {
  if (!a.pulse?.gates?.length && !b?.pulse?.gates?.length) return true;
  const passing = beam => gateGroups(beam).filter(({ passes }) => passes > 0), ours = passing(a);
  if (!b) return ours.length > 0;
  const theirs = passing(b);
  if (!overlap) return ours.length > 0 && theirs.length > 0;
  return ours.some(one => theirs.some(other => averageThroughGates(mixPulse(one.pulse, other.pulse, { crystalId: null, kind: 'sfg', ...trainTiming(overlap, a.opl) })).passed > 0));
}
// The share that the modulators on a pair leave of what it would make without them, as its
// light carries it: CARS has the train of its pump, and beside a slower train that of the
// pulses that meet, as sum frequency always has. Stimulated Raman follows the donor.
function throughGates(kind, beam, record, partner, timing) {
  if (!beam.pulse?.gates?.length && !partner.pulse?.gates?.length) return 1;
  const mine = record ? wholePulse(record, beam.pulse) : beam.pulse, passed = pulse => averageThroughGates(pulse).passed;
  if (kind === 'srs') return passed(wholePulse(partner));
  if (kind === 'cars' && !(timing?.ratio >= 2)) return passed(mine);
  const met = timing || meetInTime(beam, partner, {}, { records: [record, partner] });
  return passed(mixPulse(mine, wholePulse(partner), { crystalId: null, kind: 'sfg', ...trainTiming(met, beam.opl) }));
}
// `focal` is the share of the signal that this crossing holds.
function channelOverlap(channel, ray, partner, beams, elementId, focal = 1) {
  if (!partner) return { factor: 1, state: 'oneBeam' };
  // The two beams have to be in one place, also where their timing is not checked.
  const own = placedRecord(ray, beams), [lead, theirs] = rolesOf(own || ray, partner, beams, { kind: channel.kind, timed: channel.requireOverlap !== false }), orders = twoBeamOrders(channel.kind, lead.wl, theirs.wl);
  const headOn = channel.kind === 'srs', space = spaceBetween(own, partner, { ...orders, headOn });
  const place = { kind: channel.kind, driverWl: (own || ray).wl, partnerWl: partner.wl, space: space.factor, apartMm: space.apartMm, angleDeg: space.angleDeg };
  // What the pair makes, in watts where the source has a power: by this the readouts
  // choose among several pairs. Two that make the same are told apart by the beams.
  const wattsPer = own ? wattsPerPower(own) : NaN, power = arrivingPower(ray, own) || 0, eff = channel.kind === 'srs' ? channel.transferEff : channel.eff;
  const record = (reading, inTime, gain = 1, timing = null) => {
    const made = power * (Number.isFinite(wattsPer) ? wattsPer : 1) * inTime * space.factor * focal * madeOf(eff, gain) * (inTime > 0 ? throughGates(channel.kind, rayAsBeam(ray, beams), own, partner, timing) : 1);
    recordPair(elementId, channel, [headOf(own || ray, beams), headOf(partner, beams)], own || ray, partner, reading, made);
  };
  if (space.state) {
    record({ ...place, state: space.state }, 0);
    return { factor: 0, state: space.state };
  }
  // Two trains at rates that are not a multiple of each other transfer nothing by
  // stimulated Raman, also where their timing is not checked.
  const unchecked = channel.requireOverlap === false;
  if (unchecked && !(headOn && meetInTime(rayAsBeam(ray, beams), partner, orders, { records: [own, partner], headOn }).unsupported)) {
    // Say that timing was deliberately not checked, rather than leaving the
    // readout to look as if no two-beam signal were there at all.
    const met = headOn ? comeTogether(partner) : comeTogether(own || ray, partner);
    record({ ...place, state: met ? 'ignored' : 'blocked' }, met ? 1 : 0);
    return met ? { factor: space.factor, state: 'ignored' } : { factor: 0, state: 'blocked' };
  }
  const overlap = meetInTime(rayAsBeam(ray, beams), partner, orders, { records: [own, partner], headOn });
  const state = overlap.unsupported ? 'unsupported'
    : overlap.comparable && overlap.factor < MIN_OVERLAP ? 'unsynchronized'
      : (headOn ? comeTogether(partner) : comeTogether(own || ray, partner, overlap)) ? 'mixing' : 'blocked';
  record({
    ...place, skewNs: overlap.skewNs, overlap: overlap.factor,
    repRateMHz: ray.pulse?.repRateMHz ?? null,
    partnerRepRateMHz: partner.pulse?.repRateMHz ?? null,
    ...(overlap.ratio >= 2 ? { ratio: overlap.ratio } : {}), ...(overlap.unknownLength ? { unknownLength: overlap.unknownLength } : {}), state,
  }, state === 'mixing' ? overlap.factor : 0, state === 'mixing' ? trainRatioGain(channel.kind, lead, theirs, overlap) : 1, state === 'mixing' ? overlap : null);
  return { factor: state === 'mixing' ? overlap.factor * space.factor : 0, state, skewNs: overlap.skewNs, timing: overlap };
}

// What a channel of this efficiency makes of a beam, a rate's gain included: never more
// than the beam brings.
const madeOf = (eff, gain) => Math.min(1, (eff ?? 0.1) * gain);
// A two-beam signal between trains at different rates, against the same two
// beams at the faster rate with the same average powers. Only one pulse in n
// of the faster train is met, but each pulse of the slower one carries n times
// the energy, and the signal goes as the k-th power of the slower beam's
// intensity, k the photons it gives (twoBeamOrders): n^(k-1) in all. CARS with
// a picked Stokes keeps its level; with a picked pump it gains n; sum
// frequency and stimulated Raman, one photon from each, keep theirs.
function trainRatioGain(kind, ray, partner, timing) {
  if (!(timing?.ratio >= 2)) return 1;
  const { orderA, orderB } = twoBeamOrders(kind, ray.wl, partner.wl);
  return timing.ratio ** ((timing.slower === 'a' ? orderA : orderB) - 1);
}

// The sum frequency of this beam with every other colour at the specimen. A
// pair is emitted once, by its shorter wavelength, and only while the two
// pulses are there together -- the same rule the crystal's mixing follows.
// Signals here are bounded qualitative proxies that do not deplete the
// excitation, so each pair carries the channel's own authored efficiency
// rather than drawing on a shared budget.
function specimenMixedOutputs(channel, ray, d, data, elementId, origins = null, channelIndex = 0, hit = null) {
  const out = [];
  // Each partner's sum is a light of its own, also beside one of the same colour, and
  // so is each channel's. The samples of one pulse are one partner: numbered as such
  // (`w`), and each with its share of what the pulse makes, as in a crystal.
  const incident = data.incidentBeams || [], whole = new Map(incident.map(beam => [beam, [beam]]));
  for (const samples of pulsesOf(incident)) for (const beam of samples) whole.set(beam, samples);
  const lights = [...new Set(whole.values())], self = { wl: ray.wl, bandKey: bandKey(ray), band: bandOf(ray) };
  const portOf = partner => `${channelIndex}_${lights.indexOf(whole.get(partner))}${partner.bandKey ? `w${whole.get(partner).indexOf(partner)}` : ''}`;
  const shareOf = partner => {
    const all = whole.get(partner).reduce((sum, beam) => sum + (beam.power || 0), 0);
    return all > 0 ? (partner.power || 0) / all : 1;
  };
  const eff = Math.min(1, Math.max(0, channel.eff ?? 1));
  if (!(eff > 0)) return out;
  // Colours are judged between whole pulses: two lasers of one colour stay so behind glass.
  const placed = placedRecord(ray, incident);
  for (const partner of incident) {
    if (placed && headOf(partner, incident) === headOf(placed, incident)) continue;
    const [head, other] = placed ? rolesOf(placed, partner, incident, { kind: 'sfg', timed: channel.requireOverlap !== false }) : [self, headOf(partner, incident)];
    if (other.wl <= head.wl || !mixes(other, head)) continue;   // the shorter beam emits
    const port = portOf(partner);
    const wl = mixWavelength('sfg', ray.wl, partner.wl);
    if (!(wl > 0)) continue;
    const overlap = meetInTime(rayAsBeam(ray, data.incidentBeams), partner, {}, { records: [placedRecord(ray, data.incidentBeams), partner] });
    const focal = (Number.isFinite(origins?.share) ? origins.share : 1) * shareOf(partner);
    const gate = channelOverlap(channel, ray, partner, data.incidentBeams, elementId, focal).factor;
    if (!(gate > 0)) continue;
    const tint = channelColor(channel, wl);
    // One ray emits it for the whole beam, so it carries what all its rays make.
    const driving = arrivingPower(ray, placedRecord(ray, incident)), power = Number.isFinite(driving) ? driving * eff * gate * focal : undefined;
    const forward = ray.intensity * eff * gate * focal;
    // This light exists only while both pulses are there, so it is the pair's
    // train -- not the driving beam's, whose duration and transform-limited
    // claim are not this signal's.
    const own = placedRecord(ray, incident), pulse = mixPulse(own ? wholePulse(own, ray.pulse) : ray.pulse, wholePulse(partner), {
      arrivingFs: arrivingFs(own, partner), crystalId: elementId, kind: 'sfg', wl, ...trainTiming(overlap, madeAtMm(ray, hit, own)),
    });
    const child = {
      d, wl, bw: 0, spec: null, pol: undefined, stokes: null, pulse,
      gdd: 0, groupDelayDifferenceFs: 0,
      photons: photonsFrom({ pulse, originId: ray.originId, pair: mixedIdentity(own || ray, partner) }, [ray, 1], [partner, 1]),
      color: tint, sourceId: elementId, intensity: forward, power, sample: null, sampleCount: 1, sampleGrid: null, tag: `sfg${port}`,
      ...(origins?.forward ? { origin: origins.forward, oplShift: origins.forwardShift } : {}),
    };
    out.push(child);
    if (channel.epi) {
      const ratio = Math.min(1, Math.max(0, channel.epiRatio ?? 0.15));
      if (ratio > 0) {
        out.push({
          ...child,
          d: { x: -d.x, y: -d.y },
          intensity: forward * ratio,
          power: power === undefined ? undefined : power * ratio,
          tag: `esfg${port}`,
          ...(origins?.epi ? { origin: origins.epi, oplShift: origins.epiShift } : {}),
        });
      }
    }
  }
  return out;
}

// The incident beam a two-beam channel pairs a beam with, judged by the channel's own
// gates in space and time (twoBeamOrders: CARS weighs its pump twice), so the
// choice and what is made of it never disagree. `record` is the probe record of
// `beam`, and `timed` says whether the channel asks for overlap in time. Shared with
// the inspector's warning.
// A pulse that glass or a metalens split into colours is one beam to a specimen's two-beam
// channels, and stands for itself by the colour that holds most of it. This is the list
// they all choose from, also for what their panels say.
const pulseHeads = new WeakMap();   // a list of probe beam records -> each of them -> { head: the one that stands for its pulse, power: of the whole pulse, samples: its colours }
const pulseFacts = new WeakMap();   // the same for the record of light made in the sketch
function headsOf(beams) {
  if (!pulseHeads.has(beams)) {
    const heads = new Map(beams.map(beam => [beam, { head: beam, power: beam.power, samples: [beam] }]));
    for (const samples of pulsesOf(beams)) {
      const head = samples.reduce((best, one) => ((one.power || 0) > (best.power || 0) + 1e-12 ? one : best)), power = samples.reduce((sum, one) => sum + (one.power || 0), 0);
      for (const one of samples) heads.set(one, { head, power, samples });
    }
    pulseHeads.set(beams, heads);
  }
  return pulseHeads.get(beams);
}
const factsOf = (beam, beams) => headsOf(beams || NO_BEAMS).get(beam) || pulseFacts.get(beam) || { head: beam, power: beam?.power, samples: [beam] };
const NO_BEAMS = [];
const headOf = (beam, beams) => factsOf(beam, beams).head;
export const wholeBeams = beams => [...new Set([...headsOf(beams || NO_BEAMS).values()].map(({ head }) => head))];
// How much two colours can make together: where they meet, when, and past which gates. One
// that meets the other in space but not in time, or only behind a closed modulator, still
// says more than one that misses it.
function colourFit(a, b, { kind, timed = true } = {}) {
  const orders = twoBeamOrders(kind, a.wl, b.wl), headOn = kind === 'srs', space = spaceBetween(a, b, { ...orders, headOn });
  if (space.state) return { fit: 0, works: false };
  const time = timed ? meetInTime(a, b, orders, { records: [a, b], headOn }) : null, late = time?.unsupported || (time?.comparable && time.factor < MIN_OVERLAP);
  const open = late || !time || headOn ? comeTogether(a) && comeTogether(b) : comeTogether(a, b, time);
  return { fit: (a.power || 0) * (b.power || 0) * space.factor * (late ? 1e-6 : time ? time.factor : 1) * (open ? 1 : 1e-9), works: !late && open, shut: !late && !open };
}
// Whether the colours of a pulse still travel on top of each other: each overlaps the
// strongest at least by half. A lens or a grating can take them apart.
const coloursInOnePlace = new WeakMap();   // the strongest colour of a pulse -> whether they do
function inOnePlace([head, ...others]) {
  if (!others.length) return true;
  if (!coloursInOnePlace.has(head)) coloursInOnePlace.set(head, others.every(one => { const { state, factor } = spaceBetween(head, one, { headOn: true }); return !state && factor >= 0.5; }));
  return coloursInOnePlace.get(head);
}
// Of two lists of colours, the pair that can make most; the first of each, the strongest of
// its pulse, stay as long as they make at least half as much. The third value says whether
// the pulses act as wholes: the colours of each are in one place, and the strongest of both
// work together. Where no colours do, they stay wholes only if a modulator is what stops the
// strongest, or if they are of one colour, which is all there is to say of them. Else each
// colour counts for itself, as a beam of its own.
function fittest(ours, theirs, how) {
  const first = [ours[0], theirs[0]], whole = inOnePlace(ours) && inOnePlace(theirs);
  if (ours.length < 2 && theirs.length < 2) return [...first, true];
  const { fit: its, works, shut } = colourFit(...first, how);
  if (works && its >= (first[0].power || 0) * (first[1].power || 0) / 2) return [...first, whole];
  let best = { pair: first, fit: its }, any = works;
  for (const a of ours) for (const b of theirs) {
    const { fit, works: able } = colourFit(a, b, how);
    any ||= able;
    if (mixes(a, b) && fit > best.fit * (1 + 1e-9)) best = { pair: [a, b], fit };
  }
  return [...(its >= best.fit / 2 ? first : best.pair), whole && (works || (!any && (shut || !mixes(...first))))];
}
const strongestFirst = ({ head, samples }) => [head, ...samples.filter(one => one !== head)];
// The colours that stand for two pulses beside each other. By them it is settled whether the
// two mix, and which is the pump and which the Stokes: normally the strongest of each, also
// where their spectra overlap. Where a lens or a grating spread a pulse out and that colour
// is not there, the ones that are.
export function standInsOf(a, b, beams, how) {
  if (!beamPlaces.has(a) || !beamPlaces.has(b)) return [headOf(a, beams), headOf(b, beams), true];
  return fittest(strongestFirst(factsOf(a, beams)), strongestFirst(factsOf(b, beams)), how);
}
// Who is the pump and who the Stokes beam when these two colours meet: as their pulses, as
// long as those act as wholes, else the two colours themselves. The colours of a pulse that
// is spread out can lie on both sides of the other beam.
function rolesOf(a, b, beams, how) {
  const [ours, theirs, together] = standInsOf(a, b, beams, how);
  return together ? [ours, theirs] : [a, b];
}
// The beams that this one can mix with, whose own pulse is none of them, each given by the
// colour that stands for it beside this one. Of a pulse that is spread out that is one on
// either side of this beam's colour, for what this beam does as a pump and as a Stokes beam.
function partnersOf(beam, beams, how = {}) {
  const own = headOf(beam, beams), others = wholeBeams(beams).filter(other => other !== own);
  if (!beamPlaces.has(beam)) return others.filter(other => mixes(other, own));
  return others.flatMap(other => {
    const [theirs, ours, together] = standInsOf(other, beam, beams, how), colours = strongestFirst(factsOf(other, beams));
    if (together) return mixes(theirs, ours) ? [fittest([beam], colours, how)[1]] : [];
    const able = colours.filter(one => mixes(one, beam)), sides = how.kind === 'srs' ? [able] : [able.filter(one => one.wl > beam.wl), able.filter(one => one.wl < beam.wl)];
    const best = sides.filter(side => side.length).map(side => fittest([beam], side, how)[1]), there = best.filter(one => colourFit(beam, one, how).fit > 0);
    return there.length ? there : best.slice(0, 1);
  });
}
function bestPartner(kind, beam, beams, record, timed, eff) {
  // The shorter wavelength of a pair drives it, so a beam looks for a longer one first.
  // Of those it meets, the longest is its partner, as long as it meets that one at
  // least half as well as any other: a beam that only just touches the spot does not
  // take the place of one that is there. Only a pair that passes both gates competes;
  // where none does, the one to say so of is found among those that meet.
  const rated = partnersOf(record || beam, beams, { kind, timed }).map(other => {
    const [lead, theirs] = record ? rolesOf(record, other, beams, { kind, timed }) : [beam, headOf(other, beams)];
    const orders = twoBeamOrders(kind, lead.wl, theirs.wl), how = { records: [record, other], headOn: kind === 'srs' }, space = spaceBetween(record, other, { ...orders, headOn: how.headOn });
    const overlap = timed ? meetInTime(beam, other, orders, how) : null, inTime = !overlap ? 1 : overlap.unsupported ? 0 : overlap.factor;
    // Between two of one colour, the one that more is made with, then the shorter pulse.
    const made = (space.state ? 1 : space.factor) * inTime * madeOf(eff, overlap ? trainRatioGain(kind, lead, theirs, overlap) : 1);
    const open = kind === 'srs' || !overlap ? comeTogether(other) : inTime === 0 || comeTogether(record || beam, other, overlap);
    return { other, wl: theirs.wl, later: theirs.wl > lead.wl, made, met: !space.state, makes: !space.state && open && inTime > 0 && !(overlap?.comparable && inTime < MIN_OVERLAP), share: (space.state ? 1 : space.factor) * inTime };
  });
  const near = [rated.filter(one => one.makes), rated.filter(one => one.met), rated].find(list => list.length) || [], longer = near.filter(({ later }) => later);
  const list = longer.length ? longer : near, most = Math.max(0, ...list.map(({ share }) => share));
  // One colour is all that lies within the separation of the longest.
  const able = list.filter(({ share }) => share >= most / 2), longest = Math.max(...able.map(({ wl }) => wl));
  return able.filter(({ wl }) => longest - wl < MIXING_MIN_SEPARATION_NM).reduce((best, one) => (!best || ahead(one, best) ? one : best), null);
}
// Between two that make the same, the beams themselves decide, never the order in which
// the sources are drawn: < 0 where the first is the one to read.
function byFacts(one, other) {
  const facts = beam => [beam.wl, beam.pulse?.pulseWidthFs || 0, -(beam.power || 0), beam.opl || 0];
  const [a, b] = [facts(one), facts(other)], i = a.findIndex((x, k) => Math.abs(x - b[k]) > 1e-9);
  return i < 0 ? (String(one.key) < String(other.key) ? -1 : String(one.key) > String(other.key) ? 1 : 0) : a[i] - b[i];
}
const ahead = (one, best) => (Math.abs(one.made - best.made) > 1e-9 ? one.made > best.made : byFacts(one.other, best.other) < 0);
export const twoBeamPartner = (kind, beam, beams, record = beam, timed = true, eff = 1) => bestPartner(kind, beam, beams, record, timed, eff)?.other ?? null;
// The same, but only one that light is made with.
const partnerThatMakes = (kind, beam, beams, timed) => { const best = bestPartner(kind, beam, beams, beam, timed, 1); return best?.makes ? best.other : null; };

// Among the beams this one meets, if any of another colour does.
const mixingPartner = (ray, incidentBeams, channel) => twoBeamPartner(channel.kind, rayAsBeam(ray, incidentBeams), incidentBeams, placedRecord(ray, incidentBeams), channel.requireOverlap !== false, channel.eff);

// The drawing color of one signal channel: true to its own wavelength by
// default, or a custom tint so several channels can be told apart on a busy
// multimodal sketch. Mirrors the laser's own auto/custom color toggle.
export function channelColor(channel, wl) {
  return channel.autoColor === false && channel.color ? channel.color : wavelengthToColor(wl);
}

// What one emission channel actually radiates: its band and how strongly it
// is driven. A named fluorophore emits its own band and is excited according
// to how well the beam matches its absorption; "custom" keeps the generic
// behavior of absorbing whatever arrives and emitting a line one Stokes
// offset above it. Returns null when nothing is emitted at all.
export function specimenEmission(channel, rayWl, incidentWls) {
  const order = EMISSION_ORDER[channel.kind];
  if (!order) return null;
  const excitation = drivingExcitationWl(incidentWls) ?? rayWl;
  const spec = fluorophoreSpec(channel.fluorophore);
  const gain = fluorophoreAbsorption(channel.fluorophore, excitation, order);
  if (spec) {
    // A dye emits its own band wherever it is excited from; only how
    // strongly changes. A manual wavelength still overrides the label.
    const wl = channel.autoWl === false ? channel.wl : spec.emPeak;
    if (!(wl > excitation / order)) return null;
    return { wl, bw: spec.emFwhm, spec: gaussianSpectrum(wl, spec.emFwhm), gain };
  }
  const wl = specimenSignalWl(channel, rayWl, incidentWls);
  return wl > 0 ? { wl, bw: 0, spec: null, gain: 1 } : null;
}

export function specimenSignalWl(channel, rayWl, incidentWls) {
  if (!(rayWl > 0)) return null;
  if (channel.kind === 'shg') return rayWl / 2;
  if (channel.kind === 'thg') return rayWl / 3;
  // Incoherent emission: one photon (fluorescence) or several combined
  // (2PEF/3PEF) are absorbed and one longer-wavelength photon comes back
  // out. The emitted photon must be the less energetic one, so a manual
  // wavelength below excitation/order is unphysical and emits nothing —
  // the inspector warns about exactly this case (see channelWarning).
  const order = EMISSION_ORDER[channel.kind];
  if (order) {
    const excitation = drivingExcitationWl(incidentWls) ?? rayWl;
    const floor = excitation / order;
    if (channel.autoWl === false) return channel.wl > floor ? channel.wl : null;
    return floor + EMISSION_OFFSET_NM;
  }
  if (!MIXING_KINDS.has(channel.kind)) return null;
  if (channel.kind === 'cars' && channel.autoWl === false) return channel.wl > 0 ? channel.wl : null;
  const partners = (incidentWls || []).filter(w => w > 0 && Math.abs(w - rayWl) >= MIXING_MIN_SEPARATION_NM);
  if (!partners.length) return null;
  // Emit once per pair rather than once per ray: only the shorter-wavelength
  // (pump) beam of a pair drives the mixing, so a two-colour spot produces
  // one anti-Stokes/sum-frequency signal, not one from each beam.
  const partner = partners.reduce((a, b) => (b > a ? b : a), partners[0]);
  if (rayWl > partner) return null;
  return channel.kind === 'sfg' ? sumFrequencyWl(rayWl, partner) : carsAntiStokesWl(rayWl, partner);
}

function fiberEndDirection(pts, end, outward = false) {
  const j = end === 0 ? 0 : pts.length - 1;
  const step = end === 0 ? 1 : -1;
  const e = pts[j];
  for (let i = j + step; i >= 0 && i < pts.length; i += step) {
    const q = pts[i];
    const v = outward ? sub(e, q) : sub(q, e);
    if (Math.hypot(v.x, v.y) > 1e-6) return norm(v);
  }
  return null;
}

function polylineLength(pts) {
  let length = 0;
  for (let i = 0; i < pts.length - 1; i++) length += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return length;
}

function buildSurfaces(elements, beams) {
  const list = [];
  let sid = 0;
  for (const el of elements) {
    const def = registry[el.type];
    if (!def || !def.surfaces) continue;
    for (const s of def.surfaces(el)) {
      const a = toWorld(el, s.x1, s.y1);
      const b = toWorld(el, s.x2, s.y2);
      const data = { ...(s.data || {}) };
      if (data.arcPoint) {
        const through = toWorld(el, data.arcPoint.x, data.arcPoint.y);
        const arc = circularArcThrough(a, through, b);
        if (arc) data.arc = arc;
        delete data.arcPoint;
      }
      // A beam displacer's optic axis, from a point on it in the element's
      // own frame, and its centre, which tells each face's outside.
      if (s.kind === 'uniaxial') {
        const o = toWorld(el, 0, 0);
        data.centre = o;
      }
      if (data.axisLocal) {
        data.axis = norm(sub(toWorld(el, data.axisLocal.x, data.axisLocal.y), toWorld(el, 0, 0)));
        delete data.axisLocal;
      }
      list.push({
        id: sid++,
        a, b, kind: s.kind, data, el,
      });
    }
  }
  // fiber connectors: the tip face couples (or blocks) the beam, the body absorbs
  for (const b of beams || []) {
    if (b.kind !== 'fiber' || b.pts.length < 2) continue;
    const W = (b.width || 4) + 6;
    for (const end of [0, 1]) {
      const e = b.pts[end === 0 ? 0 : b.pts.length - 1];
      const dir = fiberEndDirection(b.pts, end); // into the cable
      if (!dir) continue;
      const pn = perp(dir);
      const e2 = add(e, mul(dir, 15));
      const c1 = add(e, mul(pn, W / 2)), c2 = add(e, mul(pn, -W / 2));
      const c3 = add(e2, mul(pn, W / 2)), c4 = add(e2, mul(pn, -W / 2));
      list.push({ id: sid++, a: c1, b: c2, kind: 'fiberin', data: { beam: b, end }, el: null });
      list.push({ id: sid++, a: c1, b: c3, kind: 'absorb', data: {}, el: null });
      list.push({ id: sid++, a: c2, b: c4, kind: 'absorb', data: {}, el: null });
      list.push({ id: sid++, a: c3, b: c4, kind: 'absorb', data: {}, el: null });
    }
  }
  return list;
}

// rays emitted from the far end of a fiber that received light.
// Each end has its own output spec (out0 / out1), so behavior can differ
// between the two connectors and coupling works in both directions.
// The argon capillary, for one coupled batch of light. Four outcomes:
//  - no coupled pulse energy: the fiber stays dark (`dark`);
//  - outside the Peck–Fisher data (468–2059 nm): no argon dispersion is
//    claimed; the light continues geometrically with a caveat, never with the
//    ordinary fiber's group index and β₂ passed off as argon's;
//  - the Kerr solver accepts the pulse: a sampled field and its spectrum
//    replace the incoming ones (with Kerr off this is linear propagation within the β₂ model
//    of the same field);
//  - the solver refuses, or the pulse is not one it can take: the light
//    continues with argon's linear β₂ only, its old field cleared, and every
//    downstream readout carries LINEAR_ONLY -- including the spectrum, which
//    self-phase modulation would have changed and this continuation does not.
function hollowCoreEmission(c, b, lengthMm, lossDbPerM) {
  const coefficients = hollowCoreCoefficients(b, c.wl);
  const kerr = b.kerrEnabled !== false;
  if (!coefficients) {
    hollowReadings.set(b.id, { ok: false, state: 'outOfRange', reason: ARGON_OUT_OF_RANGE, kerr });
    return {
      output: { ng: 1, gddFs2: 0, ...(c.pulse ? { pulse: { ...c.pulse, field: null, fieldIssue: ARGON_OUT_OF_RANGE } } : {}) },
      approximation: ARGON_OUT_OF_RANGE,
    };
  }
  const linear = { ng: coefficients.groupIndex, gddFs2: coefficients.beta2Fs2PerM * lengthMm / 1000 };
  const pulse = c.pulse;
  if (!pulse) {
    // Continuous light carries no pulse energy for a Kerr phase to build on:
    // at CW powers the nonlinear phase is negligible, so linear is the answer.
    hollowReadings.set(b.id, { ok: false, state: 'cw', reason: 'Continuous light: argon dispersion only; no pulse for the Kerr model.', coefficients, kerr });
    return { output: linear };
  }
  // Mixed light brings the watts of both its lasers; its pulse record names one.
  const energyJ = (c.paidBy ? wattsPerPower(c) : pulse.avgPowerW) * (c.capillaryPower ?? c.power) / (pulse.repRateMHz * 1e6);
  if (Number.isFinite(energyJ) && energyJ <= 0) {
    hollowReadings.set(b.id, { ok: false, state: 'noEnergy', reason: 'No coupled pulse energy.', energyJ, coefficients, kerr });
    return { dark: true };
  }
  // A refusal keeps whatever was already unknown upstream: an earlier
  // fiber's reason and caveat are not replaced by this one's.
  const refuse = reason => {
    hollowReadings.set(b.id, { ok: false, state: 'linearOnly', reason, energyJ, coefficients, kerr });
    return {
      output: { ...linear, pulse: { ...pulse, field: null, fieldIssue: pulse.fieldIssue || LINEAR_ONLY } },
      approximation: c.approximation || LINEAR_ONLY,
    };
  };
  // Light whose temporal state is already unknown -- a refused or
  // out-of-range capillary upstream, a generated continuum -- cannot become
  // an intact Gaussian again just because this solver could run on its
  // source's settings. That holds with Kerr off as well as on.
  if (pulse.fieldIssue || c.approximation || pulse.durationUnknown) {
    return refuse('The light arriving is already unavailable as a computed pulse upstream, so no field is built from it.');
  }
  // The solver starts from a transform-limited Gaussian of the spectrum's
  // width. A chirped laser's pulse record carries that limit and its signed
  // GDD; the GDD becomes part of the initial phase, once.
  const sourceGdd = pulse.transformLimited !== true && Number.isFinite(pulse.inputGddFs2) ? pulse.inputGddFs2 : 0;
  const referenceWidth = pulse.transformLimited === true ? pulse.pulseWidthFs
    : Number(pulse.transformLimitFs) > 0 && Number.isFinite(pulse.inputGddFs2) ? Number(pulse.transformLimitFs) : NaN;
  const expectedBandwidth = transformLimitedBandwidthNm(referenceWidth, c.wl);
  const intactSpectrum = Number.isFinite(referenceWidth) && c.spec?.kind === 'gauss' && Math.abs(c.spec.center - c.wl) < 1e-6
    && Math.abs(c.spec.fwhm - expectedBandwidth) <= 1e-6 * Math.max(1, expectedBandwidth);
  if (!Number.isFinite(energyJ)) return refuse('The pulse energy of this light is not known, so the Kerr phase cannot be computed.');
  if (!intactSpectrum || pulse.pulseShape !== 'gauss' || pulse.field
    || pulse.spectrumReshaped || pulse.arrivalsApart || c.incompatibleEnvelope) {
    return refuse('The Kerr model needs one unsplit Gaussian pulse train with its spectrum intact and its phase known — transform-limited or a laser\'s authored chirp (500–1800 nm).');
  }
  const input = {
    pulseWidthFs: referenceWidth, energyJ, wavelengthNm: c.wl, lengthM: lengthMm / 1000,
    ...coefficients, lossDbPerM, inputGddFs2: sourceGdd + (c.gdd || 0),
  };
  const key = JSON.stringify({ ...input, sourceGdd });
  let result = hollowCache.get(key);
  if (!result) {
    result = propagateEnvelope(input);
    // The ray carries only the path's GDD, never the source's, so the field
    // is referred to the same frame: downstream elements then add to it and
    // the detector's GDD selects the right phase.
    if (result.ok && sourceGdd) {
      result = { ...result, field: { ...result.field, referenceGddFs2: result.field.referenceGddFs2 - sourceGdd } };
    }
    if (result.ok && result.maxPeakPowerW / coefficients.effectiveAreaM2 > 5e17) {
      result = { ok: false, reason: 'Peak intensity exceeds the Kerr-only model bound (5 × 10¹³ W/cm²); ionization is not modeled.' };
    }
    if (hollowCache.size >= 24) hollowCache.clear();
    hollowCache.set(key, result);
  }
  if (!result.ok) return refuse(result.reason);
  hollowReadings.set(b.id, { ...result, state: kerr ? 'field' : 'kerrOff', coefficients, energyJ, kerr });
  return {
    output: {
      ...linear,
      // The field already contains the capillary's GDD; the ray's own GDD
      // still accumulates it so downstream elements add to the right total.
      pulse: {
        ...pulse, field: result.field, fieldIssue: null,
        fieldReferencePower: c.power * 10 ** (-(lossDbPerM * lengthMm / 1000) / 10),
        transformLimited: false, pulseShape: 'sampled',
      },
      spec: result.spectrum, bw: spectrumStats(result.spectrum).fwhm,
    },
  };
}

// Adds one fiber coupling to another of the same light at the same end:
// the power adds, and so does every history and caveat among them. Merged
// light is one envelope only if it agrees in wavelength, spectrum, dispersion
// and path; the argon capillary's Kerr model refuses anything else.
// How many fibers light has been through: `[count, share of its power]`, as arms
// that merge in one fiber may have come through different numbers of them.
const fiberHopsOf = light => light.fiberHops || [[0, 1]];
function mergedFiberHops(a, b) {
  const watts = light => (light.power > 0 ? light.power : 0), total = watts(a) + watts(b);
  const shares = new Map();
  for (const light of [a, b]) for (const [count, share] of fiberHopsOf(light)) shares.set(count, (shares.get(count) || 0) + share * (total > 0 ? watts(light) / total : 0.5));
  return [...shares];
}
// The first and last path among the couplings merged into one, in mm. A hair over a
// millimetre, so that rounding does not decide about arrivals exactly that far apart.
const ARRIVALS_APART_MM = 1 + 1e-6;
const arrivalSpan = light => light.rayOpls || [light.rayOpl ?? light.opl ?? 0, light.rayOpl ?? light.opl ?? 0];
function mergeCoupling(into, c) {
  if (into.fiberHops || c.fiberHops) into.fiberHops = mergedFiberHops(into, c);
  into.incompatibleEnvelope ||= Boolean(c.incompatibleEnvelope) || c.wl !== into.wl || c.spec !== into.spec
    || Math.abs((c.gdd || 0) - (into.gdd || 0)) > 1e-6 || Math.abs((c.rayOpl ?? c.opl ?? 0) - (into.rayOpl ?? into.opl ?? 0)) > 1e-4;
  // One relaunch stands for arrivals more than a millimetre apart: a capillary
  // further on must still know that this is not one envelope.
  // The distance is the real one, from the first arrival to the last of all that
  // are merged here, whichever order they come in.
  const [first, last] = arrivalSpan(into), [cFirst, cLast] = arrivalSpan(c);
  into.rayOpls = [Math.min(first, cFirst), Math.max(last, cLast)];
  if (into.pulse && (c.pulse?.arrivalsApart || into.rayOpls[1] - into.rayOpls[0] > ARRIVALS_APART_MM)) into.pulse = { ...into.pulse, arrivalsApart: true };
  if (into.paidBy || c.paidBy) into.paidBy = paidByParts(into.originId, [[into, into.power], [c, c.power]]);
  // Light of unknown power adds nothing, and does not make the sum zero.
  if (Number.isFinite(c.power)) into.power = (Number.isFinite(into.power) ? into.power : 0) + c.power;
  into.parametricPath = unionPath(into.parametricPath, c.parametricPath);
  if (into.from && c.from) into.from = [...addRays(new Map(into.from), c.from)].map(([stage, those]) => [stage, [...those]]);
  into.approximation ||= c.approximation || null;
  // Step P3: light of both beams of a crystal's split, coupled in one state,
  // carries both records.
  if (c.crystalBranches?.length) {
    const seen = new Set((into.crystalBranches || []).map(b => `${b.split}|${b.branch}`));
    into.crystalBranches = [...(into.crystalBranches || []), ...c.crystalBranches.filter(b => !seen.has(`${b.split}|${b.branch}`))];
    if (c.crystalHistory && !(into.crystalHistory || '').includes(c.crystalHistory)) into.crystalHistory = `${into.crystalHistory || ''}${c.crystalHistory}`;
  }
  // Step T2: light of two routes merged in one relaunch has no single route.
  if ((into.pathRoute || '') !== (c.pathRoute || '') || c.routeAmbiguous) into.routeAmbiguous = true;
  // One relaunch carries one group path: it is kept only where every merged
  // coupling arrived with the same known one, and is otherwise unavailable.
  if (into.groupPathMm !== null && !(Number.isFinite(into.groupPathMm) && Number.isFinite(c.groupPathMm)
      && Math.abs(into.groupPathMm - c.groupPathMm) <= MERGED_PATH_TOLERANCE_MM)) {
    into.groupPathMm = null;
    into.pathNotes = [...(into.pathNotes || []).filter(note => note.text !== PATH_NOTES.mergedDelay), { text: PATH_NOTES.mergedDelay, from: 0 }];
  }
  // A summed cavity loop's factor, which decides how far faint light is
  // followed: the larger one keeps every merged share followed.
  into.loopSum = Math.max(into.loopSum || 1, c.loopSum || 1);
  // Only the central ray carries a beam parameter (step G1); the merged
  // emission came in with one if any of its couplings did.
  into.beamCarried ||= Boolean(c.beamCarried);
}

// Some couplings as the one beam they are, with the dispersion of all of them.
function couplingsBeam(rays) {
  const weight = ray => Math.max(0, Number(ray.power) || 0), sum = of => rays.reduce((all, ray) => all + weight(ray) * (of(ray) || 0), 0), gdds = rays.map(ray => ray.gdd || 0);
  return { ...rays[0], oplWeight: sum(() => 1), gddSum: sum(ray => ray.gdd), spreadSum: sum(ray => ray.groupDelayDifferenceFs), gddRange: [Math.min(...gdds), Math.max(...gdds)] };
}
// The arm of a split pulse each coupling belongs to, as text for its emission
// key. Two arms are copies: the same sampling ray, with the same wavelength,
// comes by two routes, at two times, and each keeps its own. Parts of one beam
// (the lenslets of an array, the sides of a notch, colours that a grating sent
// different ways) come by routes of their own too, but share no ray or arrive
// with it. A fiber numbers its rays anew, so light that came through different
// fibers is told by when it arrives alone. Arms are told apart over the whole beam: rays of a wide one
// can differ in path by more than its arms do. Steady light has no arrival,
// and scattered or emitted light comes by a route for each ray.
// The rays of one route also differ in path, and arrive together when their
// power does, as at a crystal: `oplOf` is that mean, for each wavelength. Where a part
// of them is late they arrive twice, as there (arrival-split.js), and `partOf` names
// which of the two a coupling is of.
// Mixed light has come by the ways of both beams it is made of, too: one ray can bring the
// light it made with two arms of the other beam.
function pulseArms(couplings) {
  const routeOf = c => `${withoutSampleMarks(c.pathRoute || '')}${pairOf(c) ? `>${pairOf(c).train}:${pairOf(c).route}` : ''}`;
  const timed = c => Boolean(c.pulse && !c.incoherent && !c.speckle);
  const lights = new Map(), paths = new Map();
  const lightOf = c => `${c.beam.id}:${c.end}:${c.originId || ''}:${c.pulse.sourceId || ''}`;
  const pathKey = c => `${lightOf(c)}|${routeOf(c)}|${Number(c.wl || 0).toFixed(6)}`;
  for (const c of couplings) {
    if (!timed(c)) continue;
    const light = lightOf(c), power = Math.max(0, Number(c.power) || 0);
    for (const key of [pathKey(c), `${light}|${routeOf(c)}`]) {
      if (!paths.has(key)) paths.set(key, { power: 0, sum: 0, rays: [] });
      const path = paths.get(key);
      path.rays.push(c);
      path.power += power;
      path.sum += power * (c.opl || 0);
    }
    if (!lights.has(light)) lights.set(light, new Map());
    const routes = lights.get(light), route = routeOf(c);
    if (!routes.has(route)) routes.set(route, new Map());
    const ray = `${c.sample}|${Number(c.wl || 0).toFixed(6)}`;
    if (!routes.get(route).has(ray)) routes.get(route).set(ray, c.opl || 0);
  }
  const meanOf = (key, without) => { const path = paths.get(key); return path?.power > 0 ? path.sum / path.power : without; };
  // Which arrival of its beam each coupling is of, where there is more than one.
  const arrivals = new Map(), untold = new Set();
  for (const c of couplings) {
    const path = timed(c) && paths.get(pathKey(c));
    if (!path || path.told) continue;
    path.told = true;
    const beam = path.rays.map(ray => ({ place: ray.sample, path: ray.opl, weight: ray.power, ...ray.crossing })), length = { apartMm: pulseLengthMm(couplingsBeam(path.rays)) };
    const found = c.pulse.repRateMHz > 0 && splitArrivals(beam, length);
    // Too few rays to tell the parts: they stay one emission, but not one pulse for a capillary.
    if (!found && mayArriveApart(beam, length)) for (const ray of path.rays) untold.add(ray);
    (found || []).forEach(({ path: opl, rays }, i) => { for (const ray of rays) arrivals.set(path.rays[ray], { opl, name: `:arrival${i + 1}` }); });
  }
  const arms = new Map();
  const apart = (a, b) => Math.abs(a - b) > MERGED_PATH_TOLERANCE_MM;
  for (const [light, routes] of lights) {
    const known = [];
    for (const [route, rays] of routes) {
      const fibers = (route.match(/[^>]*:fiber/g) || []).join('>'), arrival = meanOf(`${light}|${route}`, [...rays.values()][0]);
      let arm = known.find(other => (other.fibers === fibers
        ? ![...rays].some(([ray, opl]) => other.rays.has(ray) && apart(other.rays.get(ray), opl))
        : !apart(other.arrival, arrival)));
      if (!arm) known.push(arm = { name: known.length ? `:arm${known.length}` : '', fibers, arrival, rays: new Map() });
      for (const [sample, opl] of rays) if (!arm.rays.has(sample)) arm.rays.set(sample, opl);
      arms.set(`${light}|${route}`, arm.name);
    }
  }
  return {
    armOf: c => (timed(c) ? arms.get(`${lightOf(c)}|${routeOf(c)}`) : ''),
    oplOf: c => arrivals.get(c)?.opl ?? (timed(c) ? meanOf(pathKey(c), c.opl) : c.opl),
    partOf: c => arrivals.get(c)?.name || '',
    mayBeApart: c => untold.has(c),
  };
}

// What makes two fiber couplings different light, beyond where and when they
// arrive: polarization, spectrum, dispersion (GDD and the band's delay
// spread), the gates on the pulse train and any caveat. The relaunch carries
// one state for all the power merged into it, so couplings that disagree on
// any of this must not share an emission: a half-wave plate on half of a
// beam, or a compressor catching part of it, would otherwise hand the whole
// beam the first sample's polarization or GDD (Andrea, #195). Numbers are
// compared to nine significant figures, GDD to 0.001 fs².
function couplingStateKey(c) {
  const r = v => (Number.isFinite(v) ? Number(v.toPrecision(9)) : v ?? null);
  const spec = c.spec ? JSON.stringify(c.spec, (k, v) => (typeof v === 'number' ? r(v) : v)) : null;
  const gates = (c.pulse?.gates || []).map(g => [r(g.opl), r(g.frequencyMHz), r(g.duty), r(g.phaseNs), g.shape || '',
    r(g.depth), r(g.high), r(g.low), r(g.symmetry), Boolean(g.invert)]);
  return JSON.stringify([
    polarizationKey(c), c.pulseBorrowed === true, spec, r(c.bw || 0), Math.round((Number(c.gdd) || 0) * 1000),
    Math.round((Number(c.groupDelayDifferenceFs) || 0) * 1000), gates, c.approximation || null,
    c.incoherent === true,
  ]);
}

function fiberEmissionRays(c) {
  const b = c.beam, pts = b.pts;
  const outEnd = c.end === 0 ? 1 : 0;
  const j = outEnd === 0 ? 0 : pts.length - 1;
  const e = pts[j];
  const dir = fiberEndDirection(pts, outEnd, true); // out of the connector
  if (!dir) return [];
  // Just past the tip, not visually clear of it: nearestHit() already
  // ignores any surface within 0.05 mm of a ray's own origin, so this only
  // needs to clear that margin, not the fiber's drawn body. The old 2 mm
  // push left a visible dead gap between the connector and where the beam
  // appeared to start.
  const o = add(e, mul(dir, 0.1));
  const cfg = b['out' + outEnd] || { mode: b.outMode || 'diverge', na: b.na, focal: b.focal, dia: b.outDia };
  const K = 9, rays = [];
  let ng = Math.min(2.2, Math.max(1, b.groupIndex || 1.468));
  let lossDbPerM = Math.min(100, Math.max(0, b.lossDbPerM ?? 0.2));
  // A capillary's loss follows its core and the wavelength unless set by hand.
  let capillaryLoss = null;
  if (b.fiberModel === 'argon') {
    capillaryLoss = capillaryLossDbPerM(b, c.wl, lossDbPerM);
    // A computed loss is the model's, whatever its size: a narrow, short
    // capillary can exceed the manual field's 100 dB/m, and capping it would
    // deliver energy the model says is lost. Only a typed value is bounded,
    // by its input field.
    if (capillaryLoss.model === 'manual') lossDbPerM = Math.min(100, Math.max(0, capillaryLoss.totalDbPerM));
    else if (Number.isFinite(capillaryLoss.totalDbPerM) && capillaryLoss.totalDbPerM >= 0) lossDbPerM = capillaryLoss.totalDbPerM;
  }
  // A set physical length stands for cable coiled out of the drawing: it
  // sets delay, loss and dispersion together, and the drawing stays put.
  let { lengthMm, gddFs2 } = fiberPropagation(b, polylineLength(pts));
  let pulse = c.pulse, spec = c.spec || null, bw = c.bw || 0;
  let approximation = c.approximation || null;
  if (b.fiberModel === 'argon') {
    const hollow = hollowCoreEmission(c, b, lengthMm, lossDbPerM);
    const reading = hollowReadings.get(b.id);
    if (reading) hollowReadings.set(b.id, { ...reading, loss: { ...capillaryLoss, totalDbPerM: lossDbPerM } });
    if (hollow.dark) return [];
    ({ ng, gddFs2, pulse, spec, bw } = { ng, gddFs2, pulse, spec, bw, ...hollow.output });
    approximation = hollow.approximation || approximation;
  }
  // β₂ is one value for the whole band, like the compressor's lumped GDD, so
  // a broad band's endpoint spread follows from it the same way.
  const fiberDelayDifference = gddFs2
    ? gddGroupDelayDifferenceFs(gddFs2, c.pulse?.spectrumLoNm, c.pulse?.spectrumHiNm) : 0;
  const transmission = 10 ** (-(lossDbPerM * lengthMm / 1000) / 10);
  const common = {
    wl: c.wl, bw, spec, speckle: false, intensity: Math.min(1, c.intensity * transmission),
    power: Number.isFinite(c.power) ? c.power * transmission / K : undefined,
    pol: c.pol, stokes: cloneStokes(c.stokes), pulse, incoherent: c.incoherent === true,
    approximation, pulseBorrowed: c.pulseBorrowed === true, sourceId: c.sourceId || null,
    originId: c.originId || null, paidBy: c.paidBy || null,
    crystalBranches: c.crystalBranches || null,
    crystalHistory: c.crystalHistory || '',
    loopSum: c.loopSum || 1,
    fiberHops: fiberHopsOf(c).map(([count, share]) => [count + 1, share]),
    // The parametric elements this light went through before the fiber: an
    // OPA must still recognise it when the fiber brings it back.
    parametricPath: unionPath(c.parametricPath),
    bandSample: c.bandSample === true, held: c.held || null, from: c.from || null, numberedBy: `${b.id || 'fiber'}:${c.end}`, cuts: c.cuts || null, ...(c.photons ? { photons: c.photons } : {}),
    oplStart: (c.opl || 0) + lengthMm * ng + 2,
    // Step T2: the group path runs on through the fiber at its group index
    // (and the 0.1 mm from the tip to the relaunch point); its optical path
    // is unknown, since a fiber is given no phase index.
    pathStart: {
      phaseMm: null,
      groupMm: Number.isFinite(c.groupPathMm) ? c.groupPathMm + lengthMm * ng + 0.1 : null,
    },
    pathWl: Number.isFinite(c.pathWl) ? c.pathWl : c.wl,
    pathFrom: c.pathFrom || c.originId || c.sourceId || null,
    // The route continues through the fiber: the probe before it stays
    // upstream of a probe after it, and two fibers in two arms stay apart.
    // (Kept apart from `branch`, which other readings key their beams by.)
    routePrefix: `${c.pathRoute || ''}>${b.id || 'fiber'}:fiber${c.arrival ? `>${c.arrival}` : ''}`,
    routeAmbiguous: Boolean(c.routeAmbiguous),
    pathNotes: [...inheritedPathNotes(c.pathNotes).filter(note => note.text !== PATH_NOTES.fiber), { text: PATH_NOTES.fiber, from: 0 }],
    // Dispersion accumulated before coupling survives the relaunch, and the
    // fiber's own signed GDD adds to it.
    gddStart: (Number.isFinite(c.gdd) ? c.gdd : 0) + gddFs2,
    groupDelayDifferenceStartFs: (Number.isFinite(c.groupDelayDifferenceFs) ? c.groupDelayDifferenceFs : 0)
      + (Number.isFinite(fiberDelayDifference) ? fiberDelayDifference : 0),
  };
  if (cfg.mode === 'focus') {
    const f = Math.max(2, cfg.focal || 20), ap = Math.max(1, cfg.dia || 6);
    const pn = perp(dir);
    const fp = add(o, mul(dir, f));
    for (let i = 0; i < K; i++) {
      const src = add(o, mul(pn, -ap / 2 + ap * i / (K - 1)));
      const d = norm(sub(fp, src));
      rays.push({ ...common, x: src.x, y: src.y, dx: d.x, dy: d.y, sample: i });
    }
  } else {
    // gaussian-like cone from the fiber core, half-angle asin(NA)
    const half = Math.asin(Math.min(0.95, Math.max(0.01, cfg.na || 0.12)));
    for (let i = 0; i < K; i++) {
      const d = rotv(dir, -half + 2 * half * i / (K - 1));
      rays.push({ ...common, x: o.x, y: o.y, dx: d.x, dy: d.y, sample: i });
    }
  }
  // Step G1: a fiber whose mode is known starts a beam on its end face; the
  // central ray carries it. Otherwise light that came in with a beam
  // parameter leaves without one, and says why.
  const central = rays[Math.floor((K - 1) / 2)];
  const mode = cfg.mode === 'focus'
    ? { issue: 'its focusing output is drawn as a cone, with no lens position to propagate through' }
    : fiberBeamParameter(b, c.wl, V => lp01(V).best.ratio);
  if (central && mode.q) {
    central.beamSeed = {
      ...mode, q: propagateQ(mode.q, 0.1), p: { x: central.x, y: central.y }, d: { x: central.dx, y: central.dy }, n: 1,
      sourceId: b.id, elementId: b.id, elementName: 'Fiber', fiber: true,
    };
  } else if (central && c.beamCarried) {
    central.beamIssue = { elementId: b.id, element: 'Fiber', reason: `it starts no Gaussian beam: ${mode.issue}` };
  }
  return rays;
}

// Slice the envelope strip between two beam edges A and B -- one propagation
// segment each, as the beam fill is built -- into its "on" quads.
//
// Each edge carries its own `start`: how far into that edge the pattern's
// on-window begins, measured unwrapped from the gate, so window n lies at
// [start + nP, start + nP + on] along it. Pairing window n on both edges is
// what keeps a chunk's cut where both edges are equally far from the gate.
// Behind an oblique optic the edges arrive after different distances -- a
// 45 degree mirror folds a 12 mm beam's edges 12 mm apart -- and cutting both
// at one edge's positions would slant the fill across the beam while the
// dashed outlines, which follow each edge's own phase, stay square to it.
// An anti-phase strip is simply one whose starts sit half a period later.
function chopStrip(A, B, period, duty, startA = 0, startB = startA) {
  const along = (p0, p1, length, s) => (length < 1e-9 ? p0
    : { x: p0.x + (p1.x - p0.x) * s / length, y: p0.y + (p1.y - p0.y) * s / length });
  const [a0, a1] = A, [b0, b1] = B;
  const lengthA = Math.hypot(a1.x - a0.x, a1.y - a0.y);
  const lengthB = Math.hypot(b1.x - b0.x, b1.y - b0.y);
  if (Math.max(lengthA, lengthB) < 1e-6) return [];
  const on = period * duty;
  const clamp = (v, length) => Math.min(length, Math.max(0, v));
  const first = Math.floor((Math.min(-startA, -startB) - on) / period);
  const last = Math.ceil(Math.max(lengthA - startA, lengthB - startB) / period);
  const polys = [];
  for (let n = first; n <= last && polys.length < 300; n++) {
    const aLo = clamp(startA + n * period, lengthA), aHi = clamp(startA + n * period + on, lengthA);
    const bLo = clamp(startB + n * period, lengthB), bHi = clamp(startB + n * period + on, lengthB);
    // Nothing of this window falls on this segment along either edge.
    if (aHi - aLo < 1e-6 && bHi - bLo < 1e-6) continue;
    polys.push([along(a0, a1, lengthA, aLo), along(a0, a1, lengthA, aHi),
      along(b0, b1, lengthB, bHi), along(b0, b1, lengthB, bLo)]);
  }
  return polys;
}

// A chop pattern is anchored where it was cut -- the chopper or AOM -- and has
// to run on unbroken from there. Every ray object measures `startMm` from its
// own first point, so a ray continuing a parent's pattern carries the parent's
// phase forward by the distance the parent travelled. It is kept unwrapped:
// two beam edges that reached an oblique optic after different distances must
// still pair the same window, which a phase folded into one period cannot tell.
function continuedChop(chopped, travelledMm) {
  if (!chopped) return undefined;
  return { ...chopped, startMm: (chopped.startMm || 0) - travelledMm };
}

function rayArcHit(p, d, surface) {
  const arc = surface.data.arc;
  const dx = p.x - arc.cx, dy = p.y - arc.cy;
  const a = dot(d, d);
  const b = 2 * (dx * d.x + dy * d.y);
  const c = dx * dx + dy * dy - arc.r * arc.r;
  let discriminant = b * b - 4 * a * c;
  if (!Number.isFinite(discriminant) || discriminant < -1e-8 || a <= 1e-12) return null;
  discriminant = Math.max(0, discriminant);
  const root = Math.sqrt(discriminant);
  const roots = [(-b - root) / (2 * a), (-b + root) / (2 * a)].sort((x, y) => x - y);
  for (const t of roots) {
    if (t < 0.05) continue;
    const point = add(p, mul(d, t));
    const u = arcParameterAtPoint(arc, point, 1e-7);
    if (u !== null) return { t, u, p: point };
  }
  return null;
}

const ASPHERE_BINOMIAL = Array.from({ length: 17 }, (_, n) => {
  const row = Array(n + 1).fill(1);
  for (let k = 1; k < n; k++) row[k] = row[k - 1] * (n - k + 1) / k;
  return row;
});

function multiplyPolynomial(a, b) {
  const result = Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) result[i + j] += a[i] * b[j];
  }
  return result;
}

function powerToBernstein(power) {
  const degree = power.length - 1;
  return power.map((_, i) => {
    let value = 0;
    for (let j = 0; j <= i; j++) {
      value += power[j] * ASPHERE_BINOMIAL[i][j] / ASPHERE_BINOMIAL[degree][j];
    }
    return value;
  });
}

function splitBernsteinHalf(coefficients) {
  const degree = coefficients.length - 1;
  let level = coefficients;
  const left = [level[0]];
  const right = [level[degree]];
  for (let depth = 1; depth <= degree; depth++) {
    const next = Array(level.length - 1);
    for (let i = 0; i < next.length; i++) next[i] = (level[i] + level[i + 1]) / 2;
    left.push(next[0]);
    right.push(next.at(-1));
    level = next;
  }
  right.reverse();
  return [left, right];
}

// Intersect a ray with the exact rotationally symmetric profile carried by an
// aspheric-lens face. In the element frame the surface is single-valued,
// x = sag(y), so the finite aperture gives a bounded one-dimensional root
// search. Ordinary near-axial rays have constant y and are solved directly.
// For oblique rays, substituting the ray and even-polynomial departure into
// the conic's implicit equation produces a polynomial of degree at most 16.
// Bernstein subdivision isolates every root, including even-multiplicity
// tangencies and two crossings whose endpoint residuals share a sign. Roots
// on the conic's unused second branch are rejected against the explicit sag.
// The returned point lies on the analytic profile rather than on the sampled
// SVG outline.
function rayAsphereHit(p, d, surface) {
  const profile = surface.data.asphere;
  const offset = { x: p.x - profile.cx, y: p.y - profile.cy };
  const x0 = dot(offset, profile.ux), y0 = dot(offset, profile.uy);
  const dx = dot(d, profile.ux), dy = dot(d, profile.uy);
  const h = Math.max(0.5, Number(profile.h) || 0.5);
  const valueAt = t => x0 + dx * t - asphereSag(y0 + dy * t, profile);
  const makeHit = t => {
    if (!Number.isFinite(t) || t < 0.05) return null;
    const localY = y0 + dy * t;
    if (localY < -h - 1e-7 || localY > h + 1e-7) return null;
    if (profile.inner > 0 && Math.abs(localY) < profile.inner - 1e-7) return null;
    return {
      t,
      // The authored surface runs from +h to -h, matching surface.a -> b.
      u: Math.min(1, Math.max(0, (h - localY) / (2 * h))),
      p: add(p, mul(d, t)),
    };
  };

  if (Math.abs(dy) < 1e-10) {
    if (Math.abs(y0) > h + 1e-7 || Math.abs(dx) < 1e-12) return null;
    return makeHit((asphereSag(y0, profile) - x0) / dx);
  }

  const edgeA = (-h - y0) / dy;
  const edgeB = (h - y0) / dy;
  let lo = Math.max(0.05, Math.min(edgeA, edgeB));
  const hi = Math.max(edgeA, edgeB);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return null;

  // Moving a hair beyond the self-hit threshold prevents a ray launched from
  // this face from rediscovering the same numerical root at exactly 0.05 mm.
  lo += 1e-9;

  const span = hi - lo;
  const xa = x0 + dx * lo;
  const ya = y0 + dy * lo;
  const xStep = dx * span;
  const yStep = dy * span;

  // P(y(u)) in the normalized ray parameter u = (t - lo) / span.
  const departure = Array(9).fill(0);
  for (const [degree, coefficient] of [
    [4, Number(profile.a4) || 0],
    [6, Number(profile.a6) || 0],
    [8, Number(profile.a8) || 0],
  ]) {
    for (let j = 0; j <= degree; j++) {
      departure[j] += coefficient * ASPHERE_BINOMIAL[degree][j]
        * ya ** (degree - j) * yStep ** j;
    }
  }

  // z = x - P(y) is the conic-only sag. For a non-plane conic it obeys
  // y² - 2Rz + (1+k)z² = 0; for a plane base, z itself is the equation.
  const z = departure.map((coefficient, i) => (i === 0 ? xa : i === 1 ? xStep : 0) - coefficient);
  let equation;
  const R = Number(profile.R) || 0;
  const conicFactor = 1 + (Number(profile.k) || 0);
  if (Math.abs(R) < 1e-9) {
    equation = z;
  } else {
    const zSquared = multiplyPolynomial(z, z);
    equation = Array(zSquared.length).fill(0);
    equation[0] = ya * ya;
    equation[1] = 2 * ya * yStep;
    equation[2] = yStep * yStep;
    for (let i = 0; i < z.length; i++) equation[i] -= 2 * R * z[i];
    for (let i = 0; i < zSquared.length; i++) equation[i] += conicFactor * zSquared[i];
  }
  while (equation.length > 1 && equation.at(-1) === 0) equation.pop();

  const residualTolerance = 1e-9;
  const polishRoot = (leftT, rightT) => {
    let leftValue = valueAt(leftT);
    let rightValue = valueAt(rightT);
    if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) return null;
    if (Math.abs(leftValue) <= residualTolerance) return leftT;
    if (Math.abs(rightValue) <= residualTolerance) return rightT;
    if (leftValue * rightValue < 0) {
      for (let iteration = 0; iteration < 56; iteration++) {
        const middle = (leftT + rightT) / 2;
        const middleValue = valueAt(middle);
        if (!Number.isFinite(middleValue)) return null;
        if (Math.abs(middleValue) <= 1e-12) return middle;
        if (leftValue * middleValue <= 0) {
          rightT = middle;
          rightValue = middleValue;
        } else {
          leftT = middle;
          leftValue = middleValue;
        }
      }
      return (leftT + rightT) / 2;
    }

    // An even-multiplicity tangency has no sign-changing bracket. Start from
    // the best point in the isolated interval and polish with safeguarded
    // Newton steps using the exact analytic derivative.
    const middle = (leftT + rightT) / 2;
    const samples = [
      { t: leftT, value: leftValue },
      { t: middle, value: valueAt(middle) },
      { t: rightT, value: rightValue },
    ];
    let best = samples.reduce((a, b) => Math.abs(b.value) < Math.abs(a.value) ? b : a);
    for (let iteration = 0; iteration < 12; iteration++) {
      if (!Number.isFinite(best.value) || Math.abs(best.value) <= residualTolerance) break;
      const derivative = dx - dy * asphereSlope(y0 + dy * best.t, profile);
      if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-14) break;
      const nextT = best.t - best.value / derivative;
      if (!(nextT > leftT && nextT < rightT)) break;
      const next = { t: nextT, value: valueAt(nextT) };
      if (!Number.isFinite(next.value) || Math.abs(next.value) >= Math.abs(best.value)) break;
      best = next;
    }
    return Math.abs(best.value) <= residualTolerance ? best.t : null;
  };

  if (equation.every(coefficient => coefficient === 0)) {
    const candidate = polishRoot(lo, hi);
    return candidate === null ? null : makeHit(candidate);
  }

  const initial = powerToBernstein(equation);
  const stack = [{ coefficients: initial, u0: 0, u1: 1, depth: 0 }];
  while (stack.length) {
    const interval = stack.pop();
    const scale = Math.max(1, ...interval.coefficients.map(Math.abs));
    const coefficientTolerance = 256 * Number.EPSILON * scale;
    const minimum = Math.min(...interval.coefficients);
    const maximum = Math.max(...interval.coefficients);
    if (minimum > coefficientTolerance || maximum < -coefficientTolerance) continue;

    const width = interval.u1 - interval.u0;
    if (interval.depth >= 56 || width <= 2 ** -48) {
      const leftT = lo + span * interval.u0;
      const rightT = lo + span * interval.u1;
      const candidate = polishRoot(leftT, rightT);
      if (candidate !== null) {
        const hit = makeHit(candidate);
        if (hit) return hit;
      }
      continue;
    }

    const middleU = (interval.u0 + interval.u1) / 2;
    const [leftCoefficients, rightCoefficients] = splitBernsteinHalf(interval.coefficients);
    // LIFO order keeps the search increasing in t, so the first accepted root
    // is the nearest physical hit even when one interval contains a pair.
    stack.push({
      coefficients: rightCoefficients, u0: middleU, u1: interval.u1,
      depth: interval.depth + 1,
    });
    stack.push({
      coefficients: leftCoefficients, u0: interval.u0, u1: middleU,
      depth: interval.depth + 1,
    });
  }
  return null;
}

function rayLineHit(p, d, surface) {
  const e = sub(surface.b, surface.a);
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const dp = sub(surface.a, p);
  const t = (dp.x * e.y - dp.y * e.x) / den;
  const u = (dp.x * d.y - dp.y * d.x) / den;
  if (t < RAY_START_MM || u < 0 || u > 1) return null;
  return { t, u, p: add(p, mul(d, t)) };
}

function rayInfiniteLineHit(p, d, surface) {
  const e = sub(surface.b, surface.a);
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const dp = sub(surface.a, p);
  const t = (dp.x * e.y - dp.y * e.x) / den;
  const u = (dp.x * d.y - dp.y * d.x) / den;
  if (t < 0.05) return null;
  return { t, u, p: add(p, mul(d, t)) };
}

// nearest intersection of ray (p,d) with surfaces, ignoring the immediately
// departed straight segment. Curved surfaces remain eligible because a ray can
// legitimately meet another part of the same arc after entering or reflecting.
function nearestHit(p, d, surfaces, skip) {
  let best = null;
  for (const s of surfaces) {
    if (s === skip && !s.data.arc && !s.data.asphere) continue;
    const candidate = s.data.asphere ? rayAsphereHit(p, d, s)
      : s.data.arc ? rayArcHit(p, d, s) : rayLineHit(p, d, s);
    if (!candidate) continue;
    if (!best || candidate.t < best.t - 1e-8) {
      best = { ...candidate, surface: s, ambiguous: false };
    } else if (Math.abs(candidate.t - best.t) <= 1e-8
        && s.kind === 'refract' && best.surface.kind === 'refract'
        && s.el?.id && s.el.id === best.surface.el?.id
        && (candidate.u < 1e-7 || candidate.u > 1 - 1e-7 || best.u < 1e-7 || best.u > 1 - 1e-7)) {
      // At an exact boundary corner either face normal would be arbitrary.
      // Mark the hit so the tracer can terminate safely at the vertex.
      best.ambiguous = true;
    }
  }
  return best;
}

function surfaceInteractionKey(surface) {
  return surface.el?.id
    ? `${surface.el.id}:${surface.kind}${surface.data.topologyKey ? `:${surface.data.topologyKey}` : ''}`
    : `surface${surface.id}:${surface.kind}`;
}

function recordDetectorNearMisses(ray, integrationSurfaces, segmentLength) {
  if (!Number.isInteger(ray.sample) || !(segmentLength > 0)) return;
  const origin = { x: ray.x, y: ray.y };
  const direction = { x: ray.dx, y: ray.dy };
  for (const surface of integrationSurfaces) {
    if (registry[surface.el?.type]?.readoutKind !== 'camera' && !(ray.spectralSource && ray.phaseValid)) continue;
    if (surface === ray.last) continue;
    const entranceDirection = rotPt(1, 0, surface.el?.rot || 0);
    if (dot(direction, entranceDirection) <= 1e-9) continue;
    const crossing = rayInfiniteLineHit(origin, direction, surface);
    if (!crossing || crossing.t > segmentLength + 1e-8
        || (crossing.u >= 0 && crossing.u <= 1)) continue;
    const id = surface.el?.id;
    if (!id) continue;
    const pathKey = `${ray.sig}/${surfaceInteractionKey(surface)}`;
    const refractiveIndex = Math.min(3, Math.max(1, ray.ior || 1));
    const oplMm = ray.opl + crossing.t * refractiveIndex;
    if (!detectorMisses.has(id)) detectorMisses.set(id, []);
    detectorMisses.get(id).push(detectorSample(
      ray, surface, crossing.u, oplMm, pathKey, true,
    ));
  }
}

const reflect = (d, n) => sub(d, mul(n, 2 * dot(d, n)));
const rotv = (d, a) => ({ x: d.x * Math.cos(a) - d.y * Math.sin(a), y: d.x * Math.sin(a) + d.y * Math.cos(a) });

// Vector form of Snell's law. The supplied segment normal can point either
// way; orient it toward the incident medium before solving for transmission.
// null means total internal reflection.
function refract(d, surfaceNormal, n1, n2) {
  let n = norm(surfaceNormal);
  if (dot(d, n) > 0) n = mul(n, -1);
  const eta = n1 / n2;
  const cosI = Math.max(0, -dot(d, n));
  const k = 1 - eta * eta * (1 - cosI * cosI);
  if (k < 0) return null;
  return norm(add(mul(d, eta), mul(n, eta * cosI - Math.sqrt(k))));
}

// deterministic jitter in [-0.5, 0.5) from integer keys — keeps speckle stable
// across re-renders instead of flickering
function jitter(k1, k2) {
  const h = Math.sin((k1 + 1) * 12.9898 + (k2 + 1) * 78.233) * 43758.5453;
  return h - Math.floor(h) - 0.5;
}

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// speckle grains scattered along a polyline
function speckleDots(pts, width, seed, maxDots = 220) {
  const rng = mulberry32(seed);
  const dots = [];
  for (let i = 0; i < pts.length - 1 && dots.length < maxDots; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    let step = 3.5;
    for (let s = 2; s < L && dots.length < maxDots; s += step) {
      if (rng() < 0.75) {
        const off = (rng() - 0.5) * width;
        dots.push({
          x: a.x + ux * s - uy * off, y: a.y + uy * s + ux * off,
          r: 0.5 + rng() * 0.9, o: 0.25 + rng() * 0.6,
        });
      }
      step *= 1.015; // grains thin out with distance
    }
  }
  return dots;
}

// parallel copy of a polyline offset by d along the local normal
function offsetPolyline(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = norm(sub(b, a)), n = perp(t);
    return { x: p.x + n.x * d, y: p.y + n.y * d };
  });
}

// broadband rays expand into wavelength samples at dispersive elements
// (prism/grating). Each sample carries a weight (summing to 1) so a Gaussian
// laser line disperses into a fan that is genuinely brighter near its centre
// wavelength, not spread evenly across the box — spectrumSamples() already
// falls back to uniform weights for a flat (supercontinuum) spectrum, so
// that case is unchanged.
// maxK caps the quadrature count for callers working inside a ray budget.
// The nodes are only a numerical device — the weights are renormalised to sum
// to 1 whatever count comes back — so a caller that cannot afford nine rays
// per order is far better off asking for fewer than letting the tail be
// truncated away with its power.
function wlSamples(ray, maxK = Infinity) {
  if (!ray.bw) return [{ wl: ray.wl, weight: 1 }];
  const K = Math.max(1, Math.min(maxK, ray.bw >= 200 ? 9 : 5));
  const [lo, hi] = ray.spec
    ? spectrumSupport(ray.spec)
    : [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2];
  // One node has to stand for the whole band, so it sits at the spectrum's
  // centroid; the midpoint of the support would misplace a skewed profile.
  // This case is also why the budget cannot simply be handed to
  // spectrumSamples(), which floors at two nodes and would quietly return
  // twice what the caller can afford.
  //
  // A line spectrum is exempt: its samples are a lamp's actual emission
  // lines, not quadrature nodes, and a discharge lamp reaches here with a
  // bandwidth because resolveSourceSpectrum() reports the span of its lines.
  // Collapsing those to a centroid would trace every order at a wavelength
  // the light does not contain and erase the lines themselves. They stay
  // whole and the cap deals with the count: under-reporting a little through
  // truncation is much the better failure.
  const discrete = ray.spec?.kind === 'lines';
  if (K === 1 && !discrete) {
    const center = ray.spec ? (spectrumStats(ray.spec)?.center ?? (lo + hi) / 2) : ray.wl;
    return [{ wl: center, weight: 1, spectralLo: lo, spectralHi: hi }];
  }
  let samples = null;
  if (ray.spec) {
    samples = spectrumSamples(ray.spec, K);
  }
  if (!samples) samples = Array.from({ length: K }, (_, i) => ({
    wl: K === 1 ? (lo + hi) / 2 : lo + (hi - lo) * i / (K - 1),
    weight: 1,
  }));
  // These are quadrature nodes across a continuous spectrum. Trapezoidal
  // endpoint weights keep a flat band flat and give each child an explicit
  // spectral cell, instead of later presenting the computational nodes as
  // invented laser lines.
  //
  // A lamp's lines are not nodes of anything — they are the emission itself,
  // and there is no interval outside the outermost of them to take half of.
  // Halving those two hands a mercury lamp's 365 and 1014 nm lines half the
  // power they emit and, after renormalising, pushes it into the lines in
  // between.
  const cellLo = index => (index === 0 ? lo : (samples[index - 1].wl + samples[index].wl) / 2);
  const cellHi = index => (index === samples.length - 1 ? hi : (samples[index].wl + samples[index + 1].wl) / 2);
  // A band a filter has left is weighted by the spectrum integrated over each
  // cell. Weighting it by the density at the node gave its two outer cells
  // nothing -- their nodes sit on the passband edges, where the sampled
  // profile falls to zero -- and the band came out narrower than the light.
  // A Gaussian is weighted the same way, for the same reason in milder form:
  // by density at five nodes its centre sample took 60 % of the power where
  // its cell holds 55 %, and each outermost one 0.3 % where its cell holds
  // 1.1 %. A flat band keeps the node rule, which is its cell integral
  // exactly.
  const cellWeight = index => {
    const a = cellLo(index), b = cellHi(index);
    if (!(b > a)) return 0;
    let sum = 0;
    for (let i = 0; i < 32; i++) sum += Math.max(0, spectrumWeight(ray.spec, a + (b - a) * (i + 0.5) / 32));
    return sum * (b - a) / 32;
  };
  const weighted = discrete ? samples : samples.map((sample, index) => ({
    ...sample,
    weight: ray.spec?.kind === 'sampled' || ray.spec?.kind === 'gauss' ? cellWeight(index)
      : sample.weight * (index === 0 || index === samples.length - 1 ? 0.5 : 1),
  }));
  const total = weighted.reduce((sum, sample) => sum + sample.weight, 0);
  return weighted.map((sample, index) => ({
    ...sample,
    weight: sample.weight / total,
    spectralLo: cellLo(index),
    spectralHi: cellHi(index),
  }));
}

// The diffraction orders a shaper's grating layer is configured for, as
// written in its comma-separated `orders` field.
function shaperLayerOrders(ly) {
  const parsed = [...new Set(String(ly.orders ?? '1').split(',')
    .map(v => parseInt(v.trim(), 10)).filter(m => Number.isFinite(m)))].slice(0, 21);
  return parsed.length ? parsed : [1];
}

// An order steeper than grazing is evanescent: sin(theta_out) would exceed 1,
// so it carries no light away from the grating and must not be handed a share
// of it either. A real grating redistributes a passing-off order's energy into
// the orders that still propagate (the Rayleigh anomaly), and dividing by the
// propagating count is that same bookkeeping. Without it a fine grating at a
// long wavelength quietly loses most of the beam: 2400 l/mm asked for orders
// -1,0,1 at 532 nm has only the zeroth order to give light to, and reported a
// third of the beam because it still divided by three.
//
// The count is per wavelength sample, since an order can propagate at one end
// of a band and pass off at the other.
function propagatingOrderCounts(orders, wls, si, groove) {
  return wls.map(w => orders.reduce(
    (count, m) => count + (m === 0 || Math.abs(si + m * w.wl / groove) <= 1 ? 1 : 0), 0));
}

// Whether order m leaves the grating at all at this wavelength.
const orderPropagates = (m, wl, si, groove) =>
  m === 0 || Math.abs(si + m * wl / groove) <= 1;

// The wavelength above which order m passes off: |si + m wl / groove| reaches
// 1 on the side m steers toward. Every share a grating hands out steps only
// at these wavelengths, so they are the edges its spectra are cut at.
function orderCutoffs(orders, si, groove) {
  return [...new Set(orders.filter(m => m !== 0)
    .map(m => groove * (1 - Math.sign(m) * si) / Math.abs(m))
    .filter(c => Number.isFinite(c) && c > 0))].sort((a, b) => a - b);
}

// The power a ray's spectrum holds between a and b, for ratios inside one
// band. A band with no profile is flat.
function bandPower(ray, a, b) {
  const power = ray.spec ? spectrumPower(ray.spec, a, b) : null;
  return power == null ? Math.max(0, b - a) : power;
}

// A wavelength sample stands for a cell of the spectrum, and the orders alive
// at its node are not the orders alive across the cell when one passes off
// inside it: judged at the node, that order takes the whole cell or none of
// it. Such a cell is split at the cutoffs, and each order takes its share of
// every part it propagates in, travelling at the node's wavelength where the
// node lies in that part and at the part's middle otherwise. Cells no cutoff
// falls in are left exactly as the nodes decide them. Returns null when no
// cell is cut, or for a line spectrum, whose samples have no cells.
function refinedOrderSamples(ray, orders, wls, counts, si, groove) {
  if (!(ray.bw > 0) || ray.spec?.kind === 'lines') return null;
  const cutoffs = orderCutoffs(orders, si, groove);
  const cutsIn = w => (Number.isFinite(w.spectralLo) && Number.isFinite(w.spectralHi)
    ? cutoffs.filter(c => c > w.spectralLo && c < w.spectralHi) : []);
  if (!wls.some(w => cutsIn(w).length)) return null;
  const diffracted = [...new Set(orders.filter(m => m !== 0))];
  const byOrder = new Map(diffracted.map(m => [m, []]));
  const hasZero = orders.includes(0);
  let zeroFraction = 0;
  wls.forEach((w, index) => {
    const lo = w.spectralLo, hi = w.spectralHi;
    const inside = cutsIn(w);
    if (!inside.length) {
      if (!counts[index]) return;
      if (hasZero) zeroFraction += w.weight / counts[index];
      for (const m of diffracted) {
        if (orderPropagates(m, w.wl, si, groove)) byOrder.get(m).push({ index, wl: w.wl, lo, hi, share: null });
      }
      return;
    }
    const bounds = [lo, ...inside, hi];
    const pieces = bounds.slice(0, -1).map((a, j) => ({ a, b: bounds[j + 1], power: bandPower(ray, a, bounds[j + 1]) }));
    const total = pieces.reduce((sum, piece) => sum + piece.power, 0);
    const taken = new Map();
    for (const piece of pieces) {
      const mid = (piece.a + piece.b) / 2;
      const live = orders.filter(m => orderPropagates(m, mid, si, groove));
      if (!live.length) continue;
      const part = total > 0 ? piece.power / total : (piece.b - piece.a) / (hi - lo);
      const share = w.weight * part / live.length;
      if (hasZero) zeroFraction += share;
      for (const m of new Set(live)) {
        if (m === 0) continue;
        const t = taken.get(m) || { share: 0, lo: piece.a, hi: piece.b };
        taken.set(m, { share: t.share + share, lo: Math.min(t.lo, piece.a), hi: Math.max(t.hi, piece.b) });
      }
    }
    for (const [m, t] of taken) {
      if (!(t.share > 0)) continue;
      // A node on the cutoff itself would leave at grazing, or a rounding
      // error past it; the part's middle stands for the part instead.
      const atNode = w.wl >= t.lo && w.wl <= t.hi && Math.abs(si + m * w.wl / groove) < 1;
      byOrder.get(m).push({ index, wl: atNode ? w.wl : (t.lo + t.hi) / 2, lo: t.lo, hi: t.hi, share: t.share });
    }
  });
  return { zeroFraction, cutoffs, byOrder };
}

// When the ray budget leaves a single spectral node, the whole band travels in
// one ray per order and propagation cannot be settled at the centroid: an
// order that passes off inside the band still carries everything below its
// cutoff, and the orders alive there share what it gives up. Deciding that at
// one wavelength gives an order either all of the band or none of it.
//
// Every order's share comes off the same pieces of the band, cut at the
// cutoffs, so they still sum to exactly the incident power — in each piece
// the live orders divide it between them. The reshaped profile each order
// carries is taken separately, through the machinery a filter uses with the
// same cutoffs as its edges, and is not what sets the share.
function coarseOrderShares(ray, orders, si, groove) {
  const [lo, hi] = ray.spec
    ? spectrumSupport(ray.spec)
    : [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2];
  // The live orders change only at the cutoffs, so the band is taken piece by
  // piece between them, each piece split evenly among the orders alive in it.
  const bounds = [lo, ...orderCutoffs(orders, si, groove).filter(c => c > lo && c < hi), hi];
  const shares = new Map(orders.map(m => [m, 0]));
  let total = 0;
  for (let j = 0; j + 1 < bounds.length; j++) {
    const power = bandPower(ray, bounds[j], bounds[j + 1]);
    if (!(power > 0)) continue;
    total += power;
    const mid = (bounds[j] + bounds[j + 1]) / 2;
    const live = orders.filter(m => orderPropagates(m, mid, si, groove));
    for (const m of live) shares.set(m, shares.get(m) + power / live.length);
  }
  if (!(total > 0)) return null;
  for (const m of orders) shares.set(m, shares.get(m) / total);
  return shares;
}

// Rebuilding a profile per order costs a re-grid of the spectrum, and every
// spatial sample of a beam meets the grating at the same angle carrying the
// same spectrum: without this a 25-sample beam repeats identical work 25
// times, which measured 12 ms on a 21-order layer against 0.3 ms with it.
// Reset per trace alongside the other caches in traceScene().
let coarsePortCache = new Map();
const specIds = new WeakMap();
let nextSpecId = 1;
function specKey(spec) {
  if (!spec) return 'none';
  let id = specIds.get(spec);
  if (!id) { id = nextSpecId++; specIds.set(spec, id); }
  return id;
}

// A quadrature node stands for a slice of the incident spectrum, not for a
// laser line at its centre. Handing the child only the slice's bounds tells
// detectors the truth — they read spectralLo/Hi — but nothing else: a filter
// or a dichroic takes its !ray.bw path and judges the whole slice by the one
// wavelength. Carrying the slice itself lets them cut inside it. Budgeting
// makes the slices wider, so this matters more here than it used to: a
// 400-800 nm beam across nine orders has 200 nm slices, and a 799 nm longpass
// passed a whole half-band on the strength of its 800 nm label.
//
// Cached per trace: every order shares the same set of slices, so there are
// only ever as many distinct ones as there are nodes.
let cellSpectrumCache = new Map();
function cellSpectrum(ray, lo, hi) {
  if (!ray.spec || !(ray.bw > 0) || !(hi > lo)) return null;
  const key = `${specKey(ray.spec)}|${lo}|${hi}`;
  if (cellSpectrumCache.has(key)) return cellSpectrumCache.get(key);
  const shaped = applyTransmission(ray.spec, ray.wl, wl => (wl >= lo && wl <= hi ? 1 : 0), [lo, hi]);
  const cell = shaped?.spec ? { spec: shaped.spec, bw: shaped.bw } : null;
  cellSpectrumCache.set(key, cell);
  return cell;
}

// What each order leaves with when the whole band travels in one ray: the
// share of the incident power, and the colours that share is made of.
function coarseOrderPorts(ray, orders, si, groove) {
  const key = `${si.toFixed(9)}|${groove}|${orders.join(',')}|${specKey(ray.spec)}|${ray.wl}|${ray.bw}`;
  const cached = coarsePortCache.get(key);
  if (cached) return cached;
  const shares = coarseOrderShares(ray, orders, si, groove);
  if (!shares) return null;
  const ports = new Map();
  for (const m of orders) {
    const fraction = shares.get(m);
    if (!(fraction > 0)) continue;
    const shaped = applyTransmission(ray.spec, ray.wl, wl => (orderPropagates(m, wl, si, groove)
      ? 1 / orders.filter(k => orderPropagates(k, wl, si, groove)).length : 0), orderCutoffs(orders, si, groove));
    // A share this order really holds must never be dropped because the
    // re-grid declined to build a profile for it — that would lose the light
    // rather than merely describe it coarsely. Fall back to the incident
    // spectrum instead.
    ports.set(m, shaped
      ? { fraction, spec: shaped.spec, wl: shaped.wl, bw: shaped.bw }
      : { fraction, spec: ray.spec, wl: ray.wl, bw: ray.bw });
  }
  coarsePortCache.set(key, ports);
  return ports;
}

// The undiffracted order leaves as one polychromatic ray rather than splitting
// per wavelength, so when N varies across the band its share is not a scalar
// but a spectral shaping: it keeps everything where the other orders have
// passed off, and 1/N where they still propagate. A 400-800 nm beam on a
// 1600 l/mm grating loses its +-1 orders above 625 nm, so its zeroth order
// comes out distinctly red-weighted — scaling by the band average alone hands
// a spectrometer the right total power with the incident colour balance.
//
// Returns the fraction to scale intensity by, plus the reshaped profile to
// carry when the spectrum really is reshaped.
function zeroOrderPort(ray, orders, wls, counts, si, groove, refined = null) {
  // No order passing off inside the band is the common case, and there the
  // share is exactly 1/N with the spectrum untouched. Taking that division
  // directly keeps the result bit-identical to the plain 1/N this replaced,
  // instead of accumulating rounding across a quadrature sum.
  const first = counts[0];
  if (!refined && counts.every(count => count === first)) return { fraction: first ? 1 / first : 0 };

  // The fraction stays on the same quadrature nodes the diffracted orders are
  // weighted by, so the shares still telescope to exactly the incident power:
  // each node contributes w/N once for the zeroth order and once per
  // propagating order, N of them in total. The reshaped profile below is only
  // the colour balance, and is deliberately not allowed to set the fraction —
  // a finer grid there would conserve power slightly less than exactly.
  // Where a cutoff falls inside a sample's cell, the cell has been split and
  // the fraction comes from the parts, on the same split the orders use.
  const fraction = refined ? refined.zeroFraction
    : wls.reduce((sum, w, i) => sum + (counts[i] ? w.weight / counts[i] : 0), 0);
  const share = wl => {
    const live = orders.reduce((count, m) =>
      count + (m === 0 || Math.abs(si + m * wl / groove) <= 1 ? 1 : 0), 0);
    return live ? 1 / live : 0;
  };

  // A lamp's lines each take their own share exactly. Re-gridding them the way
  // a continuum is re-gridded would smear them into a profile that is no
  // longer a line spectrum, inventing light between the lines.
  if (ray.spec?.kind === 'lines') {
    const kept = lineTransmission(ray.spec, share);
    return kept ? { fraction, spec: kept.spec, wl: kept.wl, bw: kept.bw } : { fraction: 0 };
  }

  // For a continuum this is exactly what a filter does to a spectrum, so it
  // goes through the same machinery, on a grid fine enough to place the
  // pass-off edge properly rather than on the handful of quadrature nodes.
  const shaped = ray.spec && applyTransmission(ray.spec, ray.wl, share, orderCutoffs(orders, si, groove));
  if (shaped) return { fraction, spec: shaped.spec, wl: shaped.wl, bw: shaped.bw };
  // No profile to reshape: the band-averaged fraction is all there is.
  return { fraction };
}

// A line spectrum through a transmission T(wavelength): each line keeps
// T(its wavelength) of its weight, and the power that survives is that share
// of the total weight. Lines are ~0.1 nm wide, so a sampled integration would
// step over them; taken line by line, a passband holding one line passes
// exactly that line's share and a band between lines passes nothing (null).
function lineTransmission(spec, transmissionFn) {
  const total = spec.lines.reduce((sum, l) => sum + l.w, 0);
  const scaled = lineSpectrum(spec.lines.map(l => ({ nm: l.nm, w: l.w * Math.max(0, Math.min(1, Number(transmissionFn(l.nm)) || 0)) })));
  const stats = scaled && spectrumStats(scaled);
  if (!scaled || !stats || !(total > 0)) return null;
  const brightest = scaled.lines.reduce((best, l) => (l.w > best.w ? l : best));
  const fraction = Math.min(1, scaled.lines.reduce((sum, l) => sum + l.w, 0) / total);
  return { fraction, spec: scaled, wl: brightest.nm, bw: stats.fwhm };
}

// thin-lens (paraxial) bend; also used for curved mirrors after reflection.
// hc offsets the lens center along the surface (for lenslet arrays).
function lensBend(dir, hitP, s, f, hc = 0) {
  const t = norm(sub(s.b, s.a));
  const n = perp(t);
  const sgn = dot(dir, n) >= 0 ? 1 : -1;
  const np = mul(n, sgn);
  const h = dot(sub(hitP, mul(add(s.a, s.b), 0.5)), t) - hc;
  const denom = dot(dir, np);
  if (Math.abs(denom) < 1e-6 || !f) return dir;
  const u = dot(dir, t) / denom;
  const u2 = u - h / f;
  return norm(add(np, mul(t, u2)));
}

// The optical path an ideal thin lens adds at height h, -h²/(2f): the
// paraxial phase of a lens, consistent with lensBend's tangent mapping to
// second order in the ray angles. It is what lets the colours of a pulse
// through a stretcher's lenses keep the right relative phase.
function idealLensPathMm(hitP, s, f) {
  if (!Number.isFinite(f) || !f) return 0;
  const t = norm(sub(s.b, s.a));
  const h = dot(sub(hitP, mul(add(s.a, s.b), 0.5)), t);
  return -h * h / (2 * f);
}

function dichroicTransmits(wl, d) {
  if (d.dtype === 'longpass') return wl >= d.cutoff;
  if (d.dtype === 'shortpass') return wl <= d.cutoff;
  const inBand = Math.abs(wl - d.center) <= d.band / 2;
  // A band reflector is the coating on an OPO or laser cavity mirror: high
  // reflection over one band, transmission on both sides of it.
  return d.dtype === 'notch' ? !inBand : inBand;
}

// transmission passband [lo, hi] of a filter/dichroic
function passbandOf(d) {
  const t = d.dtype || d.ftype;
  if (t === 'longpass') return [d.cutoff, 1e5];
  if (t === 'shortpass') return [0, d.cutoff];
  return [d.center - d.band / 2, d.center + d.band / 2];
}

const bandIntersect = (a, b) => {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
};

// Fabry–Pérot transmission (Airy function), matched-reflectivity mirrors with
// a per-surface loss/absorption term. `cosTheta` is the ray's own incidence
// angle at the surface, not a stored parameter — tilting the element (or a
// ray simply arriving off-axis) shifts the resonance exactly like tilting a
// real etalon does, for free, via the round-trip phase below. Unlike a
// sequence of independent partial mirrors (which only ever sums intensities),
// this is the closed-form multi-beam-interference result: at resonance the
// reflected components from every internal bounce cancel and transmission
// climbs to the coating-limited peak even for high reflectivity.
function etalonAiryTransmission(wl, cosTheta, data) {
  const R = data.R;
  const oneMinusR = Math.max(1e-6, 1 - R);
  const roundTripPhase = (4 * Math.PI * data.spacingNm * cosTheta) / wl;
  const surfaceT = Math.max(0, 1 - R - data.loss);
  const peak = (surfaceT * surfaceT) / (oneMinusR * oneMinusR);
  const finesseTerm = (4 * R) / (oneMinusR * oneMinusR);
  const t = peak / (1 + finesseTerm * Math.sin(roundTripPhase / 2) ** 2);
  return Math.max(0, Math.min(1, t));
}

// The mean Airy transmission over [lo, hi] nm, weighted by `weight(nm)`
// (flat when omitted), resolved at any finesse. The transmission is periodic in
// the round-trip phase φ = 4π d cosθ / λ, and over φ one fringe integrates in
// closed form:
//   ∫ dφ / (1 + F sin²(φ/2)) = (2/s) [atan(s tan(φ/2 − kπ)) + kπ],  s = √(1+F),
// with k the nearest whole number of half-turns, which keeps it continuous.
// Only the Jacobian dλ/dφ = λ²/(4π d cosθ) and the spectral weight are taken
// piecewise constant, over pieces far wider than a fringe can make a fixed
// grid of samples wrong: a 0.01 nm linewidth over a 60 nm slice was
// overestimated 6.7 times by sampling.
export function etalonMeanTransmission(lo, hi, cosTheta, data, weight = null) {
  if (!(hi > lo)) return etalonAiryTransmission(lo, cosTheta, data);
  const R = data.R;
  const oneMinusR = Math.max(1e-6, 1 - R);
  const surfaceT = Math.max(0, 1 - R - data.loss);
  const peak = (surfaceT * surfaceT) / (oneMinusR * oneMinusR);
  const scale = Math.sqrt(1 + (4 * R) / (oneMinusR * oneMinusR));
  const optical = 4 * Math.PI * data.spacingNm * cosTheta;
  const G = phi => {
    const k = Math.round(phi / 2 / Math.PI);
    return (2 / scale) * (Math.atan(scale * Math.tan(phi / 2 - k * Math.PI)) + k * Math.PI);
  };
  const PIECES = 256;
  let transmitted = 0, total = 0;
  for (let i = 0; i < PIECES; i++) {
    const a = lo + (hi - lo) * i / PIECES, b = lo + (hi - lo) * (i + 1) / PIECES, mid = (a + b) / 2;
    const w = weight ? Math.max(0, Number(weight(mid)) || 0) : 1;
    if (!(w > 0)) continue;
    // ∫ T dλ over the piece = (dλ/dφ at its middle) · peak · ∫ dφ/(1+F sin²).
    transmitted += w * (mid * mid / optical) * peak * (G(optical / a) - G(optical / b));
    total += w * (b - a);
  }
  return total > 0 ? Math.max(0, Math.min(1, transmitted / total)) : 0;
}

// Below this fraction a fringe (or its complement) is treated as fully
// blocked / fully transmitted — keeps a near-grazing or badly-mistuned
// etalon from spawning vanishingly weak child rays that can never register
// on a detector.
const ETALON_FLOOR = 0.02;

// child ray carrying the spectral slice [lo, hi] of a parent broadband ray.
// Only used for a flat-spectrum (or spec-less) parent, where the exact
// analytic box overlap below is exact — a Gaussian input routes through
// applyTransmission() instead (see the 'dichroic'/'filter' cases), since a
// box overlap fraction doesn't apply to a curved profile.
function bandChild(ray, d, lo, hi, tag) {
  const nbw = hi - lo < 2 ? 0 : hi - lo;
  return {
    d, wl: (lo + hi) / 2, bw: nbw, spec: nbw > 0 ? flatSpectrum(lo, hi) : null, tag,
    // Under 2 nm the slice travels monochromatic, as a fanned sample does,
    // and like one keeps the slice it carries: a 1 nm bandpass passes 1 nm of
    // continuum, which a spectrometer and the pulse duration both read.
    ...(nbw > 0 ? {} : { spectralContinuum: true, spectralLo: lo, spectralHi: hi, spectralWidthNm: hi - lo }),
    intensity: ray.intensity * Math.min(1, Math.max(0, (hi - lo) / ray.bw)),
  };
}

// The spectrum a fanned-out sample's slice was cut from. A Gaussian or a
// filtered profile is not flat across a slice, so the slice keeps a reference
// to it and anything that cuts the slice later takes the power that part
// really holds. A flat band needs none -- width is its power -- and a lamp's
// lines have no slices.
const sliceSpecOf = ray => (ray.bw > 0 && (ray.spec?.kind === 'gauss' || ray.spec?.kind === 'sampled') ? ray.spec : null);

// The spacing a sampled profile was built on: it holds nothing finer. A
// Gaussian or flat profile is smooth and has none.
const profileStep = spec => (spec?.kind === 'sampled' && spec.w?.length > 1
  ? (spec.hi - spec.lo) / (spec.w.length - 1) : Infinity);
// Grid points across `width` that keep a feature of size `step`, `per` points
// to each. Fixed grids met profiles finer than themselves: an AOTF channel a
// fraction of a nanometre wide leaves a notch that 257 points across a 60 nm
// slice step straight over.
const SLICE_GRID_MAX = 16385;
const gridFor = (width, step, least, per = 1) => (Number.isFinite(step) && step > 0
  ? Math.max(least, Math.min(SLICE_GRID_MAX, per * Math.ceil(width / step) + 1)) : least);

// The share of a slice's power lying in [lo, hi]. Read off one cumulative
// table per slice, so the parts a slice is cut into always add up to it
// exactly, however many cuts are made. The table is twice as fine as the
// profile it integrates.
const SLICE_GRID = 257;
const sliceTables = new WeakMap();
function slicePart(spec, cell, lo, hi) {
  const width = cell[1] - cell[0];
  if (!spec || !(width > 0)) return width > 0 ? (hi - lo) / width : 0;
  let tables = sliceTables.get(spec);
  if (!tables) { tables = new Map(); sliceTables.set(spec, tables); }
  const key = `${cell[0]}|${cell[1]}`;
  let cumulative = tables.get(key);
  if (!cumulative) {
    const points = gridFor(width, profileStep(spec), SLICE_GRID, 2);
    const step = width / (points - 1);
    const weight = i => Math.max(0, spectrumWeight(spec, cell[0] + step * i));
    cumulative = [0];
    for (let i = 1; i < points; i++) cumulative.push(cumulative[i - 1] + (weight(i - 1) + weight(i)) / 2);
    tables.set(key, cumulative);
  }
  const last = cumulative.length - 1;
  const total = cumulative[last];
  if (!(total > 0)) return (hi - lo) / width;
  const at = wl => {
    const x = Math.min(last, Math.max(0, (wl - cell[0]) / width * last));
    const i = Math.min(last - 1, Math.floor(x));
    return cumulative[i] + (cumulative[i + 1] - cumulative[i]) * (x - i);
  };
  return (at(hi) - at(lo)) / total;
}

// A slice (or a part of one) as a spectrum of its own: the profile it was cut
// from, between the given bounds, or a flat band when it carries none. For an
// element whose transmission varies smoothly inside the slice, which has to
// be integrated over it rather than read at the slice's one wavelength. The
// grid is never coarser than the profile it copies.
function sliceProfile(ray, bounds) {
  const width = bounds[1] - bounds[0];
  if (ray.sliceSpec && width > 0) {
    const n = gridFor(width, profileStep(ray.sliceSpec), 65);
    const w = Array.from({ length: n }, (_, i) =>
      Math.max(0, spectrumWeight(ray.sliceSpec, bounds[0] + width * i / (n - 1))));
    const peak = Math.max(...w);
    if (peak > 0) return { kind: 'sampled', lo: bounds[0], hi: bounds[1], w: w.map(v => v / peak) };
  }
  return flatSpectrum(bounds[0], bounds[1]);
}

// What an AOTF leaves of a beam, as the pieces its channels cut it into. Each
// channel takes light only inside its own window, so the beam is cut at the
// windows' edges: a piece clear of every window leaves as the incoming light
// it is, and a piece inside one carries the incoming profile with the
// channels' shares taken out. Kept as separate pieces, each window's notch
// sits on a grid of its own a few passbands wide, which every later stage
// resolves; one profile spanning the whole beam did not survive them.
// Returns child rays with intensities relative to one another (the caller
// scales them to the power left), or null when the beam has no extent to cut.
function aotfDepletedPieces(ray, d, windows, leftAt) {
  const cell = sampleCell(ray);
  const support = cell || (ray.spec ? spectrumSupport(ray.spec)
    : ray.bw > 0 ? [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2] : null);
  if (!support || !(support[1] > support[0])) return null;
  const [lo, hi] = support;
  const edges = [...new Set(windows.flat().filter(e => e > lo && e < hi))].sort((a, b) => a - b);
  const bounds = [lo, ...edges, hi];
  const profile = cell ? (ray.sliceSpec || null) : (ray.spec || null);
  const weightAt = wl => (profile ? Math.max(0, spectrumWeight(profile, wl)) : 1);
  // The share of the incoming ray's power between a and b.
  const whole = cell ? null : (profile ? spectrumPower(profile, lo, hi) : hi - lo);
  const shareOf = (a, b) => (cell ? slicePart(ray.sliceSpec, cell, a, b)
    : whole > 0 ? (profile ? spectrumPower(profile, a, b) : b - a) / whole : 0);
  const pieces = [];
  bounds.slice(0, -1).forEach((a, index) => {
    const b = bounds[index + 1];
    if (!(b > a)) return;
    const share = shareOf(a, b);
    if (!(share > 0)) return;
    const mid = (a + b) / 2;
    const touched = windows.some(([from, to]) => mid > from && mid < to);
    // The piece's own profile, on a grid across the piece alone.
    const n = gridFor(b - a, profileStep(profile), 65);
    const incoming = Array.from({ length: n }, (_, i) => weightAt(a + (b - a) * i / (n - 1)));
    const kept = touched ? incoming.map((w, i) => w * leftAt(a + (b - a) * i / (n - 1))) : incoming;
    const integral = values => values.reduce((sum, v, i) => sum + v * (i === 0 || i === n - 1 ? 0.5 : 1), 0);
    const before = integral(incoming);
    const fraction = before > 0 ? integral(kept) / before : 0;
    const peak = Math.max(...kept);
    if (!(fraction > 0) || !(peak > 0)) return;
    const shape = { kind: 'sampled', lo: a, hi: b, w: kept.map(v => v / peak) };
    const tag = `depleted${index}`;
    if (cell) {
      pieces.push({
        d, tag,
        wl: ray.wl >= a && ray.wl <= b ? ray.wl : mid,
        spectralContinuum: true, spectralLo: a, spectralHi: b, spectralWidthNm: b - a,
        ...(Number.isFinite(ray.fanLo) ? { fanLo: a, fanHi: b } : {}),
        // A flat slice no channel touched stays flat and needs no profile.
        sliceSpec: profile || touched ? shape : null,
        intensity: share * fraction,
      });
      return;
    }
    const stats = spectrumStats(shape);
    if (!stats) return;
    pieces.push({
      d, tag, wl: stats.center, bw: stats.fwhm, spec: stats.fwhm > 0 ? shape : null,
      intensity: share * fraction,
    });
  });
  return pieces.length ? pieces : null;
}

// A wavelength sample fanned out by dispersive refraction travels with bw 0 —
// it has to, or the next glass surface would fan it out all over again — but
// it still stands for a slice [spectralLo, spectralHi] of a continuum, and a
// detector already integrates across that slice. A filter or dichroic has to
// as well: judging the slice by its node alone passed a whole 60 nm sample of
// a 400-900 nm supercontinuum through a 1 nm bandpass. A slice of a flat band
// is flat inside; a slice of a Gaussian or filtered profile carries that
// profile as sliceSpec and is cut by the power each part holds. (A detector
// still paints either kind flat across the slice.)
function sampleCell(ray) {
  if (ray.bw) return null;
  if (ray.spectralContinuum && Number.isFinite(ray.spectralLo) && Number.isFinite(ray.spectralHi) && ray.spectralHi > ray.spectralLo) {
    return [ray.spectralLo, ray.spectralHi];
  }
  // A grating order's sample keeps its slice as fanLo/fanHi instead, so that
  // spectrometers go on drawing it as a line; a filter still has to cut it.
  const lo = ray.fanLo, hi = ray.fanHi;
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : null;
}

// The part of a cell inside a passband and the (up to two) parts outside it.
function splitCell(cell, pb) {
  const eps = 1e-9 * (cell[1] - cell[0]);
  const ix = bandIntersect(cell, pb);
  return {
    inside: ix && ix[1] - ix[0] > eps ? ix : null,
    outside: [[cell[0], Math.min(cell[1], pb[0])], [Math.max(cell[0], pb[1]), cell[1]]]
      .filter(([lo, hi]) => hi - lo > eps),
  };
}

// A still-monochromatic child carrying the piece [lo, hi] of its parent's cell,
// with the power that piece holds. The node wavelength stays where it lies in
// the piece — it set the ray's direction — and otherwise moves to the piece's
// middle so the colour and label describe light the ray actually carries. The
// tag keeps the child off the single-child fast path, which would drop the
// narrowed bounds.
function cellChild(ray, d, cell, lo, hi, tag, share = 1) {
  return {
    d, tag,
    wl: ray.wl >= lo && ray.wl <= hi ? ray.wl : (lo + hi) / 2,
    spectralContinuum: true, spectralLo: lo, spectralHi: hi, spectralWidthNm: hi - lo,
    // A grating sample's own record of its slice narrows with it.
    ...(Number.isFinite(ray.fanLo) ? { fanLo: lo, fanHi: hi } : {}),
    // The piece is still part of the same profile.
    ...(ray.sliceSpec ? { sliceSpec: ray.sliceSpec } : {}),
    intensity: ray.intensity * share * (ray.sliceSpec ? slicePart(ray.sliceSpec, cell, lo, hi) : (hi - lo) / (cell[1] - cell[0])),
  };
}

// A polarization modulation (from a switching EOM) meeting an analyzer:
// Malus's law is evaluated separately for the two modulation states, giving
// the two transmission levels of a real square temporal gate plus the
// time-averaged level a slow instrument would read.
function polModThrough(ray, transmissionOf) {
  const m = ray.polMod;
  // Each state's share of the power, where a Fresnel face upstream has
  // passed the two states differently (continuous light; 1 otherwise).
  const high = transmissionOf(m.stokesHigh) * (m.weightHigh ?? 1);
  const low = transmissionOf(m.stokesLow) * (m.weightLow ?? 1);
  return {
    high,
    low,
    mean: m.duty * high + (1 - m.duty) * low,
    gate: {
      opl: m.opl, frequencyMHz: m.frequencyMHz, phaseNs: m.phaseNs,
      duty: m.duty, shape: 'square', high, low,
    },
  };
}

const withGate = (pulse, gate) => ({ ...pulse, gates: [...(pulse.gates || []), gate] });

// The axis angle an element presents to this ray. An axis is set for light
// crossing the element along its forward direction (local +x); light that
// crosses it backwards sees the reciprocal element, which for a retarder or
// a polarizer is the same element at −θ (mueller.js, reciprocalMueller). The
// angle is measured from p̂ = ŝ × k̂, and p̂ turns over with the ray.
// Step P2. Light crossing a Faraday rotator or a physical isolator is noted
// for their readouts, once per distinct light (a lamp's lines one by one):
// the companion rays of a beam parameter are not light.
function noteFaradayCrossing(surface, ray, forward) {
  const id = surface.el?.id;
  if (companionMode || !id || !(ray.wl > 0)) return;
  const list = faradayCrossings.get(id) || [];
  const power = Number(ray.power) || 0;
  const lines = ray.spec?.kind === 'lines' ? ray.spec.lines : null;
  const total = lines ? lines.reduce((sum, l) => sum + l.w, 0) : 0;
  // The wavelengths the element weighs, to their ends (a pulse's tails reach
  // past its half-maximum width): what a material without data there cannot
  // turn, for the pop-up that says so.
  const sampled = lines ? [] : faradaySamples(ray).filter(x => x.w > 0).map(x => x.nm);
  const span = sampled.length ? { lo: Math.min(...sampled), hi: Math.max(...sampled) } : { lo: ray.wl, hi: ray.wl };
  const entries = lines && total > 0
    ? lines.map(l => ({ wl: l.nm, bw: 0, lo: l.nm, hi: l.nm, power: power * l.w / total }))
    : [{ wl: ray.wl, bw: Number(ray.bw) || 0, ...span, power }];
  for (const e of entries) {
    const same = list.find(c => c.forward === forward && Math.abs(c.wl - e.wl) < 1e-6 && Math.abs(c.bw - e.bw) < 1e-6);
    // Two lights of one centre and width (a flat band and a pulse) are one
    // entry for the readout, spanning both.
    if (same) Object.assign(same, { power: same.power + e.power, lo: Math.min(same.lo, e.lo), hi: Math.max(same.hi, e.hi) });
    else list.push({ ...e, forward });
  }
  faradayCrossings.set(id, list);
}
// The light that crossed a Faraday rotator or a physical isolator in the
// last trace: [{ wl, bw, lo, hi, forward, power }], forward meaning along its
// arrow, lo and hi the ends of the wavelengths it weighed.
export const faradayReading = elementId => faradayCrossings.get(elementId) || [];

// Step P3. The two beams a birefringent crystal splits light into are traced
// as mutually incoherent (decision 6 of issue #313): their powers add, which
// is exact while they stay orthogonal where they overlap. Each beam carries
// the split it came from and whether it is the ordinary or the
// extraordinary beam (ray.crystalBranches), whatever happens to it later.
export const CRYSTAL_PHASE_ISSUE = 'the ordinary and extraordinary beams of a birefringent crystal are treated as mutually incoherent; their relative phase is not modelled';
export const CRYSTAL_POWER_NOTE = 'The two beams a beam displacer split this light into overlap here, or overlapped on the way, at shared wavelengths and in polarization states that are not orthogonal, so in reality they interfere; their powers are added as if they did not, so the power shown can be off by up to their interference term';
export const CRYSTAL_POLARIZATION_NOTE = 'Both beams a beam displacer split this light into reach here: their relative phase is not modelled, so the polarization shown is their power-weighted average, not the state of their overlap';
// A pulse whose band reaches past the crystal's data: the delay spread across
// it, and so its duration, is not known past the crystal.
export const CRYSTAL_PULSE_ISSUE = 'The crystal\'s data do not cover this pulse\'s whole band, so the dispersion it adds is not known; pulse duration past the beam displacer unavailable';
// Light a crystal or a specimen generated that still carries the record of
// the pulse that made it: its own duration is not modelled, so there is
// nothing to disperse.
export const CRYSTAL_GENERATED_ISSUE = 'This light was generated from another pulse and has no pulse duration of its own here; its duration past the beam displacer is unavailable';
const declinedPulse = (ray, pulse, issue) => (issue && pulse ? { pulse: { ...pulse, field: null, fieldIssue: issue } }
  : pulse !== ray.pulse ? { pulse } : {});
// Why a pulse entering a crystal has no duration past it, or null. The band
// checked is the light's own where it enters: what filters before it left of
// the record's spectrum, over the whole train where the ray is one sample of
// it (drawnPulse). It decides only whether to decline.
function crystalPulseIssue(ray, data) {
  const pulse = ray.pulse;
  if (!pulse || pulse.fieldIssue || ray.incoherent) return null;
  if (ray.pulseBorrowed) return CRYSTAL_GENERATED_ISSUE;
  const drawn = drawnPulse(ray);
  const pieces = drawn.spectrumReshaped && Array.isArray(drawn.filteredPieces) ? drawn.filteredPieces : [];
  const edges = pieces.length ? pieces.flatMap(piece => [piece.lo, piece.hi]) : [pulse.spectrumLoNm, pulse.spectrumHiNm];
  return edges.some(nm => Number.isFinite(nm) && principalIndices(data, nm).issue) ? CRYSTAL_PULSE_ISSUE : null;
}
// What the crystal's dispersion needs to know of the element's settings.
const crystalParams = data => ({ material: data.material, noCustom: data.noCustom, neCustom: data.neCustom });
const CRYSTAL_BORN_INSIDE_NOTE = 'Light that starts inside a beam displacer is traced as its ordinary wave';

// Whether the tracer has lost track of a displacer on a stretch of a ray: it
// meets no surface within RAY_START_MM of where a ray sets out, from its
// source or from the last element, so a ray can be inside a block without the
// wave it would have there, or outside with it. Told from the block itself, at
// the first point where a face can be met. Null without a displacer.
const RAY_START_MM = 0.05;
function displacerMissed(surfaces) {
  const blocks = new Map();
  for (const { kind, el, data, a, b } of surfaces) {
    if (kind !== 'uniaxial' || !data?.centre) continue;
    const t = norm(sub(b, a)), n = { x: -t.y, y: t.x }, id = el?.id || null;
    if (!blocks.has(id)) blocks.set(id, []);
    blocks.get(id).push({ a, out: dot(sub(a, data.centre), n) >= 0 ? n : mul(n, -1) });
  }
  if (!blocks.size) return null;
  const holds = (faces, p) => faces.every(({ a, out }) => dot(sub(p, a), out) < -1e-9);
  return (wave, from, to) => {
    const next = add(from, mul(norm(sub(to, from)), RAY_START_MM));
    if (wave) return !holds(blocks.get(wave.el) || [], next);
    return [...blocks.values()].some(faces => holds(faces, from) || holds(faces, next));
  };
}

function noteDisplacerCrossing(surface, ray, issue = null) {
  const id = surface.el?.id;
  if (companionMode || !id || !(ray.wl > 0)) return;
  const list = displacerCrossings.get(id) || [];
  const power = Number(ray.power) || 0;
  const bw = Number(ray.bw) || 0;
  const same = list.find(c => Math.abs(c.wl - ray.wl) < 1e-6 && Math.abs(c.bw - bw) < 1e-6);
  if (same) {
    same.power += power;
    if (issue && !same.issue) same.issue = issue;
  } else list.push({ wl: ray.wl, bw, power, issue });
  displacerCrossings.set(id, list);
}
// The light that entered a beam displacer in the last trace: [{ wl, bw,
// power, issue }], `issue` naming why some of it could not be traced.
export const displacerReading = elementId => displacerCrossings.get(elementId) || [];

// A beam of a split reaching an element: its state is recorded under the
// element's interaction key, before the element acts on it.
function recordCrystalArrival(ray, surface, point) {
  if (companionMode || !ray.crystalBranches?.length || !(ray.power > 0 || ray.intensity > 0)) return;
  const key = surfaceInteractionKey(surface);
  const bySplit = crystalArrivals.get(key) || new Map();
  for (const branch of ray.crystalBranches) {
    const entry = bySplit.get(branch.split) || { o: [], e: [] };
    entry[branch.branch].push({ stokes: cloneStokes(ray.stokes), at: point ? { x: point.x, y: point.y } : null, band: crystalBand(ray) });
    bySplit.set(branch.split, entry);
  }
  crystalArrivals.set(key, bySplit);
}
// Two beams of a split meet where rays of both arrive within this distance
// of each other: an element both cross at different places, or a detector
// both reach side by side, does not overlap them.
export const CRYSTAL_MEET_MM = 0.1;
// The wavelengths a beam carries: { points } for lines (a monochromatic
// beam, a lamp's lines) or { lo, hi } for a continuous band (a spectrum, or
// the cell a broadband sample stands for). Two beams that share none have no
// cross term in their average power.
function crystalBand(ray) {
  if (ray.spec?.kind === 'lines' && Array.isArray(ray.spec.lines)) return { points: ray.spec.lines.map(l => l.nm) };
  if (ray.spec) {
    const [lo, hi] = spectrumSupport(ray.spec);
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) return { lo, hi };
  }
  const cell = sampleCell(ray);
  if (cell) return { lo: cell[0], hi: cell[1] };
  const half = (Number(ray.bw) || 0) / 2;
  return half > 0 ? { lo: ray.wl - half, hi: ray.wl + half } : { points: [ray.wl] };
}
// Whether two bands share wavelengths: two continuous bands by an overlap of
// positive width (bands that only touch share no light), a line by lying in
// a band, two lines by coinciding. A band that is not known is shared.
function bandsShare(a, b) {
  if (!a || !b) return true;
  const LINE_NM = 1e-6;
  if (a.points && b.points) return a.points.some(x => b.points.some(y => Math.abs(x - y) <= LINE_NM));
  if (a.points || b.points) {
    const [line, band] = a.points ? [a, b] : [b, a];
    return line.points.some(x => x >= band.lo - LINE_NM && x <= band.hi + LINE_NM);
  }
  return Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 1e-9 * Math.max(1, a.hi - a.lo, b.hi - b.lo);
}
// The distance between two places, each a point ({ x, y }) or a stretch of
// ray ({ a, b }).
function placeDistance(p, q) {
  const seg = v => (v.a ? v : { a: v, b: v });
  const s = seg(p), t = seg(q);
  const cross = (o, u, v) => (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x);
  const d1 = cross(s.a, s.b, t.a), d2 = cross(s.a, s.b, t.b), d3 = cross(t.a, t.b, s.a), d4 = cross(t.a, t.b, s.b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(distToSegment(s.a, t.a, t.b), distToSegment(s.b, t.a, t.b), distToSegment(t.a, s.a, s.b), distToSegment(t.b, s.a, s.b));
}
// Whether two lists of arrivals ({ stokes, at, band }) hold a pair that
// overlaps, in place and in wavelength, in states that are not orthogonal.
// An arrival without a place or a band (none is known) counts as
// overlapping in it.
const crystalArrivalsMeet = (os, es) => os.some(a => es.some(b =>
  bandsShare(a.band, b.band)
  && (!a.at || !b.at || placeDistance(a.at, b.at) <= CRYSTAL_MEET_MM)
  && polarizationRelation(a.stokes, b.stokes) !== 'orthogonal'));
const crystalMetAt = (key, split) => {
  const entry = crystalArrivals.get(key)?.get(split);
  if (!entry || !entry.o.length || !entry.e.length) return false;
  // Every ray of a reading asks this of the same element: compared once for
  // the arrivals recorded so far.
  const count = entry.o.length + entry.e.length;
  if (entry.compared !== count) {
    entry.compared = count;
    entry.met = crystalArrivalsMeet(entry.o, entry.e);
  }
  return entry.met;
};

// The warnings a reading carries from the beams of a split that it
// integrates, each given as { stokes, power, crystalBranches, history, at }
// (history: the ray's interaction string up to the reading; at: where it
// reaches the reading). Raised from the records and the states the beams
// arrive in, not from the order the tracer met them: the power warning where
// both beams of one split meet at the reading (within CRYSTAL_MEET_MM) in
// states that are not orthogonal, or where either passed an element at which
// both met so; the polarization caveat wherever both reach.
export function crystalBranchNotes(contributions) {
  const bySplit = new Map();
  let met = false;
  for (const c of contributions) {
    if (!c.crystalBranches?.length || !(c.power > 0)) continue;
    const visited = String(c.history || '').split('/');
    for (const branch of c.crystalBranches) {
      const entry = bySplit.get(branch.split) || { o: [], e: [] };
      entry[branch.branch].push({ stokes: c.stokes || null, at: c.at || null, band: c.band || null });
      bySplit.set(branch.split, entry);
      if (!met && visited.some(key => key && crystalMetAt(key, branch.split))) met = true;
    }
  }
  let both = false;
  for (const { o, e } of bySplit.values()) {
    if (!o.length || !e.length) continue;
    both = true;
    if (crystalArrivalsMeet(o, e)) met = true;
  }
  return [...(met ? [CRYSTAL_POWER_NOTE] : []), ...(both ? [CRYSTAL_POLARIZATION_NOTE] : [])];
}

// The light's spectrum as weighted wavelengths: a lamp's lines, a band on a
// grid, or the one wavelength of a line without a spectrum.
const FARADAY_GRID = 96;
// A slice that dispersive glass cut from a band (spec null) is sampled
// across its own part of the band, so a Faraday element still sees its
// wavelengths turn apart.
const faradaySamples = ray => {
  const of = spec => spectrumSamples(spec, FARADAY_GRID)?.map(s => ({ nm: s.wl, w: s.weight }));
  return of(ray.spec)
    || (!ray.spec && ray.spectralContinuum && ray.spectralHi > ray.spectralLo ? of(sliceProfile(ray, [ray.spectralLo, ray.spectralHi])) : null)
    || [{ nm: ray.wl, w: 1 }];
};
// The Stokes vectors of the samples added in power and normalized: light of
// one band whose state differs from one wavelength to another is, to an
// instrument that does not resolve the spectrum, partly polarized. Null
// when nothing is left.
function averagedStokes(parts) {
  const S = [0, 0, 0, 0];
  for (const { w, stokes } of parts) {
    if (!(w > 0)) continue;
    const v = stokesVector(stokes);
    for (let k = 0; k < 4; k++) S[k] += w * v[k];
  }
  if (!(S[0] > 0)) return null;
  return { s1: S[1] / S[0], s2: S[2] / S[0], s3: S[3] / S[0] };
}
const dop = stokes => (stokes ? Math.hypot(stokes.s1, stokes.s2, stokes.s3) : 0);
// A state's degree of polarization may fall by this much across a band
// before the readings past it say the state varies with wavelength.
const FARADAY_DOP_DROP = 0.01;
// Whether a Faraday element left the wavelengths of a light in states that
// differ at all: the weighted mean distance of their normalized Stokes
// vectors from the mean one. Any difference is information the average
// does not carry: a later element that acts differently at each wavelength
// can be wrong by up to this distance times the power, and no smaller bound
// holds in general (Andrea's 53 µW of 1 W from a fall in the degree of
// polarization of 4e-7), so any is marked.
const STATES_DIFFER = 1e-9;
function statesSpread(parts) {
  const mean = averagedStokes(parts);
  if (!mean) return 0;
  // The components are already S/S0, as the mean's are: identical partly
  // polarized states are at distance zero.
  let total = 0, sum = 0;
  for (const { w, stokes } of parts) {
    if (!(w > 0) || !stokes) continue;
    sum += w * Math.hypot(stokes.s1 - mean.s1, stokes.s2 - mean.s2, stokes.s3 - mean.s3);
    total += w;
  }
  return total > 0 ? sum / total : 0;
}
// How far the state of any wavelength in the band (more than 1e-3 of the
// strongest's power) lies from the average state carried: the bound a
// polarizer after it needs (spreadReshape).
function maxStateSpread(parts) {
  const mean = averagedStokes(parts);
  if (!mean) return 0;
  const floor = 1e-3 * Math.max(0, ...parts.map(p => p.w || 0));
  let most = 0;
  for (const { w, stokes } of parts) {
    if (!(w > floor) || !stokes) continue;
    most = Math.max(most, Math.hypot(stokes.s1 - mean.s1, stokes.s2 - mean.s2, stokes.s3 - mean.s3));
  }
  return most;
}
// A caveat joins those the light already carries (a child otherwise keeps
// its parent's caveat and drops its own).
const appendCaveat = (ray, text) => {
  if (!text) return {};
  const previous = ray.approximation;
  return { approximation: !previous ? text : previous.includes(text) ? previous : `${previous}. ${text}`, replacesApproximation: true };
};
// Step P2: an element that passes each wavelength by a share that depends on
// its polarization (a polarizer, a polarizing beamsplitter's port, a glass
// face at an angle), met by light whose wavelengths a Faraday element left in
// different states. Its power is right from the average state; its spectrum
// is not: the share of wavelength λ, m00·(1 + d·s(λ)) for the element's
// diattenuation vector d, differs from the average's m00·(1 + d·s̄) by at
// most |d|·spread/(1 + d·s̄) of it. Where that bound exceeds 1 % (the
// isolator's own reshaping test) the spectrum and the duration are declared
// not computed.
const SPECTRUM_RESHAPE = 0.01;
// Points across a band (or a slice of one) on the spectrum a physical
// isolator reshapes: one every 0.04 nm, from 257 to 4097. Its leak dips by
// the polarizers' extinction within a few nm of the design wavelength, which
// the default 65 points across a 15 fs pulse's 160 nm step over (a 2 nm
// band-pass after it read 4.8 % off the same filter before it; 0.16 nm left
// 0.8 % at 60 dB). A slice gets the same spacing, not the whole count.
const ISOLATOR_STEP_NM = 0.04;
const isolatorGrid = widthNm => Math.min(4097, Math.max(257, Math.ceil(widthNm / ISOLATOR_STEP_NM) + 1));
const spreadSpectrumNote = what => `Spectrum past ${what} not computed: this light's polarization varies across its spectrum since a Faraday element, and ${what} passes each wavelength by its own share; the power right past it is exact only if nothing between them passes wavelengths by their own shares (a filter, an angled glass face, a Faraday element), and what a later filter selects is not computed`;
const spreadPulseIssue = what => `Polarization varying across the spectrum since a Faraday element, passed by ${what} wavelength by wavelength — not one scalar pulse; duration unavailable`;
function spreadReshape(ray, d, what) {
  // Only light that was broadband at a Faraday element has a spread; a slice
  // dispersive glass cut from it (spec null) still carries the average state.
  const spread = ray.stateSpread || 0;
  if (!(spread > 0)) return null;
  const size = Math.hypot(d[0], d[1], d[2]);
  const states = ray.polMod ? [ray.polMod.stokesHigh, ray.polMod.stokesLow] : [ray.stokes];
  const lowest = Math.min(...states.map(st => 1 + (st ? d[0] * st.s1 + d[1] * st.s2 + d[2] * st.s3 : 0)));
  if (!(size * spread > SPECTRUM_RESHAPE * lowest)) return null;
  return {
    caveat: appendCaveat(ray, spreadSpectrumNote(what)),
    pulse: ray.pulse ? { ...ray.pulse, field: null, fieldIssue: spreadPulseIssue(what) } : null,
  };
}
// The caveat a second Faraday element leaves: it replaces the caveats an
// earlier Faraday element left, and joins any other.
const chainCaveat = previous => {
  const kept = (previous || '').split('. ').filter(part => part && !/Faraday|optical isolator/.test(part));
  return { approximation: [...kept, faradayChainNote].join('. '), replacesApproximation: true };
};
// The parts of a spectrum a test leaves out, as ranges in nm: runs of
// consecutive samples, so a band missing data at both ends names both parts.
const nmRanges = (samples, missing) => {
  const runs = [];
  let run = null;
  for (const s of samples) {
    if (missing(s)) { if (run) run.push(s.nm); else runs.push(run = [s.nm]); } else run = null;
  }
  const label = r => { const lo = Math.min(...r), hi = Math.max(...r); return hi - lo > 0.5 ? `${Math.round(lo)}–${Math.round(hi)} nm` : `${Math.round(lo)} nm`; };
  return runs.map(label).join(' and ');
};
const faradayUnknownNote = issue => `Polarization not computed past a Faraday rotator: ${issue}; the state shown is the one that arrived`;
const faradayPartNote = (part, issue) => `Polarization not computed past a Faraday rotator for ${part} of this light's spectrum (${issue}); that part keeps the state it arrived with`;
const faradayIsolatorNote = issue => `Isolation not computed at an optical isolator: ${issue}; this light passed as through an ideal one-way gate`;
const faradayIsolatorPartNote = (part, issue) => `Isolation not computed at an optical isolator for ${part} of this light's spectrum (${issue}); that part passed as through an ideal one-way gate`;
const faradaySpreadNote = 'The polarization of this light varies across its spectrum after a Faraday element: it is carried as the spectrum\'s average, which gives the power a polarizer passes but not the spectrum it leaves, as long as nothing between them passes wavelengths by their own shares (a filter, an angled glass face, a Faraday rotator or isolator)';
// Light whose state is already a spectrum's average meets an element that
// turns each wavelength differently: the wavelengths' own states, which it
// needs, are no longer known.
const faradayChainNote = 'Polarization and power not computed past a second Faraday element: an earlier one turned this light\'s wavelengths differently, and its state and spectrum since are averages; this element acts differently at each wavelength, so what leaves it, and what a polarizer passes after it, are not computed';
// A leak whose field changes sign across the band, or whose state varies
// across it, is not one scalar pulse: its duration is not computed.
const FARADAY_PULSE_UNAVAILABLE = 'Spectrum reshaped by an optical isolator, whose field can change sign or polarization across it — not one scalar pulse; duration unavailable';
const FARADAY_ROTATOR_PULSE_UNAVAILABLE = 'Polarization turned differently across the spectrum by a Faraday rotator — not one scalar pulse; duration unavailable';
const FARADAY_MODULATOR_NOTE = 'Spectrum and polarization past an optical isolator not computed for a modulator\'s two states: each crosses it differently at each wavelength, and its power and state are averaged over the spectrum';
const FARADAY_MODULATOR_ROTATOR_NOTE = 'Polarization and power past a Faraday rotator not computed for a modulator\'s two states: each turns differently at each wavelength, and they are turned at the centre one';
const sameStokes = (a, b) => (!a && !b) || (a && b && Math.hypot(a.s1 - b.s1, a.s2 - b.s2, a.s3 - b.s3) < 1e-9);

function crossingAxisDeg(surface, d, axisDeg) {
  const forward = rotPt(1, 0, surface.el?.rot || 0);
  return dot(d, forward) < 0 ? -axisDeg : axisDeg;
}
const legacyAxis = a => (a < 0 ? a + 180 : a);

// A specular reflection turns the state by the ideal mirror, diag(1, 1, −1,
// −1): ŝ stays out of the screen while p̂ = ŝ × k̂ turns over with the ray.
// It applies to every child that leaves on the side the light arrived from --
// plane, curved, conic and D-shaped mirrors, galvo and polygon facets, DMD,
// deformable and SLM surfaces, dichroic, beamsplitter and etalon
// reflections, reflective grating orders, total internal reflection, and the
// two mirrors of a retroreflector -- unless the element states the outgoing
// state itself (a polarizing beamsplitter's ports, generated light) or the
// light is scattered diffusely, which keeps its state as before.
//
// The Stokes vector drops the field's overall phase, and the mirror's Jones
// matrix diag(1, −1) does not keep it for every state: it leaves p alone and
// turns s over. The coherent phase therefore takes the difference
// (reflectionPhase), so that the scalar phase and the state together still
// describe the reflected field.
function reflectPolarization(ray, children, n) {
  if (!n) return;
  const arriving = ray.dx * n.x + ray.dy * n.y;
  if (!arriving) return;
  for (const child of children) {
    if ('stokes' in child || child.scattered) continue;
    if (!(dot(child.d, n) * arriving < 0)) continue;
    child.phaseShift = (Number.isFinite(child.phaseShift) ? child.phaseShift : 0) + reflectionPhase(ray.stokes);
    if (!(ray.stokes || ray.polMod)) continue;
    const stokes = mirroredStokes(ray.stokes);
    if (stokes && (stokes.s2 !== ray.stokes.s2 || stokes.s3 !== ray.stokes.s3)) {
      // The ray carries on with the new state, as at a prism face; the
      // segment it starts on is recorded for probes (segmentPolarization).
      child.stokes = stokes;
      child.pol = legacyPolarization(stokes);
      child.faceStokes = true;
    }
    const polMod = 'polMod' in child ? child.polMod : ray.polMod;
    if (polMod) {
      child.polMod = { ...polMod, stokesHigh: mirroredStokes(polMod.stokesHigh), stokesLow: mirroredStokes(polMod.stokesLow) };
    }
  }
}

// Total internal reflection at a face that follows Fresnel (a prism, or glass
// set to bare glass): |r_s| = |r_p| = 1, so no power is lost, but s and p
// come back with different phases, the retardance of total internal
// reflection (Born and Wolf, section 1.5.4). fresnelReflectionMueller carries
// both that retardance and the mirror's own turn of p̂, so it replaces the
// ideal mirror reflectPolarization would otherwise apply. Unpolarized light
// stays unpolarized. Glass carries no carrier phase (carrierPhaseIssue), so
// only the state changes. Glass on per-surface transmission keeps the ideal
// mirror.
function totalReflectionPolarization(ray, n1, n2, cosIncidence) {
  const m = fresnelReflectionMueller(n1, n2, cosIncidence);
  if (!m) return {};
  const turn = stokes => {
    if (!stokes) return null;
    const [S0, S1, S2, S3] = applyMueller(m, stokesVector(stokes));
    return S0 > 0 ? { s1: S1 / S0, s2: S2 / S0, s3: S3 / S0 } : { ...stokes };
  };
  if (!(ray.stokes || ray.polMod)) return {};
  // Setting `stokes` (null for unpolarized light) tells reflectPolarization
  // this child's state is already set, so the mirror is not applied twice.
  const stokes = turn(ray.stokes);
  const out = { stokes, pol: legacyPolarization(stokes), faceStokes: true };
  if (ray.polMod) out.polMod = { ...ray.polMod, stokesHigh: turn(ray.polMod.stokesHigh), stokesLow: turn(ray.polMod.stokesLow) };
  return out;
}

// The phase a reflection adds to the coherent field, beyond the element's own
// (a beamsplitter's π/2). A perfect conductor reflects with Jones matrix
// diag(1, −1) in the p, s basis (Born and Wolf's signs: r_p = +1, r_s = −1).
// A linear state at θ is carried, here and on cameras, as the real Jones
// vector (cos θ, sin θ) with θ in [0°, 180°) (linearJones), and the mirror
// sends it to the mirrored state's vector times ±1: +1 for p (θ = 0), −1 for
// every other angle, s included. Coherent light is always linear here (a
// waveplate carries no carrier phase); any other polarized state gets 0, and
// unpolarized light keeps the single π every mirror gave before step A2.
function reflectionPhase(stokes) {
  if (!stokes) return Math.PI;
  const before = legacyPolarization(stokes), after = legacyPolarization(mirroredStokes(stokes));
  if (typeof before !== 'number' || typeof after !== 'number') return 0;
  const a = linearJones(before), b = linearJones(after);
  return b[0].re * a[0].re - b[1].re * a[1].re < 0 ? Math.PI : 0;
}

const retardPolMod = (polMod, axisDeg, retardanceDeg) => ({
  ...polMod,
  stokesHigh: applyRetarder(polMod.stokesHigh, axisDeg, retardanceDeg),
  stokesLow: applyRetarder(polMod.stokesLow, axisDeg, retardanceDeg),
});

// Specimen channels whose yield depends on peak power: the registry's
// nonlinear kinds. Its linear kinds scale with the average power alone.
// Read at call time: elements.js and this module import each other.
const needsPeakPower = kind => NONLINEAR_SIGNAL_KINDS.some(([nonlinear]) => nonlinear === kind);

// interaction -> array of child rays [{d, wl?, intensity?, tag?}] ; [] = absorbed
const clampFraction = value => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

// Diffuse (Lambertian) part of the retinal reflection. Only the light headed
// for the pupil can leave the eye; the rest would land on the absorbing eye
// wall, so it is not traced. The escaping share is the 3-D Lambertian fraction
// for the pupil seen from the hit point -- sin^2 of the half-angle on axis --
// estimated from the in-plane extent, and it is carried by a small fan aimed
// across the pupil, spaced evenly in sin(angle) so each ray carries an equal
// share, as Lambertian light does.
const RETINA_SCATTER_RAYS_LINE = 9;
const RETINA_SCATTER_RAYS_SAMPLE = 3;
function retinalScatter(ray, hit, s, d, n, fraction) {
  const data = s.data;
  const distance = Number(data.pupilDistance), half = Number(data.pupilHalf);
  if (!(distance > 0) || !(half > 0) || !(fraction > 0)) return [];
  // Towards the pupil: the normal facing back along the incoming ray.
  const inward = dot(d, n) < 0 ? n : mul(n, -1);
  const along = norm(sub(s.b, s.a));
  const mid = mul(add(s.a, s.b), 0.5);
  const offset = dot(sub(hit.p, mid), along);
  // Sines of the angles, from the inward normal, to the two pupil edges.
  const sineTo = edge => {
    const lateral = edge - offset;
    return lateral / Math.hypot(lateral, distance);
  };
  const lo = sineTo(-half), hi = sineTo(half);
  const share = ((hi - lo) / 2) ** 2;
  if (!(share > 0)) return [];
  const count = ray.sample == null ? RETINA_SCATTER_RAYS_LINE : RETINA_SCATTER_RAYS_SAMPLE;
  const out = [];
  for (let k = 0; k < count; k++) {
    const sine = lo + (hi - lo) * (k + 0.5) / count;
    const cosine = Math.sqrt(Math.max(0, 1 - sine * sine));
    out.push({
      d: norm(add(mul(inward, cosine), mul(along, sine))),
      intensity: ray.intensity * fraction * share / count,
      tag: 'retina-S' + k, retainWeak: true, scattered: true,
    });
  }
  return out;
}

// Which pass over a D-shaped pickoff this is for the arriving beam, and
// whether the mirror reflects it. Each beam carries its own count per mirror,
// held at 2: every pass after the second behaves as the second, so a loop
// through the mirror repeats from there on, and loopState, which compares the
// count, sums it only from there.
function pickoffPass(ray, pickoff) {
  const pass = (ray.pickoffPasses?.[pickoff.id] || 0) + 1;
  const reflects = pickoff.reflectsOn === 'first' ? pass === 1 : pass >= 2;
  return { reflects, passes: { ...(ray.pickoffPasses || {}), [pickoff.id]: Math.min(2, pass) } };
}

// The nearest surface a ray really meets. A D-shaped pickoff on a pass it
// lets go by is not met at all: the beam passes beside its edge, so nothing
// about it changes -- its phase, a point source's range, what collects it --
// and the pass is only counted. `passed` lists the pickoffs gone by.
function nearestMetHit(r, surfaces) {
  const p = { x: r.x, y: r.y }, d = { x: r.dx, y: r.dy };
  let pool = surfaces, hit = nearestHit(p, d, pool, r.last);
  const passed = [];
  while (hit?.surface.data.pickoff && !pickoffPass(r, hit.surface.data.pickoff).reflects) {
    const goneBy = hit.surface;
    passed.push(goneBy.data.pickoff);
    pool = pool.filter(s => s !== goneBy);
    hit = nearestHit(p, d, pool, r.last);
  }
  return { hit, passed };
}

function interact(ray, hit) {
  const s = hit.surface, d = { x: ray.dx, y: ray.dy }, k = s.kind, data = s.data;
  const t = norm(sub(s.b, s.a));
  if (crossingSameSpecimen(ray, s)) return [{ d }];
  // The spectral model supplies average energy, not a combined temporal
  // field. Do not seed a nonlinear converter or a nonlinear specimen with
  // the representative arm's obsolete pulse: their yield depends on peak
  // power. Continue the unconverted input, and carry the limitation into
  // every downstream readout. What acts on average power -- a chopper, an
  // acousto- or electro-optic modulator, a linear specimen channel
  // (fluorescence, spontaneous Raman, retardance) -- needs no temporal
  // field and behaves as it does on any other beam.
  if (ray.pulse?.interferenceUnknown && (
    (k === 'transmit' && data.convert && data.convert !== 'none')
    || k === 'opoin'
    || (k === 'specimen' && (data.channels || []).some(c => needsPeakPower(c.kind))))) {
    const note = 'Nonlinear response after interference unavailable; unconverted input shown';
    return [{ d, approximation: note, intensity: ray.intensity * (k === 'specimen'
      ? (data.transmitExc ? Math.min(1, Math.max(0, data.transmission ?? 1)) : 0) : 1) }];
  }
  // A parabola x = -y^2/(4f) has gradient (1, y/(2f)) in its own frame, so
  // the exact normal is available at any point on it. Using it rather than
  // the facet chord is what makes reflection off the curve exact.
  const parabolaNormal = () => {
    const { cx, cy, ux, uy, f } = data.parab;
    // hit.p is on a facet CHORD, not on the curve, so its height is not quite
    // the height at which the ray really meets the parabola. Using it directly
    // leaves an error that grows as the facets get long relative to the
    // curvature: negligible at f = 25, but measurable at f = 5.
    // Solve the ray against the curve itself. With a = local x, b = local y
    // and the surface a + b^2/(4f) = 0, substituting a = a0 + t*da and
    // b = b0 + t*db gives a quadratic in t.
    const rx = ray.x - cx, ry = ray.y - cy;
    const a0 = rx * ux.x + ry * ux.y, b0 = rx * uy.x + ry * uy.y;
    const da = d.x * ux.x + d.y * ux.y, db = d.x * uy.x + d.y * uy.y;
    const k = 1 / (4 * f);
    const A = k * db * db, B = da + 2 * k * b0 * db, C = a0 + k * b0 * b0;
    let t = null;
    if (Math.abs(A) < 1e-12) {
      // Ray parallel to the axis: the equation is linear in t.
      if (Math.abs(B) > 1e-12) t = -C / B;
    } else {
      const disc = B * B - 4 * A * C;
      if (disc >= 0) {
        const root = Math.sqrt(disc);
        const t1 = (-B - root) / (2 * A), t2 = (-B + root) / (2 * A);
        // Both roots are real intersections with the full parabola; the facet
        // already told us which one the ray actually reached.
        const candidates = [t1, t2].filter(v => Number.isFinite(v));
        for (const v of candidates) {
          if (t === null || Math.abs(v - hit.t) < Math.abs(t - hit.t)) t = v;
        }
      }
    }
    // If the quadratic degenerates, the chord height is still the best
    // estimate available and is what the facets were built to approximate.
    const local = t === null
      ? (hit.p.x - cx) * uy.x + (hit.p.y - cy) * uy.y
      : b0 + t * db;
    const slope = local / (2 * f);
    return norm({ x: ux.x + uy.x * slope, y: ux.y + uy.y * slope });
  };
  const asphereNormal = () => {
    const profile = data.asphere;
    const offset = { x: hit.p.x - profile.cx, y: hit.p.y - profile.cy };
    const localY = dot(offset, profile.uy);
    const slope = asphereSlope(localY, profile);
    // Gradient of x - sag(y) = 0, transformed back to world coordinates.
    return norm(sub(profile.ux, mul(profile.uy, slope)));
  };
  const n = data.arc
    ? norm({ x: hit.p.x - data.arc.cx, y: hit.p.y - data.arc.cy })
    : data.parab ? parabolaNormal()
      : data.asphere ? asphereNormal()
      : perp(t);
  interactionNormal = n;

  switch (k) {
    case 'absorb': return [];
    case 'detector': return [];
    case 'retina': {
      const R = clampFraction(Number(data.refl ?? 0) / 100);
      if (!(R > 0)) return [];
      const diffuse = clampFraction(Number(data.diffuse ?? 0) / 100);
      const out = [];
      if (diffuse < 1) out.push({ d: reflect(d, n), intensity: ray.intensity * R * (1 - diffuse), tag: 'retina-R', retainWeak: true });
      if (diffuse > 0) out.push(...retinalScatter(ray, hit, s, d, n, R * diffuse));
      return out;
    }
    case 'gdd': {
      // A zero-thickness proxy for the net second-order spectral phase of a
      // grating/prism/chirped-mirror compressor. It does not bend the ray or
      // model a carrier phase; it only adds signed GDD to the running total.
      const applied = Number.isFinite(Number(data.gddFs2))
        ? Math.min(1000000, Math.max(-1000000, Number(data.gddFs2))) : 0;
      const efficiency = Math.min(1, Math.max(0.01, Number(data.efficiency) || 1));
      const incoming = Number.isFinite(ray.gdd) ? ray.gdd : 0;
      const delayChange = gddGroupDelayDifferenceFs(
        applied, ray.pulse?.spectrumLoNm, ray.pulse?.spectrumHiNm,
      );
      const incomingDelayDifference = Number.isFinite(ray.groupDelayDifferenceFs)
        ? ray.groupDelayDifferenceFs : 0;
      recordCompressor(s.el?.id, incoming, incoming + applied, ray.intensity < MIN_INT);
      return [{
        d,
        intensity: ray.intensity * efficiency,
        gdd: incoming + applied,
        groupDelayDifferenceFs: incomingDelayDifference
          + (Number.isFinite(delayChange) ? delayChange : 0),
      }];
    }
    case 'attenuate': {
      // A specimen with no signals yet still reports what illuminates it, so
      // the inspector can offer live emission defaults the moment one is
      // added (see specimenIncidentWls).
      if (specimenProbe && data.specimen) recordProbeBeam(s, ray, hit);
      return [{ d, intensity: ray.intensity * Math.min(1, Math.max(0, data.transmission ?? 1)) }];
    }
    case 'conicmirror': {
      // n points toward local +x. Only the chosen coated side reflects.
      if (dot(d, n) * data.frontSign >= 0) return [];
      const R = Math.min(1, Math.max(0, (data.refl ?? 98) / 100));
      return R > 0 ? [{ d: reflect(d, n), intensity: ray.intensity * R }] : [];
    }
    case 'mirror': {
      // partial reflectivity (cavity mirrors / output couplers): reflect R,
      // transmit 1-R. The transmitted leak exists only when the element's
      // "Trace transmitted beam" toggle is on -- an output coupler, where the
      // leak is the point. Off (the default), the leak is simply lost: the
      // user is budgeting the power that reaches the sample, and a 98 %
      // mirror's 2 % would only be clutter. Either way nothing is hidden: the
      // leak is drawn and traced, or it does not exist.
      // A D-shaped pickoff is met only on the pass it reflects (see
      // nearestMetHit); the light that leaves carries that pass in its count.
      const passes = data.pickoff ? { pickoffPasses: pickoffPass(ray, data.pickoff).passes } : {};
      const R = Math.min(1, Math.max(0, (data.refl ?? 100) / 100));
      // The mirror's sign is carried by the state (reflectionPhase): a perfect
      // conductor keeps p and turns s over, rather than turning both.
      if (R >= 1) return [{ d: reflect(d, n), phaseShift: 0, ...passes }];
      const out = [];
      if (R > 0) out.push({ d: reflect(d, n), intensity: ray.intensity * R, tag: 'R', retainWeak: true, ...passes });
      // Solid polygon wheels absorb coating losses; leaking through the
      // wheel would otherwise produce spurious internal facet reflections.
      if (R < 1 && !data.opaque && data.showTransmitted) out.push({ d, intensity: ray.intensity * (1 - R), tag: 'T', retainWeak: true, ...passes });
      return out;
    }
    case 'cmirror': {
      const R = Math.min(1, Math.max(0, (data.refl ?? 100) / 100));
      // A real spherical surface reflects off its own normal, and the
      // aberration follows from that. `data.arc` gives the exact normal at
      // the hit point, so no paraxial bend is applied or wanted: a sphere
      // does not bring marginal rays to the paraxial focus, and pretending
      // otherwise hid the entire reason parabolic mirrors exist.
      const focused = data.arc ? reflect(d, n) : lensBend(reflect(d, n), hit.p, s, data.f);
      // Only a mirror drawn without its real surface is an ideal focuser.
      const lensPathMm = data.arc ? 0 : idealLensPathMm(hit.p, s, data.f);
      if (R >= 1) return [{ d: focused, lensPathMm }];
      const out = [];
      if (R > 0) out.push({ d: focused, intensity: ray.intensity * R, tag: 'R', retainWeak: true, lensPathMm });
      // As for a flat mirror: the leak is traced only when asked for.
      if (R < 1 && data.showTransmitted) out.push({ d, intensity: ray.intensity * (1 - R), tag: 'T', retainWeak: true });
      return out;
    }
    case 'metalens': {
      const efficiency = Math.min(1, Math.max(0, Number(data.focusEff) / 100 || 0));
      const sampled = ray.bw > 0;
      const samples = wlSamples(ray);
      return samples.map((sample, i) => {
        const focalLength = metalensFocalLength(data, sample.wl);
        recordMetalensHit(s.el?.id, sample.wl, focalLength);
        return {
          d: lensBend(d, hit.p, s, focalLength),
          wl: sample.wl,
          bw: sampled ? 0 : ray.bw,
          ...(sampled ? {
            spec: null,
            color: wavelengthToColor(sample.wl),
            spectralCount: samples.length,
            tag: `w${i}`,
            ...(ray.spec?.kind !== 'lines' ? { bandSample: true, held: [sample.spectralLo, sample.spectralHi] } : {}),
          } : {}),
          intensity: ray.intensity * efficiency * (sampled ? sample.weight : 1),
        };
      });
    }
    case 'lens': {
      // transmission efficiency (AR-coating/absorption loss): a straight
      // power/intensity attenuation, no deviation of the focused direction.
      const T = Math.min(1, Math.max(0, (data.transEff ?? 100) / 100));
      const bent = lensBend(d, hit.p, s, data.f);
      if (Number.isFinite(data.objectiveNA) && Number.isFinite(data.objectiveMediumIndex)) {
        // An objective remains an equivalent paraxial plane, but its rated
        // object-space cone is a real acceptance boundary. From the rear,
        // validate the outgoing sample-side direction; from the sample,
        // validate the incoming collection direction. This clips rays
        // qualitatively without pretending to model the internal groups.
        const forward = rotPt(1, 0, s.el?.rot || 0);
        const rearToFront = dot(d, forward) >= 0;
        const objectDirection = rearToFront ? bent : d;
        const objectAxis = rearToFront ? forward : mul(forward, -1);
        const sinAngle = Math.abs(objectDirection.x * objectAxis.y - objectDirection.y * objectAxis.x);
        const acceptedSin = Math.min(1, Math.max(0, data.objectiveNA / data.objectiveMediumIndex));
        if (sinAngle > acceptedSin + 1e-9) return [];
      }
      const materialGVD = data.gddMaterial
        ? glassGVD(data.gddMaterial, ray.wl) : null;
      const estimatedGdd = Number.isFinite(materialGVD) && Number.isFinite(data.gddThicknessMm)
        ? materialGVD * Math.max(0, data.gddThicknessMm) : 0;
      const delayChange = data.gddMaterial && Number.isFinite(data.gddThicknessMm)
        ? glassGroupDelayDifferenceFs(
          data.gddMaterial, ray.pulse?.spectrumLoNm, ray.pulse?.spectrumHiNm,
          Math.max(0, data.gddThicknessMm),
        ) : null;
      return [{
        d: bent,
        intensity: ray.intensity * T,
        lensPathMm: idealLensPathMm(hit.p, s, data.f),
        gdd: (Number.isFinite(ray.gdd) ? ray.gdd : 0) + estimatedGdd,
        groupDelayDifferenceFs: (Number.isFinite(ray.groupDelayDifferenceFs)
          ? ray.groupDelayDifferenceFs : 0) + (Number.isFinite(delayChange) ? delayChange : 0),
      }];
    }
    case 'refract': {
      const materialId = s.el?.id || null;
      const inside = materialId !== null && ray.medium === materialId;
      // Catalogue glass is dispersive: a broadband ray must be sampled across
      // its bandwidth so each wavelength refracts by its own n(λ) and the
      // beam actually fans out (e.g. white light through a prism). A fixed
      // user-set index (glass rods) has no dispersion to sample.
      const materialDispersive = isDispersiveGlass(data.material);
      const dispersive = materialDispersive && ray.bw > 0;
      // A split pulse's samples refract by the exact curve: their phases are
      // read from these paths, and the cache's 0.1 nm buckets would move the
      // angles enough to show in the GDD. Other light keeps the cached index.
      const indexAt = (dispersive || ray.pathPhase) ? glassIndexUnbucketed : glassIndex;
      const transmitAt = (wl, intensity = ray.intensity, tag, bandwidth = ray.bw) => {
        const dispersiveIor = materialDispersive ? indexAt(data.material, wl) : data.ior;
        const materialIor = Math.min(2.5, Math.max(1.01, dispersiveIor || 1.52));
        // A broadband source born inside the body initially carries one
        // center-wavelength IOR. Once sampled at the exit, each wavelength
        // must use its own incident index or the spectrum keeps one angle.
        const n1 = inside ? (dispersive ? materialIor : (ray.ior || materialIor)) : (ray.ior || 1);
        const n2 = inside ? 1 : materialIor;
        // A discretized dispersion sample (bandwidth explicitly forced to 0)
        // is now effectively monochromatic — drop the inherited profile
        // rather than carrying the parent's full-width spec forward. The
        // key is omitted entirely (not set to undefined) for a plain
        // pass-through, so the stack push's `'spec' in c` inheritance rule
        // still sees "unset" and keeps the ray's real profile.
        const specField = bandwidth === ray.bw ? {} : { spec: null };
        // A dispersion sample now stands for one wavelength alone, so it owns
        // a wavelength-derived color outright. Without this, a source with a
        // fixed beam color (a supercontinuum, whose band has no single λ to
        // derive from) would paint its whole dispersed fan that one color
        // instead of the rainbow the prism actually produces.
        const colorField = bandwidth === ray.bw ? {} : { color: wavelengthToColor(wl) };
        const transmitted = refract(d, n, n1, n2);
        if (!transmitted) {
          return {
            d: reflect(d, n), wl, bw: bandwidth, ...specField, ...colorField, intensity,
            ior: inside ? materialIor : (ray.ior || 1),
            tag: tag ? `${tag}-tir` : 'tir',
            ...(data.fresnel ? totalReflectionPolarization(ray, n1, n2, dot(d, n)) : {}),
          };
        }
        // A prism face transmits by Fresnel at its real angle and acts as a
        // partial polarizer along p, the canvas plane
        // (docs/physics/prism-fresnel.md); other glass keeps its own setting.
        // Snell's law can still hand back the grazing ray at exactly the
        // critical angle, where Fresnel transmission has fallen to zero; the
        // two meet there, so that ray carries nothing.
        const fresnel = data.fresnel ? (fresnelTransmittances(n1, n2, dot(d, n)) || { Ts: 0, Tp: 0 }) : null;
        const face = fresnel ? throughFace(ray.stokes, fresnel) : null;
        // A face passes p and s by their own shares: after a Faraday element
        // each wavelength by its own (spreadReshape).
        const faceShape = face && fresnel.Tp + fresnel.Ts > 0 ? spreadReshape(ray, [(fresnel.Tp - fresnel.Ts) / (fresnel.Tp + fresnel.Ts), 0, 0], 'a glass face') : null;
        // Light an EOM switches between two states: each state crosses the
        // face with its own transmission. A pulse train carries that as a
        // gate, as an analyzer does; continuous light carries each state's
        // share of the power as a weight the next analyzer applies.
        let modulation = null;
        if (face && ray.polMod) {
          const m = ray.polMod, high = throughFace(m.stokesHigh, fresnel), low = throughFace(m.stokesLow, fresnel);
          const states = { ...m, stokesHigh: high.stokes, stokesLow: low.stokes };
          if (ray.pulse) {
            modulation = { factor: 1, fields: { polMod: states, pulse: withGate(faceShape?.pulse || ray.pulse, {
              opl: m.opl, frequencyMHz: m.frequencyMHz, phaseNs: m.phaseNs, duty: m.duty, shape: 'square', high: high.T, low: low.T,
            }) } };
          } else {
            const wHigh = m.weightHigh ?? 1, wLow = m.weightLow ?? 1;
            const mean = m.duty * wHigh * high.T + (1 - m.duty) * wLow * low.T;
            modulation = { factor: mean, fields: { polMod: mean > 0
              ? { ...states, weightHigh: wHigh * high.T / mean, weightLow: wLow * low.T / mean } : states } };
          }
        }
        const polarization = face ? {
          stokes: face.stokes, faceStokes: true,
          ...(faceShape ? faceShape.caveat : {}),
          // A face that passes p and s differently can move the wavelengths'
          // states apart: past it the spread has no bound (2, the widest two
          // normalized Stokes vectors can lie), so a polarizer declares.
          ...(ray.stateSpread > 0 && Math.abs(fresnel.Tp - fresnel.Ts) > 1e-12 * (fresnel.Tp + fresnel.Ts) ? { stateSpread: 2 } : {}),
          ...(faceShape?.pulse && !(modulation && ray.pulse) ? { pulse: faceShape.pulse } : {}),
          // The legacy label follows the state: circular light leaves
          // elliptical, unpolarized light partly p-polarized.
          pol: legacyPolarization(face.stokes),
          ...(modulation ? modulation.fields : {}),
        } : {};
        return {
          d: transmitted, wl, bw: bandwidth, ...specField, ...colorField, tag,
          medium: inside ? null : materialId,
          mediumMaterial: inside ? null : (materialDispersive ? data.material : null),
          ior: n2,
          intensity: intensity * (modulation ? modulation.factor : face ? face.T : Math.min(1, Math.max(0, data.transmission ?? 1))),
          ...polarization,
        };
      };
      if (dispersive) {
        const samples = wlSamples(ray);
        const pathFamily = samples.length > 1 ? `pf${++pathFamilySeq}` : null;
        // Each sample is one slice of a beam that is still physically single
        // until the colours actually separate. Carrying the sibling count lets
        // the renderer draw the overlapping region at a share of full opacity
        // instead of stacking eight saturated colours on the same pixels.
        return samples.map((s, i) => ({
          ...transmitAt(s.wl, ray.intensity * s.weight, `w${i}`, 0),
          ...(pathFamily ? { pathFamily } : {}),
          spectralCount: samples.length,
          // A lamp's lines are not slices of a continuum: each leaves as the
          // line it is. wlSamples() still hands a line midpoint bounds, and
          // carrying those let a filter behind the glass cut "slices" that
          // reach into the dark gaps between lines.
          ...(ray.spec?.kind === 'lines' ? { spectralContinuum: false } : {
            spectralContinuum: true,
            spectralLo: s.spectralLo,
            spectralHi: s.spectralHi,
            spectralWidthNm: s.spectralHi - s.spectralLo,
            sliceSpec: sliceSpecOf(ray),
          }),
        }));
      }
      return [transmitAt(ray.wl)];
    }
    case 'dichroic': {
      // A band reflector may return only part of its band, as an output
      // coupler's coating does: the rest of the band is transmitted. Both
      // parts are retained below the normal drawing cutoff, within the trace
      // budgets, as a partial mirror's are.
      const inBandR = data.dtype === 'notch' ? Math.min(1, Math.max(0, (data.bandRefl ?? 100) / 100)) : 1;
      const partial = inBandR < 1;
      // A notch that reflects nothing leaves the light as it was.
      if (inBandR === 0) return [{ d }];
      notePulseSelection(wl => (dichroicTransmits(wl, data) ? 1 : 1 - inBandR), passbandOf(data));
      {
        // The transmitted port keeps the incoming direction; anything else
        // was reflected.
        const through = wl => (dichroicTransmits(wl, data) ? 1 : 1 - inBandR);
        interactionPorts = {
          edges: passbandOf(data),
          keyFor: child => (child.d === d ? 'T' : 'R'),
          shapeFor: child => (child.d === d ? through : wl => 1 - through(wl)),
        };
      }
      const cell = sampleCell(ray);
      if (cell) {
        const { inside, outside } = splitCell(cell, passbandOf(data));
        const rd = reflect(d, n);
        // A cell wholly on one side of every edge behaves as its node does.
        if (!inside || !outside.length) {
          const transmits = dichroicTransmits(ray.wl, data);
          if (transmits || !partial) return [{ d: transmits ? d : rd }];
        }
        const notch = data.dtype === 'notch';
        const out = [];
        if (inside) {
          if (!notch) out.push(cellChild(ray, d, cell, inside[0], inside[1], 'T'));
          else {
            if (inBandR > 0) out.push({ ...cellChild(ray, rd, cell, inside[0], inside[1], 'R', inBandR), retainWeak: partial });
            if (partial) out.push({ ...cellChild(ray, d, cell, inside[0], inside[1], 'Tb', 1 - inBandR), retainWeak: true });
          }
        }
        outside.forEach(([lo, hi], i) => out.push(
          cellChild(ray, notch ? d : rd, cell, lo, hi, `${notch ? 'T' : 'R'}${i}`)));
        return out;
      }
      if (!ray.bw) {
        if (dichroicTransmits(ray.wl, data)) return [{ d }];
        if (!partial) return [{ d: reflect(d, n) }];
        const split = [];
        if (inBandR > 0) split.push({ d: reflect(d, n), intensity: ray.intensity * inBandR, tag: 'R', retainWeak: true });
        split.push({ d, intensity: ray.intensity * (1 - inBandR), tag: 'T', retainWeak: true });
        return split;
      }
      // A lamp's lines each go to the port their own wavelength picks. In a
      // partially reflecting band the in-band lines split between R and Tb,
      // as a monochromatic beam does, and the two ports' shares sum to 1.
      if (ray.spec?.kind === 'lines') {
        const rd = reflect(d, n);
        const notch = data.dtype === 'notch';
        const pb = passbandOf(data);
        const inBand = wl => wl >= pb[0] && wl <= pb[1];
        const weak = partial ? { retainWeak: true } : {};
        const ports = notch
          ? [[rd, 'R', wl => (inBand(wl) ? inBandR : 0)], [d, 'Tb', wl => (inBand(wl) ? 1 - inBandR : 0)], [d, 'T', wl => (inBand(wl) ? 0 : 1)]]
          : [[d, 'T', wl => (dichroicTransmits(wl, data) ? 1 : 0)], [rd, 'R', wl => (dichroicTransmits(wl, data) ? 0 : 1)]];
        return ports.map(([dir, tag, T]) => {
          const kept = lineTransmission(ray.spec, T);
          return kept && { d: dir, wl: kept.wl, bw: kept.bw, spec: kept.spec, intensity: ray.intensity * kept.fraction, tag, ...weak };
        }).filter(Boolean);
      }
      // A band (reflector or bandpass) with an edge inside a sampled or
      // Gaussian profile cuts it into pieces as the Filter's notch does: the
      // band and each side travel as their own ray with an exact edge, since
      // one sampled profile spanning the gap would interpolate light back into
      // it. Each piece is integrated on its own grid, and the sides take
      // exactly the power the band does not, so the ports conserve it. A
      // profile clear of both edges takes the integration below unchanged.
      const notch = data.dtype === 'notch';
      if ((notch || data.dtype === 'bandpass') && ray.spec && ray.spec.kind !== 'flat' && ray.spec.kind !== 'lines') {
        const [lo, hi] = spectrumSupport(ray.spec);
        const pb = passbandOf(data);
        // An edge on the support's end counts: the band is closed, so it
        // already claims that endpoint.
        if (pb.some(edge => edge >= lo && edge <= hi)) {
          const rd = reflect(d, n);
          const weak = partial ? { retainWeak: true } : {};
          const bandPorts = (notch ? [[rd, 'R', inBandR], [d, 'Tb', 1 - inBandR]] : [[d, 'T', 1]]).filter(([, , share]) => share > 0);
          const sideDir = notch ? d : rd, sideTag = notch ? 'T' : 'R';
          const edge = 1e-6 * (hi - lo);
          const band = spectrumSlice(ray.spec, Math.max(lo, pb[0]), Math.min(hi, pb[1]));
          const sides = [[lo, pb[0] - edge], [pb[1] + edge, hi]].map(([a, b]) => (b > a ? spectrumSlice(ray.spec, a, b) : null));
          const sideTotal = sides.reduce((sum, p) => sum + (p?.fraction ?? 0), 0);
          // A piece too faint (or too thin) to keep hands its share to the
          // other port.
          const bandFraction = sideTotal > 0 ? (band?.fraction ?? 0) : 1;
          const sideScale = sideTotal > 0 ? Math.max(0, 1 - bandFraction) / sideTotal : 0;
          const piece = (dir, p, share, tag) => ({ d: dir, wl: p.wl, bw: p.bw, spec: p.spec, intensity: ray.intensity * share, tag, ...weak });
          const out = band ? bandPorts.map(([dir, tag, share]) => piece(dir, band, bandFraction * share, tag)) : [];
          sides.forEach((p, i) => { if (p) out.push(piece(sideDir, p, p.fraction * sideScale, `${sideTag}${i}`)); });
          return out;
        }
      }
      // A Gaussian (or already-filtered) input has no closed-form box
      // overlap with the passband — integrate the real profile numerically.
      if (ray.spec && ray.spec.kind !== 'flat') {
        const T = wl => (dichroicTransmits(wl, data) ? 1 : 1 - inBandR);
        const out = [];
        const weak = partial ? { retainWeak: true } : {};
        const trans = applyTransmission(ray.spec, ray.wl, T, passbandOf(data));
        if (trans) out.push({ d, wl: trans.wl, bw: trans.bw, spec: trans.spec, intensity: ray.intensity * trans.fraction, tag: 'T', ...weak });
        const refl = applyTransmission(ray.spec, ray.wl, wl => 1 - T(wl), passbandOf(data));
        if (refl) out.push({ d: reflect(d, n), wl: refl.wl, bw: refl.bw, spec: refl.spec, intensity: ray.intensity * refl.fraction, tag: 'R', ...weak });
        return out;
      }
      // flat (supercontinuum) or unspecified box: exact analytic overlap
      const rb = [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2];
      const pb = passbandOf(data);
      const out = [];
      const rd = reflect(d, n);
      // A band reflector is a bandpass with the two ports exchanged.
      const [inside, outside] = data.dtype === 'notch' ? [rd, d] : [d, rd];
      const [insideTag, outsideTag] = data.dtype === 'notch' ? ['R', 'T'] : ['T', 'R'];
      const ix = bandIntersect(rb, pb);
      if (ix && ix[1] - ix[0] > 0.5) {
        if (!partial) out.push(bandChild(ray, inside, ix[0], ix[1], insideTag));
        else {
          const scaled = (dir, tag, share) => {
            const c = bandChild(ray, dir, ix[0], ix[1], tag);
            return { ...c, intensity: c.intensity * share, retainWeak: true };
          };
          if (inBandR > 0) out.push(scaled(rd, 'R', inBandR));
          out.push(scaled(d, 'Tb', 1 - inBandR));
        }
      }
      if (rb[0] < pb[0] - 0.5) out.push(bandChild(ray, outside, rb[0], Math.min(rb[1], pb[0]), `${outsideTag}0`));
      if (rb[1] > pb[1] + 0.5) out.push(bandChild(ray, outside, Math.max(rb[0], pb[1]), rb[1], `${outsideTag}1`));
      return out;
    }
    case 'filter': {
      const f = data;
      if (f.ftype === 'nd') return [{ d, intensity: ray.intensity * f.trans }];
      // A notch blocks the band a bandpass of the same center and width would
      // pass, and transmits everything on either side of it.
      const notch = f.ftype === 'notch';
      const pb = passbandOf(f);
      const T = wl => ((wl >= pb[0] && wl <= pb[1]) !== notch ? 1 : 0);
      notePulseSelection(T, pb);
      interactionPorts = { edges: pb, keyFor: () => 'T', shapeFor: () => T };
      if (!ray.bw) {
        const cell = sampleCell(ray);
        if (cell) {
          const { inside, outside } = splitCell(cell, pb);
          if (notch) {
            if (!outside.length) return [];
            return inside ? outside.map(([lo, hi], i) => cellChild(ray, d, cell, lo, hi, `T${i}`)) : [{ d }];
          }
          if (!inside) return [];
          return outside.length ? [cellChild(ray, d, cell, inside[0], inside[1], 'T')] : [{ d }];
        }
        return T(ray.wl) ? [{ d }] : [];
      }
      // A lamp's lines pass or stop one by one, each at its own wavelength.
      if (ray.spec?.kind === 'lines') {
        const kept = lineTransmission(ray.spec, T);
        return kept ? [{ d, wl: kept.wl, bw: kept.bw, spec: kept.spec, intensity: ray.intensity * kept.fraction }] : [];
      }
      if (ray.spec && ray.spec.kind !== 'flat') {
        // A notch leaves two separate pieces of the profile, one on each side
        // of the band, and each travels as its own ray with an exact edge.
        // One sampled profile spanning the gap would interpolate light back
        // into it. Each piece stops just short of the band, whose edges the
        // notch blocks, so a bandpass of the same band behind it finds nothing.
        if (notch) {
          const [lo, hi] = spectrumSupport(ray.spec);
          if (!bandIntersect([lo, hi], pb)) return [{ d }];
          const edge = 1e-6 * (hi - lo);
          return [[lo, pb[0] - edge], [pb[1] + edge, hi]]
            .map(([a, b]) => (b > a ? spectrumSlice(ray.spec, a, b) : null))
            .map((piece, i) => piece && { d, wl: piece.wl, bw: piece.bw, spec: piece.spec, intensity: ray.intensity * piece.fraction, tag: `T${i}` })
            .filter(Boolean);
        }
        const trans = applyTransmission(ray.spec, ray.wl, T, pb);
        return trans ? [{ d, wl: trans.wl, bw: trans.bw, spec: trans.spec, intensity: ray.intensity * trans.fraction }] : [];
      }
      // flat (supercontinuum) or unspecified box: transmitted spectrum is
      // the exact overlap of the beam band and the passband -- or, for a
      // notch, the parts of the beam band on either side of the blocked band
      const rb = [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2];
      if (notch) {
        if (!bandIntersect(rb, pb)) return [{ d }];
        // However thin the part left beside the band, it is kept, as the
        // fanned-sample path above keeps it; only an empty interval is dropped.
        return splitCell(rb, pb).outside.map(([lo, hi], i) => bandChild(ray, d, lo, hi, `T${i}`));
      }
      const ix = bandIntersect(rb, pb);
      if (!ix || ix[1] - ix[0] < 0.5) return [];
      const c = bandChild(ray, d, ix[0], ix[1], null);
      delete c.tag;
      return [c];
    }
    case 'etalon': {
      // Off-resonance light reflects (it's two coatings, not an absorber),
      // exactly like 'dichroic' — only right at a resonance does the balance
      // flip toward transmission. The Airy transmission has no box-overlap
      // shortcut regardless of input shape, so both the flat and Gaussian
      // broadband cases go through the same numeric integration.
      const cosTheta = Math.min(1, Math.max(1e-6, Math.abs(dot(d, n))));
      const T = wl => etalonAiryTransmission(wl, cosTheta, data);
      notePulseSelection(T);
      const rd = reflect(d, n);
      if (!ray.bw) {
        // A fanned-out sample takes the Airy curve's fringe-resolved mean over
        // the slice it stands for. The children stay monochromatic and keep
        // the slice's bounds: this is the slice's power, not its comb -- a
        // second etalon or narrow filter downstream sees the slice as flat.
        const cell = sampleCell(ray);
        const t = cell
          ? etalonMeanTransmission(cell[0], cell[1], cosTheta, data, ray.sliceSpec ? nm => spectrumWeight(ray.sliceSpec, nm) : null)
          : T(ray.wl);
        const out = [];
        if (t > ETALON_FLOOR) out.push({ d, intensity: ray.intensity * t, tag: 'T' });
        if (1 - t > ETALON_FLOOR) out.push({ d: rd, intensity: ray.intensity * (1 - t), tag: 'R' });
        return out;
      }
      // A lamp's lines each take the Airy transmission at their own
      // wavelength, and the reflected port takes the rest of each line.
      if (ray.spec?.kind === 'lines') {
        return [[d, 'T', T], [rd, 'R', wl => 1 - T(wl)]].map(([dir, tag, share]) => {
          const kept = lineTransmission(ray.spec, share);
          return kept && kept.fraction > ETALON_FLOOR
            && { d: dir, wl: kept.wl, bw: kept.bw, spec: kept.spec, intensity: ray.intensity * kept.fraction, tag };
        }).filter(Boolean);
      }
      const out = [];
      // The sampled comb gives each port's spectrum its shape; how much light
      // each port takes is the fringe-resolved mean, which the fixed grid of
      // that comb cannot give at high finesse.
      const [lo, hi] = ray.spec ? spectrumSupport(ray.spec) : [ray.wl - ray.bw / 2, ray.wl + ray.bw / 2];
      const t = etalonMeanTransmission(lo, hi, cosTheta, data, ray.spec ? nm => spectrumWeight(ray.spec, nm) : null);
      const trans = applyTransmission(ray.spec, ray.wl, T);
      if (trans && t > ETALON_FLOOR) out.push({ d, wl: trans.wl, bw: trans.bw, spec: trans.spec, intensity: ray.intensity * t, tag: 'T' });
      const refl = applyTransmission(ray.spec, ray.wl, wl => 1 - T(wl));
      if (refl && 1 - t > ETALON_FLOOR) out.push({ d: rd, wl: refl.wl, bw: refl.bw, spec: refl.spec, intensity: ray.intensity * (1 - t), tag: 'R' });
      return out;
    }
    case 'split': {
      const r = Math.min(1, Math.max(0, data.ratio));
      const out = [];
      const transmitted = ray.intensity * r;
      const reflected = ray.intensity * (1 - r);
      if (r > 0) out.push({
        d, intensity: transmitted, tag: 'T',
        retainWeak: !ray.phaseValid && transmitted < MIN_INT,
      });
      if (1 - r > 0) out.push({
        d: reflect(d, n), intensity: reflected, tag: 'R', phaseShift: Math.PI / 2,
        retainWeak: !ray.phaseValid && reflected < MIN_INT,
      });
      return out;
    }
    case 'grating': {
      const si = dot(d, t);                       // sin(incidence), signed
      const sIn = dot(d, n) >= 0 ? 1 : -1;
      const out = [];
      const wls = wlSamples(ray);
      const counts = propagatingOrderCounts(data.orders, wls, si, data.d);
      const refined = refinedOrderSamples(ray, data.orders, wls, counts, si, data.d);
      // The phase a diffracted order picks up here, in cycles: m x / d at the
      // hit's position x along the grating. It is what turns the tangential
      // wavevector by 2πm/d (the grating equation used below).
      const across = dot(sub(hit.p, s.a), t) / (data.d * 1e-6);
      const splits = ray.bw > 0 && wls.length > 1;
      for (const m of data.orders) {
        // The undiffracted order keeps the incident spectrum intact. It
        // redirects the whole band specularly (or passes it straight through),
        // rather than turning the first spectral sample into a laser line.
        if (m === 0) {
          const port = zeroOrderPort(ray, data.orders, wls, counts, si, data.d, refined);
          out.push({
            d: data.transmissive ? d : reflect(d, n),
            intensity: ray.intensity * port.fraction,
            // Only carried when the band really is reshaped; otherwise the
            // ray inherits the incident spectrum untouched.
            ...(port.spec !== undefined ? { spec: port.spec, wl: port.wl, bw: port.bw } : {}),
            tag: 'm0',
          });
          continue;
        }
        const samples = refined ? refined.byOrder.get(m)
          : wls.map((w, index) => ({ index, wl: w.wl, lo: w.spectralLo, hi: w.spectralHi, share: null }));
        for (const sample of samples) {
          const i = sample.index;
          const sd = si + m * sample.wl / data.d;
          if (Math.abs(sd) > 1) continue;
          const c = Math.sqrt(1 - sd * sd);
          const sOut = data.transmissive ? sIn : -sIn;
          out.push({
            // Only where dispersion actually happened: marking an
            // undispersed beam would repaint a monochromatic ray the user had
            // deliberately coloured, which is the guard the prism already
            // applies by comparing bandwidths.
            dispersed: m !== 0 && ray.bw > 0,
            d: norm(add(mul(n, sOut * c), mul(t, sd))),
            wl: sample.wl, bw: 0, spec: null,
            // The slice of the band this order sample stands for, kept apart
            // from spectralLo/Hi so spectrometers go on reading a grating's
            // output as they always have. Only the duration model's fan
            // coverage check reads it.
            // A lamp's line has no slice: it is already all it carries.
            ...(ray.bw > 0 && Number.isFinite(sample.lo) && ray.spec?.kind !== 'lines'
              ? { fanLo: sample.lo, fanHi: sample.hi, sliceSpec: sliceSpecOf(ray) } : {}),
            // A cell an order passes off inside carries the share of the part
            // it propagates in; any other is the node's weight among the
            // orders alive there.
            intensity: (sample.share != null ? ray.intensity * sample.share
              : ray.intensity * wls[i].weight / counts[i]) * (data.efficiency ?? 1),
            tag: 'm' + m + (wls.length > 1 ? 'w' + i : ''),
            gratingCycles: m * across, gratingOrder: m,
            ...(splits ? { pathFamily: `pf${pathFamilySeq + 1}m${m}` } : {}),
          });
        }
      }
      if (splits) pathFamilySeq++;
      return out;
    }
    case 'diffuser': {
      const div = (data.div || 8) * D2R;
      const sid = s.el?.scatterSeed ?? hit.surface.id;
      if (ray.sample == null) {
        // a single line ray scatters into a small speckled fan
        return [0, 1, 2, 3, 4].map(k => ({
          d: rotv(d, jitter(k * 3 + 1, sid) * div),
          intensity: ray.intensity / 5, speckle: true, tag: 'd' + k,
        }));
      }
      return [{ d: rotv(d, jitter(ray.sample, sid) * div), speckle: true }];
    }
    case 'aotf': {
      // Selected lines leave along the incoming axis; whatever is left of the
      // beam is deflected away as the depleted port. A channel narrower than
      // the beam's band takes only its overlap, so picking 2 nm out of a
      // supercontinuum really does keep only 2 nm worth of power.
      // `channels` is already only the lines open at this instant: every one
      // under multiplexed drive, exactly one under sequential drive.
      const channels = normalizeAotfChannels(data.channels);
      const passband = normalizeAotfPassband(data.passband);
      const a = (data.deflect || 0) * D2R;
      const deflected = { x: d.x * Math.cos(a) - d.y * Math.sin(a), y: d.x * Math.sin(a) + d.y * Math.cos(a) };
      const out = [];
      let takenFraction = 0;
      // What each open channel takes of a lamp line, so the depleted beam can
      // keep only what is left of each line rather than the lamp's whole
      // spectrum.
      const lineTaken = [];
      // Channels whose passbands overlap cannot each take their full share of
      // the same light: where together they ask for more than is there, they
      // divide what there is in proportion. Where they do not overlap this is
      // each channel's own passband, untouched.
      const open = channels.map((c, i) => ({ c, i, pass: c.eff, transmission: aotfChannelTransmission(c, passband) }))
        .filter(o => o.pass > 0);
      const askedAt = wl => open.reduce((sum, o) => sum + o.pass * o.transmission(wl), 0);
      const shared = o => wl => {
        const t = o.transmission(wl);
        return t > 0 ? t / Math.max(1, askedAt(wl)) : 0;
      };
      // What is left at one wavelength once every channel has taken its share.
      const leftAt = wl => Math.max(0, 1 - Math.min(1, askedAt(wl)));
      const reach = aotfWingHalfWidth(passband);
      // Points across a channel's window on a fine spectrum it passes (one
      // with samples of its own to keep): one every 1/32 of the passband, so
      // the sinc² is read finely between them (a 0.1 nm channel read 8.85 %
      // low at a fine profile's 0.04 nm samples). Other spectra keep the
      // grid they had.
      const channelGrid = spec => (isFineSpectrum(spec) ? { minGrid: Math.min(4097, Math.ceil(2 * reach / (passband / 32)) + 1) } : {});
      interactionPorts = {
        edges: open.flatMap(o => [o.c.wl - reach, o.c.wl + reach]),
        keyFor: child => (String(child.tag || '').startsWith('depleted') ? 'depleted' : String(child.tag || '')),
        shapeFor: child => {
          const tag = String(child.tag || '');
          if (tag.startsWith('depleted')) return leftAt;
          const channel = open.find(o => `c${o.i}` === tag);
          return channel ? wl => channel.pass * shared(channel)(wl) : null;
        },
        // What is left is told by the channels that took from this pulse.
        bandFor: (child, { lo, hi }) => {
          const own = open.find(o => `c${o.i}` === String(child.tag || ''));
          const taken = own ? [own] : open.filter(o => o.c.wl + reach > lo && o.c.wl - reach < hi);
          return taken.length ? {
            name: `${own ? '' : 'without '}${[...new Set(taken.map(o => `${o.c.wl}±${passband}`))].sort().join(',')}`,
            window: { wls: taken.map(o => o.c.wl), half: passband / 2, out: !own },
            lo: own ? own.c.wl - reach : -Infinity, hi: own ? own.c.wl + reach : Infinity,
          } : null;
        },
      };

      open.forEach(({ c, i, pass, transmission: own }) => {
        const withGate = child => {
          // The selected line is the useful output and is often a thin slice
          // of a broad source, so it must survive the weak-ray cull that would
          // otherwise delete exactly the beam the user asked for.
          child.keepWeak = true;
          return child;
        };
        const transmission = shared({ transmission: own });
        notePulseSelection(own);

        // A sample fanned out upstream stands for a slice of spectrum, and a
        // channel is usually narrower than the slice: read at the sample's
        // one wavelength it took the whole slice or none of it. The passband
        // is integrated over the slice instead, and what it selects leaves as
        // a narrower slice -- the part of the old one inside the channel's
        // window -- carrying the reshaped profile.
        const cell = sampleCell(ray);
        if (cell) {
          const window = bandIntersect(cell, [c.wl - reach, c.wl + reach]);
          if (!window || !(window[1] > window[0])) return;
          // Only the part of the slice inside the channel's window is
          // integrated, on a grid of its own: a channel far narrower than the
          // slice would otherwise fall between the points of a grid spanning
          // the whole of it.
          const inWindow = slicePart(ray.sliceSpec, cell, window[0], window[1]);
          const slice = sliceProfile(ray, window);
          const shaped = applyTransmission(slice, ray.wl, transmission, null, channelGrid(slice));
          if (!shaped || !(inWindow > 0)) return;
          const trans = { ...shaped, fraction: shaped.fraction * inWindow };
          takenFraction += trans.fraction * pass;
          out.push(withGate({
            d,
            wl: Math.min(window[1], Math.max(window[0], trans.wl)),
            spectralContinuum: true, spectralLo: window[0], spectralHi: window[1], spectralWidthNm: window[1] - window[0],
            ...(Number.isFinite(ray.fanLo) ? { fanLo: window[0], fanHi: window[1] } : {}),
            sliceSpec: trans.spec || null,
            intensity: ray.intensity * trans.fraction * pass, tag: `c${i}`,
          }));
          return;
        }
        if (!ray.bw) {
          // A single wavelength is simply attenuated by how far it sits from
          // line centre, instead of passing whole or not at all.
          const t = transmission(ray.wl);
          if (!(t > 0)) return;
          takenFraction += pass * t;
          out.push(withGate({ d, intensity: ray.intensity * pass * t, tag: `c${i}` }));
          return;
        }
        // A lamp's lines are each attenuated as a single wavelength is, by
        // how far the line sits from the channel's centre.
        if (ray.spec?.kind === 'lines') {
          const kept = lineTransmission(ray.spec, transmission);
          if (!kept) return;
          takenFraction += kept.fraction * pass;
          lineTaken.push(wl => pass * transmission(wl));
          out.push(withGate({
            d, wl: kept.wl, bw: kept.bw, spec: kept.spec,
            intensity: ray.intensity * kept.fraction * pass, tag: `c${i}`,
          }));
          return;
        }
        // Everything else with a spectrum goes the same way, flat sources
        // included: a Lorentzian passband reshapes a profile rather than
        // cutting a slice out of it, so a flat band leaves peaked, not flat.
        const incident = ray.spec
          || flatSpectrum(ray.wl - ray.bw / 2, ray.wl + ray.bw / 2);
        const trans = applyTransmission(incident, ray.wl, transmission, null, channelGrid(incident));
        if (!trans) return;
        takenFraction += trans.fraction * pass;
        out.push(withGate({
          d, wl: trans.wl, bw: trans.bw, spec: trans.spec,
          intensity: ray.intensity * trans.fraction * pass, tag: `c${i}`,
        }));
      });

      if (data.showDepleted) {
        const left = Math.max(0, 1 - Math.min(1, takenFraction));
        if (lineTaken.length) {
          const rest = lineTransmission(ray.spec, wl => 1 - lineTaken.reduce((sum, taken) => sum + taken(wl), 0));
          if (rest) out.push({ d: deflected, intensity: ray.intensity * rest.fraction, tag: 'depleted', wl: rest.wl, bw: rest.bw, spec: rest.spec });
        } else if (left > 0) {
          const pieces = takenFraction > 0 && ray.spec?.kind !== 'lines'
            ? aotfDepletedPieces(ray, deflected, open.map(o => [o.c.wl - reach, o.c.wl + reach]), leftAt) : null;
          const total = pieces ? pieces.reduce((sum, piece) => sum + piece.intensity, 0) : 0;
          if (total > 0) {
            // The pieces carry exactly what the channels left.
            const scale = ray.intensity * left / total;
            pieces.forEach(piece => out.push({ ...piece, intensity: piece.intensity * scale }));
          } else {
            out.push({
              d: deflected, intensity: ray.intensity * left, tag: 'depleted',
              wl: ray.wl, bw: ray.bw, spec: ray.spec,
            });
          }
        }
      }
      return out;
    }
    case 'aom':
    case 'aod': {
      const out = [];
      const isAod = hit.surface.kind === 'aod';
      const duty = data.gate ? Math.min(0.99, Math.max(0.01, data.gate.duty ?? 0.5)) : 1;
      const shape = data.gate?.shape === 'sine' || data.gate?.shape === 'sawtooth'
        ? data.gate.shape : 'square';
      const depth = Math.min(1, Math.max(0, data.gate?.depth ?? 1));
      // How much of the ramp's period is spent rising: 1 a rising sawtooth,
      // 0 a falling one, 0.5 a triangle. It shapes the gate without changing
      // its mean, so it only ever shows in the time domain -- which is why it
      // has to be carried onto the gate itself rather than folded into
      // averageTransmission below.
      const symmetry = Math.min(1, Math.max(0, Number(data.gate?.symmetry ?? 1)));
      // A square gate passes `duty` of the time; both continuous shapes sweep
      // symmetrically between 1-depth and 1, so each averages 1 - depth/2 --
      // a sine over its cosine and a sawtooth over its ramp.
      const averageTransmission = data.gate
        ? (shape === 'square' ? duty : 1 - depth / 2) : 1;
      // A square RF gate switches the diffracted order fully on and off, so it
      // can be drawn in chunks the way a chopper's CW output already is. This
      // is a drawing hint alone -- the intensities below are unchanged, and so
      // is every detector reading. A sinusoidal drive has no on/off edges to
      // chunk, so it is never marked.
      const chopped = data.gate && shape === 'square' && data.gate.drawChopped !== false
        ? { period: CHOP_SCHEMATIC_PERIOD_MM, duty, startMm: 0 } : null;
      // The zeroth order is the complement: light returns to it exactly while
      // the RF is off, so its chunks start where the diffracted order's stop
      // and one beam is lit wherever the other is dark.
      const choppedZero = chopped
        ? { period: CHOP_SCHEMATIC_PERIOD_MM, duty: 1 - duty, startMm: CHOP_SCHEMATIC_PERIOD_MM * duty }
        : null;
      const efficiency = Math.min(1, Math.max(0, Number(data.eff) || 0));
      let pulse = ray.pulse;
      if (data.gate && ray.pulse) {
        pulse = withGate(ray.pulse, {
          opl: ray.opl, frequencyMHz: data.gate.frequencyMHz || 1, duty,
          phaseNs: data.gate.phaseNs || 0, shape, depth, symmetry,
        });
      }
      if (efficiency > 0) {
        const samples = isAod ? wlSamples(ray) : [{ wl: ray.wl, weight: 1 }];
        // An AOD only separates colours when its deflection depends on
        // wavelength. Driven at zero it sends the whole band one way, so the
        // beam leaves as the beam it arrived as and keeps the colour the user
        // chose for it -- having a bandwidth is not the same as having been
        // taken apart.
        const deflections = isAod
          ? samples.map(sample => aodDeflectionDeg(data, sample.wl, data.position))
          : [];
        const separates = deflections.length > 1
          && Math.max(...deflections) - Math.min(...deflections) > 1e-9;
        samples.forEach((sample, index) => {
          const deflection = isAod
            ? aodDeflectionDeg(data, sample.wl, data.position)
            : Number(data.deflect) || 0;
          const a = deflection * D2R, c = Math.cos(a), sn = Math.sin(a);
          out.push({
            d: { x: d.x * c - d.y * sn, y: d.x * sn + d.y * c },
            // Carried through untouched. Acousto-optic diffraction really does
            // shift the optical carrier by the drive frequency, but at
            // 7.6e-5 nm for 80 MHz at 532 nm it is a thousand times finer than
            // any wavelength difference this workbench resolves, so applying
            // it only ever moved a number nothing could report. The AOD
            // already declined it for the same reason.
            wl: sample.wl,
            // An AOD sends every wavelength to its own angle, so each child
            // really is one narrow slice travelling on its own. They are
            // quadrature nodes across a continuous spectrum all the same, and
            // have to say so: without the continuum flags a broadband source
            // comes out the far side as a handful of invented laser lines,
            // which is exactly what wlSamples warns against and what any
            // spectrometer downstream would then report.
            ...(isAod ? {
              // Same rule, and it asks whether the colours actually went
              // different ways. The acousto-optic shift moves the wavelength a
              // fraction of a nanometre even for a single line, which is not
              // reason enough to repaint a beam the user chose the colour of.
              dispersed: separates,
              bw: 0,
              spec: null,
              spectralCount: samples.length,
              // Only a band this AOD fans out itself gets new slices. A
              // sample fanned out upstream arrives as one already, and keeps
              // its slice and the profile it was cut from: declaring it a
              // plain line here let a filter behind the AOD pass or block
              // the whole slice on the strength of its one wavelength.
              //
              // A lamp's lines are not slices of anything. Its bandwidth is
              // only the span of its lines, and wlSamples() still hands each
              // line midpoint bounds; carrying those would paint light across
              // the dark gaps between lines, as the shaper's grating layer
              // already declines to.
              ...(ray.bw > 0 && ray.spec?.kind === 'lines' ? {
                spectralContinuum: false,
                sliceSpec: null,
              } : ray.bw > 0 ? {
                spectralContinuum: true,
                sliceSpec: sliceSpecOf(ray),
                spectralLo: sample.spectralLo,
                spectralHi: sample.spectralHi,
                spectralWidthNm: Number.isFinite(sample.spectralHi) && Number.isFinite(sample.spectralLo)
                  ? sample.spectralHi - sample.spectralLo
                  : null,
              } : {}),
            } : {}),
            intensity: ray.intensity * efficiency * sample.weight * (ray.pulse ? 1 : averageTransmission),
            ...(chopped ? { chopped } : {}),
            tag: isAod && samples.length > 1 ? `d1w${index}` : 'd1', pulse,
          });
        });
      }
      if (data.zero) {
        if (data.gate && ray.pulse) {
          // Residual zero order exists while RF is on; the diffracted fraction
          // returns to zero order while RF is off. Together the instantaneous
          // first + zero order remains energy-bounded. It is one beam, with one
          // transmission in time: what is left of 1 after the diffracted order.
          out.push({
            d, intensity: ray.intensity, tag: 'd0',
            ...(choppedZero ? { chopped: choppedZero } : {}),
            ...(efficiency > 0 ? { pulse: withGate(ray.pulse, {
              opl: ray.opl, frequencyMHz: data.gate.frequencyMHz || 1, duty,
              phaseNs: data.gate.phaseNs || 0, shape, depth, symmetry,
              high: efficiency, low: shape === 'square' ? 0 : efficiency * (1 - depth), invert: true,
            }) } : {}),
          });
        } else {
          // One ray, exactly as before -- the anti-phase chunks are a drawing
          // hint on it and nothing more. Splitting it into a residual plus
          // the light handed back during the off phase would have drawn the
          // zeroth order more honestly, but at high efficiency the residual
          // falls under the tracer's weak-branch floor and is culled at the
          // next ordinary optic, so a display flag would have moved a
          // detector reading (efficiency 0.99 through a lens: 0.505 -> 0.495).
          // A drawing choice must never do that. The cost is that the drawn
          // beam extinguishes fully while the RF is on even though a real
          // zeroth order keeps 1-efficiency; the wiki says so.
          // Emitted whatever it carries, including a sliver: the tracer
          // deliberately walks weak positive rays to detectors and other
          // low-power measurement surfaces, so dropping one here would change
          // a reading rather than only what is drawn. Whether it is DRAWN is
          // decided later, where drawing is decided.
          out.push({
            d, intensity: ray.intensity * (1 - efficiency * averageTransmission),
            ...(choppedZero ? { chopped: choppedZero } : {}), tag: 'd0',
          });
        }
      }
      return out;
    }
    case 'chop': {
      const duty = Math.min(0.99, Math.max(0.01, data.duty ?? 0.5));
      if (!ray.pulse) {
        // CW light downstream of a chopper keeps its duty-averaged power (the
        // quantitative reading a detector sees) but is drawn as a chunked
        // on/off pattern rather than a smoothly dimmed line — a chopper
        // physically gates light in time, and this is its spatial footprint.
        // The pattern is a fixed property of the ray, so it's identical
        // between the live canvas and static SVG/PNG exports.
        return [{ d, intensity: ray.intensity * duty, chopped: { period: CHOP_SCHEMATIC_PERIOD_MM, duty } }];
      }
      const pulse = withGate(ray.pulse, {
        opl: ray.opl, frequencyMHz: data.frequencyMHz || 1, duty, phaseNs: data.phaseNs || 0,
      });
      return [{ d, pulse, tag: 'gate' }];
    }
    case 'polarizer': {
      const a = crossingAxisDeg(s, d, data.a || 0);
      // Every wavelength leaves along the axis (stateSpread 0), but after a
      // Faraday element each was passed by its own share (spreadReshape).
      const reshaped = spreadReshape(ray, [Math.cos(2 * a * D2R), Math.sin(2 * a * D2R), 0], 'a polarizer');
      const spreadFields = { stateSpread: 0, ...(reshaped ? reshaped.caveat : {}) };
      if (ray.polMod) {
        const m = polModThrough(ray, s => analyzerTransmission(s, a));
        const stokes = linearStokes(a);
        if (!ray.pulse) {
          if (m.mean <= MIN_RETAINED_POWER_INT) return [];
          return [{ d, intensity: ray.intensity * m.mean, pol: legacyAxis(a), stokes, polMod: null, retainWeak: true, tag: 'pol', ...spreadFields }];
        }
        if (Math.max(m.high, m.low) <= MIN_RETAINED_POWER_INT) return [];
        return [{ d, pol: legacyAxis(a), stokes, polMod: null, pulse: withGate(reshaped?.pulse || ray.pulse, m.gate), retainWeak: true, tag: 'pol', ...spreadFields }];
      }
      const f = analyzerTransmission(ray.stokes, a);
      if (f <= MIN_RETAINED_POWER_INT) return [];
      const stokes = linearStokes(a);
      return [{ d, intensity: ray.intensity * f, pol: legacyAxis(a), stokes, retainWeak: true, tag: 'pol', ...spreadFields, ...(reshaped?.pulse ? { pulse: reshaped.pulse } : {}) }];
    }
    case 'wp': {
      if (!ray.stokes) return [{ d }];
      const retardance = data.half ? 180 : 90;
      const axis = crossingAxisDeg(s, d, data.a || 0);
      const stokes = applyRetarder(ray.stokes, axis, retardance);
      return [{
        d, stokes, pol: legacyPolarization(stokes), tag: data.half ? 'hwp' : 'qwp',
        // A waveplate after a switching EOM retards both modulation states,
        // so the alternation survives (rotated) instead of being erased.
        ...(ray.polMod ? { polMod: retardPolMod(ray.polMod, axis, retardance) } : {}),
      }];
    }
    case 'retarder': {
      if (!ray.stokes) return [{ d }];
      const axis = crossingAxisDeg(s, d, data.a || 0);
      if (!data.switching) {
        const stokes = applyRetarder(ray.stokes, axis, data.retardance || 0);
        return [{
          d, stokes, pol: legacyPolarization(stokes), tag: 'ret',
          ...(ray.polMod ? { polMod: retardPolMod(ray.polMod, axis, data.retardance || 0) } : {}),
        }];
      }
      // A square-wave-driven EOM alternates between two polarization states.
      // Both are carried forward in `polMod` so a downstream analyzer (see
      // 'polarizer'/'pbs') can turn them into a real time-varying
      // transmission — with a pulsed source that means individual pulses are
      // routed differently, not blended. `stokes` itself stays the
      // duty-weighted average, which is what an instrument with no temporal
      // resolution (a probe or a detector placed directly after the EOM)
      // genuinely measures: a partially polarized beam.
      const duty = Math.min(1, Math.max(0, data.duty ?? 0.5));
      const lo = applyRetarder(ray.stokes, axis, data.retardanceLow || 0);
      // "Flip" drive is the half-wave switch a Pockels cell is normally used
      // for: whatever linear state comes in, the driven state is rotated 90°
      // from it (and circular handedness reverses). In Stokes terms that is
      // exactly a negation, so it needs no crystal-axis bookkeeping and
      // works for any input polarization.
      const hi = data.flip
        ? { s1: -ray.stokes.s1, s2: -ray.stokes.s2, s3: -ray.stokes.s3 }
        : applyRetarder(ray.stokes, axis, data.retardanceHigh || 0);
      const stokes = {
        s1: duty * hi.s1 + (1 - duty) * lo.s1,
        s2: duty * hi.s2 + (1 - duty) * lo.s2,
        s3: duty * hi.s3 + (1 - duty) * lo.s3,
      };
      const polMod = {
        opl: ray.opl, frequencyMHz: data.frequencyMHz || 1, phaseNs: data.phaseNs || 0,
        duty, stokesHigh: hi, stokesLow: lo,
      };
      return [{ d, stokes, polMod, pol: legacyPolarization(stokes), tag: 'ret' }];
    }
    case 'pbs': {
      // Each port leaves in one state (stateSpread 0), but after a Faraday
      // element passes each wavelength by its own share (spreadReshape).
      const shapeT = spreadReshape(ray, [1, 0, 0], 'a polarizing beamsplitter');
      const shapeR = spreadReshape(ray, [-1, 0, 0], 'a polarizing beamsplitter');
      const portT = { stateSpread: 0, ...(shapeT ? shapeT.caveat : {}) }, portR = { stateSpread: 0, ...(shapeR ? shapeR.caveat : {}) };
      if (ray.polMod) {
        // The port a pulse leaves by is decided by its own polarization at
        // the moment it arrives. Under a switching EOM that alternates
        // pulse-by-pulse, so each output port carries a real gated pulse
        // train (complementary to the other) rather than a steady half.
        const m = polModThrough(ray, s => analyzerTransmission(s, 0));
        const out = [];
        if (!ray.pulse) {
          if (m.mean > MIN_RETAINED_POWER_INT) out.push({ d, intensity: ray.intensity * m.mean, pol: 0, stokes: linearStokes(0), polMod: null, retainWeak: true, tag: 'T', ...portT });
          if (1 - m.mean > MIN_RETAINED_POWER_INT) out.push({ d: reflect(d, n), intensity: ray.intensity * (1 - m.mean), pol: 90, stokes: linearStokes(90), polMod: null, retainWeak: true, tag: 'R', ...portR });
          return out;
        }
        if (Math.max(m.high, m.low) > MIN_RETAINED_POWER_INT) {
          out.push({ d, pol: 0, stokes: linearStokes(0), polMod: null, pulse: withGate(shapeT?.pulse || ray.pulse, m.gate), retainWeak: true, tag: 'T', ...portT });
        }
        if (Math.max(1 - m.high, 1 - m.low) > MIN_RETAINED_POWER_INT) {
          out.push({
            d: reflect(d, n), pol: 90, stokes: linearStokes(90), polMod: null,
            pulse: withGate(shapeR?.pulse || ray.pulse, { ...m.gate, high: 1 - m.high, low: 1 - m.low }), retainWeak: true, tag: 'R', ...portR,
          });
        }
        return out;
      }
      const ft = analyzerTransmission(ray.stokes, 0);
      const out = [];
      if (ft > MIN_RETAINED_POWER_INT) out.push({ d, intensity: ray.intensity * ft, pol: 0, stokes: linearStokes(0), retainWeak: true, tag: 'T', ...portT, ...(shapeT?.pulse ? { pulse: shapeT.pulse } : {}) });
      if (1 - ft > MIN_RETAINED_POWER_INT) out.push({ d: reflect(d, n), intensity: ray.intensity * (1 - ft), pol: 90, stokes: linearStokes(90), retainWeak: true, tag: 'R', ...portR, ...(shapeR?.pulse ? { pulse: shapeR.pulse } : {}) });
      return out;
    }
    case 'specimen': {
      // A multimodal specimen emits every configured channel from the same
      // spot on one crossing. Fluorescence is incoherent — isotropic, weak,
      // and drawn as evanescent rays that die within 25 mm unless a nearby
      // lens/objective/fiber collects them. The parametric signals (SHG,
      // THG, SFG, CARS) are coherent and generated along the excitation
      // direction, with an optional weaker backward (epi) lobe.
      const transmission = data.transmitExc ? Math.min(1, Math.max(0, data.transmission ?? 1)) : 0;
      // Mixing probe pass (see traceScene): record which colours actually
      // arrive here and let the excitation through untouched, so the real
      // pass afterwards knows whether CARS/SFG have a second beam to mix
      // with. Generating no signal here is what keeps the probe cheap and
      // stops signals from seeding further signals.
      if (specimenProbe && !planningEmission) {
        recordProbeBeam(s, ray, hit);
        // Tagged as the real pass tags it, so the branch key a specimen
        // further along records is the one its rays carry for real.
        return transmission > 0.001 ? [{ d, intensity: ray.intensity * transmission, tag: 'x' }] : [];
      }
      const out = [];
      const channels = data.channels || [];
      // Light generated here is a new source, not the excitation that drove
      // it: the spectrometer's relative mode scales each source to its own
      // peak, and a Raman line normalized against the pump that produced it
      // would be invisible — which is the whole reason that mode exists.
      const emittedFrom = s.el?.id || null;
      // Isotropic emission and two-beam mixing are per-spot events, not
      // per-ray ones: a beam split into K sampling rays must not emit K
      // copies of the same signal.
      const emitting = ray.sample == null || ray.sample === 0;
      const spontaneous = incoherentExcitation(ray, data);
      if (planningEmission && !ray.incoherent) recordProbeBeam(s, ray, hit);
      placeRay(ray, s, hit, data);
      // The ray nearest its centre emits a pair's light once for the beam: a slit may
      // have taken any other.
      const central = centralSample(placedRecord(ray, data.incidentBeams));
      const fromCentre = central !== null && Number.isInteger(ray.sample) ? ray.sample === central : emitting;
      // With several beams on the spot, the shortest wavelength carries the
      // most energy per photon and is the one that drives incoherent
      // emission and Raman. Gating on it also stops each beam from emitting
      // its own duplicate copy of the same signal.
      // Beams on different spots each drive their own.
      const nearWls = [...new Set(meetingBeams(ray, data.incidentBeams).map(b => b.wl))];
      const driver = drivingExcitationWl(nearWls);
      const isDriver = driver == null || Math.abs(ray.wl - driver) < 1e-6;
      // A volume specimen emits along the ray's whole path through its
      // thickness rather than from its mid-line (sectioning.js): linear
      // signals evenly and growing with the path, nonlinear ones weighted
      // towards the beam's focus when it lies inside.
      const volume = data.volume ? volumeCrossing(s, ray, hit, d, beamRecordFor(ray, data.incidentBeams)) : null;

      // The excitation is attenuated by the specimen's own transmission and
      // nothing else. Real conversion efficiencies are ~1e-6, so signal
      // generation depletes the pump negligibly; "Signal efficiency" is a
      // visibility gain for the diagram, not an energy budget. Keeping the
      // two independent also means stacking five channels never dims the
      // excitation, and matches what the transmission field claims to do.
      // Phase contrast and SRS ride on this transmitted beam rather than
      // emitting one of their own, so they are applied here.
      if (transmission > 0.001) {
        const exc = { d, intensity: ray.intensity * transmission, tag: 'x' };
        let stokes = ray.stokes, retarded = false, pulse = ray.pulse, gated = false;
        for (const c of channels) {
          if (c.kind === 'phase' && stokes) {
            stokes = applyRetarder(stokes, crossingAxisDeg(s, d, c.axis ?? 45), c.retardance ?? 90);
            retarded = true;
          } else if (c.kind === 'srs' && ray.pulse) {
            const transferred = srsTransferGate(c, ray, data.incidentBeams, s.el?.id || null, volume ? volume.share(2) : 1);
            if (transferred?.steady > 0) exc.intensity *= transferred.steady;
            else if (transferred) { pulse = withGate(pulse, transferred); gated = true; }
          }
        }
        if (retarded) exc.stokes = stokes;
        if (gated) exc.pulse = pulse;
        out.push(exc);
      }

      for (let ci = 0; ci < channels.length; ci++) {
        const c = channels[ci];
        const eff = Math.min(1, Math.max(0, c.eff ?? 0.1));
        // Phase contrast and SRS shape the transmitted beam above; they emit
        // no light of their own and have no efficiency of their own.
        if (MODIFIER_KINDS.has(c.kind)) continue;
        if (eff <= 0) continue;

        if (c.kind === 'raman') {
          // Spontaneous Raman scatters a handful of Stokes-shifted lines,
          // isotropically and weakly, from the material's own fingerprint.
          if (!spontaneous.emitting || !isDriver) continue;
          const pump = driver ?? ray.wl;
          const shifts = ramanShifts(c.material).slice(0, 4);
          const N = emissionRayCount(c);
          const axis = Math.atan2(d.y, d.x);
          const spots = volume ? volume.points(1) : [{ origin: null, share: 1, level: 1 }];
          const yieldFraction = volume ? linearPathFraction(eff, volume.lengthMm) : eff;
          for (const shift of shifts) {
            const line = ramanStokesWl(pump, shift);
            if (!(line > 0)) continue;
            const tint = channelColor(c, line);
            spots.forEach((spot, k) => emissionAngles(N, axis).forEach((a, i) => {
              out.push({
                d: { x: Math.cos(a), y: Math.sin(a) }, wl: line, bw: 0, spec: null, pol: undefined, stokes: null,
                color: tint, evan: true, evanLen: EMISSION_GLOW_MM, captureLen: EMISSION_CAPTURE_MM,
                sourceId: emittedFrom, incoherent: true,
                intensity: EMISSION_DRAW_INT * spot.level,
                power: Number.isFinite(spontaneous.power) ? spontaneous.power * yieldFraction * spot.share / (N * shifts.length) : undefined,
                sample: null, sampleCount: 1, sampleGrid: null,
                ...(spot.origin ? { origin: spot.origin, oplShift: spot.oplShift } : {}),
                tag: `r${ci}_${Math.round(shift)}_${volume ? `${k}_` : ''}${i}${spontaneous.arrival}`,
              });
            }));
          }
          continue;
        }

        if (ISOTROPIC_KINDS.has(c.kind)) {
          if (!spontaneous.emitting || !isDriver) continue;
          const emission = specimenEmission(c, ray.wl, nearWls);
          if (!emission || emission.gain <= 1e-4) continue;
          const N = emissionRayCount(c);
          const tint = channelColor(c, emission.wl);
          // Fluorescence grows with the path; multiphoton fluorescence keeps
          // its efficiency as the total and follows the focus.
          const order = NONLINEAR_ORDER[c.kind] || 1;
          const strength = (volume && order === 1 ? linearPathFraction(eff, volume.lengthMm) : eff) * emission.gain;
          const spots = volume ? volume.points(order) : [{ origin: null, share: 1, level: 1 }];
          spots.forEach((spot, k) => emissionAngles(N, Math.atan2(d.y, d.x)).forEach((a, i) => {
            out.push({
              d: { x: Math.cos(a), y: Math.sin(a) },
              wl: emission.wl, bw: emission.bw, spec: emission.spec,
              pol: undefined, stokes: null,
              color: tint, sourceId: emittedFrom, incoherent: true,
              evan: true, evanLen: EMISSION_GLOW_MM, captureLen: EMISSION_CAPTURE_MM,
              intensity: EMISSION_DRAW_INT * spot.level,
              power: Number.isFinite(spontaneous.power) ? spontaneous.power * strength * spot.share / N : undefined,
              sample: null, sampleCount: 1, sampleGrid: null,
              ...(spot.origin ? { origin: spot.origin, oplShift: spot.oplShift } : {}),
              tag: `${volume ? `f${ci}_${k}_${i}` : `f${ci}_${i}`}${spontaneous.arrival}`,
            });
          }));
          continue;
        }

        // One chi(2) does both: a specimen that doubles a beam also sums two
        // of them. The second harmonic is emitted whatever the timing; the
        // pair's sum frequency only while both pulses are at the spot.
        if (c.kind === 'shg' && fromCentre) {
          const pairs = volume ? { ...volume.origins, share: volume.share(2) } : null;
          if (!pairs || pairs.share > 0) {
            for (const mixed of specimenMixedOutputs(c, ray, d, data, s.el?.id || null, pairs, ci, hit)) out.push(mixed);
          }
        }
        // Colour, timing and power all come from one pair. One that does not meet is
        // named too, so that the readout can say so.
        const other = MIXING_KINDS.has(c.kind) ? mixingPartner(ray, data.incidentBeams, c) : null;
        const [lead, theirs] = other ? rolesOf(placedRecord(ray, data.incidentBeams) || ray, other, data.incidentBeams, { kind: c.kind, timed: c.requireOverlap !== false }) : [ray, null];
        // The pump of a pair emits, each of its colours its own part.
        const wl = !MIXING_KINDS.has(c.kind) || c.autoWl === false ? specimenSignalWl(c, ray.wl, nearWls)
          : !other || lead.wl >= theirs.wl ? null : c.kind === 'sfg' ? sumFrequencyWl(ray.wl, other.wl) : 1 / (2 / ray.wl - 1 / other.wl);
        if (!(wl > 0)) continue;
        // In an active layer, the share of the focal signal this crossing
        // holds; a layer away from the focus generates none.
        const focal = volume ? volume.share(NONLINEAR_ORDER[c.kind] || 1) : 1;
        // Sum-frequency and CARS are wave mixing: no temporal overlap between
        // the two beams, no signal.
        let overlap = 1, strength = eff, train = null, partner = null;
        if (MIXING_KINDS.has(c.kind) && c.autoWl !== false) {
          partner = other;
          const timed = channelOverlap(c, ray, partner, data.incidentBeams, s.el?.id || null, focal);
          overlap = timed.factor;
          if (!(overlap > 0)) continue;
          // Beside a slower train the signal is the coincidences' train, and
          // its level follows the pulse energies (trainRatioGain), kept a
          // bounded proxy: never more than the driving beam brings.
          if (timed.state === 'mixing' && timed.timing?.ratio >= 2) {
            strength = madeOf(eff, trainRatioGain(c.kind, lead, theirs, timed.timing));
            train = mixPulse(ray.pulse, wholePulse(partner), {
              crystalId: s.el?.id || null, kind: c.kind, wl, ...trainTiming(timed.timing, madeAtMm(ray, hit, placedRecord(ray, data.incidentBeams))),
              ...twoBeamOrders(c.kind, lead.wl, theirs.wl), arrivingFs: arrivingFs(placedRecord(ray, data.incidentBeams), partner),
            });
          }
        }
        if (!(focal > 0)) continue;
        const forward = ray.intensity * strength * overlap * focal;
        const tint = channelColor(c, wl);
        const harmonic = HARMONIC_ORDER[c.kind] ? harmonicLight(ray, HARMONIC_ORDER[c.kind], s.el?.id || null, c.kind) : null;
        // CARS takes two photons from this beam and leaves one in its partner's.
        const taken = harmonic ? [[ray, HARMONIC_ORDER[c.kind]]] : c.kind === 'cars' && partner ? [[ray, 2], [partner, -1]] : train ? [[ray, 1], [partner, 1]] : null;
        // The coincidences' train has an offset for each ray, so it is told by its two beams.
        const photons = taken
          ? { photons: photonsFrom({ pulse: train || harmonic?.pulse || ray.pulse, originId: ray.originId, sourceId: emittedFrom, ...(train ? { pair: mixedIdentity(placedRecord(ray, data.incidentBeams) || ray, partner) } : {}) }, ...taken) } : {};
        out.push({
          d, wl, bw: 0, spec: null, ...(harmonic || {}), ...photons, pol: undefined, stokes: null, color: tint, sourceId: emittedFrom, intensity: forward, tag: `c${ci}`,
          ...(train ? { pulse: train, gdd: 0, groupDelayDifferenceFs: 0 } : {}),
          ...(volume ? { origin: volume.origins.forward, oplShift: volume.origins.forwardShift } : {}),
        });
        if (c.epi && EPI_KINDS.has(c.kind)) {
          const ratio = Math.min(1, Math.max(0, c.epiRatio ?? 0.15));
          if (ratio > 0) {
            out.push({
              d: { x: -d.x, y: -d.y }, wl, bw: 0, spec: null, ...(harmonic || {}), ...photons, pol: undefined, stokes: null,
              color: tint, sourceId: emittedFrom,
              intensity: forward * ratio,
              power: Number.isFinite(ray.power) ? ray.power * strength * overlap * ratio * focal : undefined,
              ...(train ? { pulse: train, gdd: 0, groupDelayDifferenceFs: 0 } : {}),
              tag: `e${ci}`,
              ...(volume ? { origin: volume.origins.epi, oplShift: volume.origins.epiShift } : {}),
            });
          }
        }
      }
      return out;
    }
    case 'fluor': {
      // fluorescence is isotropic and weak: emitted in all directions from
      // the sample as EVANESCENT rays whose drawn glow decays like 1/r² and
      // dies within 25 mm unless a lens / objective / fiber tip nearby
      // collects it (the tracer clears `evan` on capture; collected light
      // propagates normally and can reach detectors downstream)
      const out = [];
      const emitting = ray.sample == null || ray.sample === 0; // once per beam
      const transmission = data.transmitExc ? Math.min(1, Math.max(0, data.transmission ?? 1)) : 0;
      if (transmission > 0.001) out.push({ d, intensity: ray.intensity * transmission, tag: emitting ? 'x' : undefined });
      if (emitting) {
        const N = 16;
        const emitted = ray.intensity * (1 - transmission) * Math.min(1, Math.max(0, data.efficiency ?? 0.1));
        for (let i = 0; i < N; i++) {
          const a = i * 2 * Math.PI / N;
          out.push({
            d: { x: Math.cos(a), y: Math.sin(a) }, wl: data.wl, bw: 0, spec: null, pol: undefined, stokes: null,
            incoherent: true,
            evan: true, evanLen: EMISSION_GLOW_MM, captureLen: EMISSION_CAPTURE_MM,
            intensity: emitted > 0 ? 0.25 : 0, power: Number.isFinite(ray.power) ? ray.power * (1 - transmission) * Math.min(1, Math.max(0, data.efficiency ?? 0.1)) / N : undefined,
            tag: 'f' + i,
          });
        }
      }
      return out;
    }
    case 'isolator': {
      const fwd = rotPt(1, 0, (s.el && s.el.rot) || 0);
      const forward = dot(d, fwd) > 0;
      if (data?.model !== 'physical') return forward ? [{ d }] : [];
      // Step P2: an input polarizer, a Faraday rotator turning forward light
      // by 45° at the design wavelength, and an output polarizer at 45°,
      // weighed wavelength by wavelength across the light's spectrum. Where
      // the rotator's material has no Verdet constant the light passes as
      // through the ideal gate, and says so.
      noteFaradayCrossing(s, ray, forward);
      const axisFor = a => crossingAxisDeg(s, d, a);
      // One set-up per arriving state, reused at every wavelength, and its
      // results kept for the trace (isolatorCurves).
      const crossers = new Map();
      const axes = `${axisFor(Number(data.inputAxis) || 0)}|${axisFor((Number(data.inputAxis) || 0) + 45)}`;
      const curveKey = stokes => `${s.el?.id ?? ''}|${forward}|${axes}|${stokes ? `${stokes.s1},${stokes.s2},${stokes.s3}` : 'unpolarized'}`;
      const through = (stokes, nm) => {
        let at = crossers.get(stokes);
        if (!at) {
          const key = curveKey(stokes);
          let curve = isolatorCurves.get(key);
          if (!curve) isolatorCurves.set(key, curve = { at: isolatorCrosser(data, stokes, forward, axisFor), byNm: new Map() });
          at = nm2 => {
            let c = curve.byNm.get(nm2);
            if (!c) curve.byNm.set(nm2, c = curve.at(nm2));
            return c;
          };
          crossers.set(stokes, at);
        }
        return at(nm);
      };
      const samples = faradaySamples(ray);
      // A switching modulator's states that carry light: pulses synchronized
      // with the modulator can all meet one of them (sampled pulse by pulse,
      // as a gate is), and light that meets one state, or two that are the
      // same, crosses as light in that state.
      const m = ray.polMod;
      const wHi = m?.weightHigh ?? 1, wLo = m?.weightLow ?? 1;
      const gateOf = (high, low) => ({ opl: m.opl, frequencyMHz: m.frequencyMHz, phaseNs: m.phaseNs, duty: m.duty, shape: 'square', high, low });
      const before = m && ray.pulse ? pulseGateTransmission(ray.pulse) : 1;
      const shareHi = !m ? 0 : ray.pulse ? (before > 0 ? pulseGateTransmission(withGate(ray.pulse, gateOf(1, 0))) / before : m.duty) : m.duty;
      const pHi = shareHi * wHi, pLo = (1 - shareHi) * wLo;
      // Only a state that no light meets at all is left out: a weak one can
      // be the one a later element passes.
      const twoStates = Boolean(m) && !sameStokes(m.stokesHigh, m.stokesLow) && pHi > 0 && pLo > 0;
      const input = !m || twoStates ? ray.stokes : pHi >= pLo ? m.stokesHigh : m.stokesLow;
      const crossings = samples.map(x => ({ ...x, c: through(input, x.nm) }));
      const missing = crossings.filter(x => x.c.issue);
      if (missing.length === crossings.length) {
        return forward ? [{ d, ...appendCaveat(ray, faradayIsolatorNote(missing[0].c.issue)) }] : [];
      }
      // Each wavelength's share and the state it leaves in; a wavelength
      // without data passes (forward) or stops (back) as at the ideal gate.
      const share = (stokes, nm) => { const c = through(stokes, nm); return c.issue ? (forward ? 1 : 0) : c.transmission; };
      const stokes = averagedStokes(crossings.map(x => ({ w: x.w * (x.c.issue ? (forward ? 1 : 0) : x.c.transmission), stokes: x.c.issue ? input : x.c.stokes })));
      const notes = [];
      if (missing.length) notes.push(faradayIsolatorPartNote(nmRanges(crossings, x => x.c.issue), missing[0].c.issue));
      const leaving = crossings.map(x => ({ w: x.w * (x.c.issue ? (forward ? 1 : 0) : x.c.transmission), stokes: x.c.issue ? input : x.c.stokes }));
      const drop = crossings.length > 1 && stokes ? Math.min(...crossings.filter(x => !x.c.issue && x.c.stokes).map(x => dop(x.c.stokes))) - dop(stokes) : 0;
      const spread = drop > FARADAY_DOP_DROP;
      if (spread && !ray.polarizationSpread) notes.push(faradaySpreadNote);
      const marked = statesSpread(leaving) > STATES_DIFFER;
      const stateSpread = Math.max(ray.stateSpread || 0, marked ? maxStateSpread(leaving) : 0);
      const caveat = ray.polarizationSpread
        ? { ...chainCaveat(ray.approximation), polarizationSpread: true, stateSpread }
        : { ...appendCaveat(ray, notes.join('. ')), polarizationSpread: marked, stateSpread };
      // A pulse whose spectrum the isolator reshapes by more than 1 % (its
      // transmission varies by that much across the band, relative to its
      // largest value), or whose state arrives or leaves varying across the
      // band, is not computed as one scalar pulse: the field that passes
      // can change sign or polarization from one wavelength to another.
      const strongest = Math.max(...crossings.map(y => y.w));
      const bandNm = crossings.filter(x => x.w > 1e-3 * strongest).map(x => x.nm);
      const varies = st => {
        const v = bandNm.map(nm => share(st, nm));
        return v.length > 1 && Math.max(...v) - Math.min(...v) > 0.01 * Math.max(...v);
      };
      const declined = { ...ray.pulse, field: null, fieldIssue: FARADAY_PULSE_UNAVAILABLE, spectrumReshaped: true };
      // Light in two different states, both carrying light: each crosses as
      // its spectrum's average, its transmission and the state it leaves in
      // (partly polarized where its wavelengths leave in different states),
      // which gives the power right after the isolator and after one
      // polarizer. A pulse train carries the difference as a gate,
      // continuous light as each state's weight (as at a Fresnel face). The
      // spectrum is not reshaped: where either state's transmission or the
      // state it leaves in varies across the band, the light says its
      // spectrum and polarization are not computed, and a pulse gets no
      // duration.
      if (twoStates) {
        const acrossBand = st => {
          const each = crossings.map(x => { const c = through(st, x.nm); return { w: x.w * (c.issue ? (forward ? 1 : 0) : c.transmission), stokes: c.issue ? st : c.stokes }; });
          const total = crossings.reduce((a, x) => a + x.w, 0);
          const differs = varies(st) || statesSpread(each) > STATES_DIFFER;
          return { t: total > 0 ? each.reduce((a, x) => a + x.w, 0) / total : 0, stokes: averagedStokes(each) || st, differs, spread: differs ? maxStateSpread(each) : 0 };
        };
        const hi = acrossBand(m.stokesHigh), lo = acrossBand(m.stokesLow);
        const differs = hi.differs || lo.differs;
        // Only the missing-data note applies here: the spread note above is
        // for light in one state.
        const own = [...notes.filter(n => n !== faradaySpreadNote), ...(differs ? [FARADAY_MODULATOR_NOTE] : [])];
        const stateSpread = Math.max(ray.stateSpread || 0, hi.spread, lo.spread);
        const twoCaveat = ray.polarizationSpread
          ? { ...chainCaveat(ray.approximation), polarizationSpread: true, stateSpread }
          : { ...appendCaveat(ray, own.join('. ')), polarizationSpread: differs, stateSpread };
        const states = { ...m, stokesHigh: hi.stokes, stokesLow: lo.stokes };
        const out = averagedStokes([{ w: pHi * hi.t, stokes: hi.stokes }, { w: pLo * lo.t, stokes: lo.stokes }]) || ray.stokes;
        if (ray.pulse) {
          if (Math.max(hi.t, lo.t) <= WEAK_LIGHT_FLOOR) return [];
          return [{ d, stokes: out, pol: legacyPolarization(out), polMod: states, retainWeak: true, tag: 'iso', ...twoCaveat,
            pulse: withGate(differs || ray.polarizationSpread ? declined : ray.pulse, gateOf(hi.t, lo.t)) }];
        }
        const mean = m.duty * wHi * hi.t + (1 - m.duty) * wLo * lo.t;
        if (!(mean > WEAK_LIGHT_FLOOR)) return [];
        return [{ d, intensity: ray.intensity * mean, stokes: out, pol: legacyPolarization(out), retainWeak: true, tag: 'iso', ...twoCaveat,
          polMod: { ...states, weightHigh: wHi * hi.t / mean, weightLow: wLo * lo.t / mean } }];
      }
      const pulseFields = ray.pulse && (varies(input) || spread || ray.polarizationSpread) ? { pulse: declined } : {};
      // The power that passes, and its spectrum. The leak is weighed with the
      // transmission scaled to its largest value over the band, so a
      // 40 dB leak is not lost below the spectral integration's floor, and
      // a pulse whose spectrum it reshapes is marked so (the scaled curve
      // varies by as much as the leak does, relative to itself).
      const T = nm => share(input, nm);
      let fraction, spectral = {};
      // Light without a spectrum of its own: one wavelength, or a slice that
      // dispersive glass cut from a band, whose profile is weighed by the
      // transmission across the slice and carried on reshaped, so a filter
      // after it cuts the light that actually passed.
      const cell = !ray.spec ? sampleCell(ray) : null;
      if (cell) {
        // Kept by the slice's profile (shared by a beam's rays, or none for a
        // flat slice), its bounds and the crossing's key.
        const key = `${curveKey(input)}|${cell[0]}|${cell[1]}|${spectrumKey(ray.sliceSpec)}`;
        const byKey = isolatorSpectra;
        if (!byKey.has(key)) {
          const n = gridFor(cell[1] - cell[0], profileStep(ray.sliceSpec), isolatorGrid(cell[1] - cell[0]));
          const at = i => cell[0] + (cell[1] - cell[0]) * i / (n - 1);
          const incoming = Array.from({ length: n }, (_, i) => (ray.sliceSpec ? Math.max(0, spectrumWeight(ray.sliceSpec, at(i))) : 1));
          const kept = incoming.map((w, i) => w * T(at(i)));
          const integral = values => values.reduce((sum, v, i) => sum + v * (i === 0 || i === n - 1 ? 0.5 : 1), 0);
          const before = integral(incoming), peak = Math.max(...kept);
          byKey.set(key, {
            fraction: before > 0 ? integral(kept) / before : 0,
            spectral: peak > 0 ? { sliceSpec: { kind: 'sampled', lo: cell[0], hi: cell[1], w: kept.map(v => v / peak) } } : {},
          });
        }
        ({ fraction, spectral } = byKey.get(key));
      } else if (!ray.spec) fraction = T(ray.wl);
      else {
        const byKey = isolatorSpectra;
        const key = `${curveKey(input)}|${ray.wl}|${spectrumKey(ray.spec)}`;
        if (!byKey.has(key)) {
          const peak = Math.max(...samples.map(x => T(x.nm)), T(ray.wl));
          const scaled = nm => T(nm) / peak;
          const support = spectrumSupport(ray.spec);
          const kept = !(peak > WEAK_LIGHT_FLOOR) ? null
            : ray.spec.kind === 'lines' ? lineTransmission(ray.spec, scaled) : applyTransmission(ray.spec, ray.wl, scaled, null, { minGrid: isolatorGrid(support[1] - support[0]) });
          byKey.set(key, kept && { fraction: kept.fraction * peak, spectral: { wl: kept.wl, bw: kept.bw, spec: kept.spec } });
        }
        const known = byKey.get(key);
        if (!known) return [];
        fraction = known.fraction;
        spectral = known.spectral;
      }
      if (!(fraction > WEAK_LIGHT_FLOOR)) return [];
      const out = stokes || input;
      return [{
        d, intensity: ray.intensity * fraction, stokes: out, pol: legacyPolarization(out), retainWeak: true, tag: 'iso', ...caveat, ...spectral, ...pulseFields,
        ...(m ? { polMod: { ...m, stokesHigh: out, stokesLow: out } } : {}),
      }];
    }
    case 'faraday': {
      // Step P2: the polarization turns by V·B·L about the field, which
      // light travelling against the field sees as the opposite turn in its
      // own basis (sketch/js/faraday.js). Each wavelength of the light's
      // spectrum turns by its own amount; the state carried on is their
      // average in power (partly polarized where they differ).
      const forward = dot(d, rotPt(1, 0, (s.el && s.el.rot) || 0)) > 0;
      noteFaradayCrossing(s, ray, forward);
      if (!ray.stokes && !ray.polMod) return [{ d, tag: 'far' }];
      const turnAt = nm => rotationForCrossingDeg(data, nm, forward);
      const centre = turnAt(ray.wl);
      const samples = faradaySamples(ray).map(x => ({ ...x, turn: turnAt(x.nm) }));
      const missing = samples.filter(x => x.turn.issue);
      if (missing.length === samples.length) return [{ d, tag: 'far', ...appendCaveat(ray, faradayUnknownNote(missing[0].turn.issue)) }];
      const stokes = ray.stokes ? averagedStokes(samples.map(x => ({ w: x.w, stokes: x.turn.issue ? ray.stokes : rotateStokes(ray.stokes, x.turn.deg) }))) : null;
      const notes = [];
      if (missing.length) notes.push(faradayPartNote(nmRanges(samples, x => x.turn.issue), missing[0].turn.issue));
      const drop = stokes ? dop(ray.stokes) - dop(stokes) : 0;
      if (drop > FARADAY_DOP_DROP && !ray.polarizationSpread) notes.push(faradaySpreadNote);
      const turnEach = st => (st ? samples.map(x => ({ w: x.w, stokes: x.turn.issue ? st : rotateStokes(st, x.turn.deg) })) : []);
      // Each state that carries light is checked on its own: a switching
      // modulator's two states can average to no polarization at all.
      const modStates = ray.polMod ? [ray.polMod.stokesHigh, ray.polMod.stokesLow] : [];
      const modDiffer = modStates.some(st => statesSpread(turnEach(st)) > STATES_DIFFER);
      const differ = statesSpread(turnEach(ray.stokes)) > STATES_DIFFER || modDiffer;
      const stateSpread = Math.max(ray.stateSpread || 0, ...(differ ? [ray.stokes, ...modStates].map(st => maxStateSpread(turnEach(st))) : [0]));
      if (modDiffer && !ray.polarizationSpread) notes.push(FARADAY_MODULATOR_ROTATOR_NOTE);
      return [{
        d, stokes, pol: legacyPolarization(stokes), tag: 'far', polarizationSpread: Boolean(ray.polarizationSpread || differ), stateSpread,
        // Its wavelengths now point different ways: the field is not one
        // scalar pulse, and its duration is not computed.
        ...(ray.pulse && (differ || ray.polarizationSpread) ? { pulse: { ...ray.pulse, field: null, fieldIssue: FARADAY_ROTATOR_PULSE_UNAVAILABLE } } : {}),
        ...(ray.polarizationSpread ? chainCaveat(ray.approximation) : appendCaveat(ray, notes.join('. '))),
        // An EOM's two states turn by the rotation at the centre wavelength.
        ...(ray.polMod && !centre.issue ? { polMod: { ...ray.polMod, stokesHigh: rotateStokes(ray.polMod.stokesHigh, centre.deg), stokesLow: rotateStokes(ray.polMod.stokesLow, centre.deg) } } : {}),
      }];
    }
    case 'uniaxial': {
      // Step P3: a beam displacer (sketch/js/uniaxial.js). Light entering
      // splits into the ordinary and the extraordinary wave, each carrying
      // its share of the power and leaving in its own linear state; inside,
      // each runs along its energy direction, and a face reads the wave a
      // ray carries from its own direction (waveFromDirection: so do the
      // Gaussian beam's companion rays beside it). s and p do not mix at its
      // faces in the two orientations it offers, so a face that cannot pass
      // a wave reflects it back as the same wave. The record (crystalWave)
      // keeps what the wave's dispersion needs: the tangential index it
      // entered with and the faces that have reflected it since.
      const id = s.el?.id || null;
      const centre = data.centre || hit.p;
      const outward = dot(sub(hit.p, centre), n) >= 0 ? n : mul(n, -1);
      const frame = faceFrame(t, outward);
      const T = Math.min(1, Math.max(0, data.transmission ?? 1));
      if (!frame) return [{ d }];
      const wave = ray.medium === id && ray.crystalWave?.el === id ? ray.crystalWave : null;
      if (wave) {
        const N = waveFromDirection(wave.kind, d, wave);
        if (!N) return [];
        const out = leaveCrystal(N, 1, frame);
        const entry = wave.frames[0];
        if (out) return [{ d: out, medium: null, mediumMaterial: null, ior: 1, crystalWave: null, intensity: ray.intensity * T,
          leavesByAnotherFace: Math.abs(cross(entry.t, frame.t)) > 1e-9 }];
        const back = reflectInCrystal(wave.kind, N, frame, wave);
        if (!back) return [];
        return [{ d: back.ray, ior: back.phaseIndex, crystalWave: { ...wave, frames: [...wave.frames, { t: frame.t, into: frame.into }] }, tag: 'tir' }];
      }
      if (dot(d, outward) > 0) {
        // Light born inside the block, with no wave of its own.
        const indices = principalIndices(data, ray.wl);
        if (indices.issue) return [];
        const N = mul(d, indices.no);
        const out = leaveCrystal(N, 1, frame);
        if (out) return [{ d: out, medium: null, mediumMaterial: null, ior: 1, crystalWave: null, intensity: ray.intensity * T, ...appendCaveat(ray, CRYSTAL_BORN_INSIDE_NOTE) }];
        // Totally reflected: from here on it is the ordinary wave inside.
        const crystal = { no: indices.no, ne: indices.ne, axis: data.axisInPlane ? data.axis : null };
        const back = reflectInCrystal('o', N, frame, crystal);
        // (Its dispersion is taken as that of a wave reflected by this face
        // with the tangential index it has at this wavelength.)
        return back ? [{ d: back.ray, medium: id, ior: back.phaseIndex, tag: 'tir', ...appendCaveat(ray, CRYSTAL_BORN_INSIDE_NOTE),
          ...declinedPulse(ray, ray.pulse, crystalPulseIssue(ray, data)),
          crystalWave: { el: id, kind: 'o', ...crystal, params: crystalParams(data), nt0: dot(back.N, frame.t), frames: [{ t: frame.t, into: frame.into }] } }] : [];
      }
      // Entering. A broadband ray through a catalogue crystal is sampled
      // across its band, as dispersive glass samples it, so each wavelength
      // walks off by its own angle.
      const dispersive = data.material !== 'custom' && ray.bw > 0;
      const samples = dispersive ? wlSamples(ray) : [{ wl: ray.wl, weight: 1 }];
      const axis = data.axisInPlane ? data.axis : null;
      // With the axis in the plane the ordinary wave is s and the
      // extraordinary p; with the axis perpendicular, the reverse.
      const pWave = axis ? 'e' : 'o';
      const pShare = analyzerTransmission(ray.stokes, 0);
      const modulated = ray.polMod ? polModThrough(ray, st => analyzerTransmission(st, 0)) : null;
      const split = `${id}|${ray.originId || ''}|${ray.sig}`;
      const pulseIssue = crystalPulseIssue(ray, data);
      const missing = [];
      const out = [];
      samples.forEach((sample, i) => {
        const indices = principalIndices(data, sample.wl);
        if (indices.issue) { missing.push(indices.issue); return; }
        const crystal = { no: indices.no, ne: indices.ne, axis };
        for (const kind of ['o', 'e']) {
          const isP = kind === pWave;
          const shape = spreadReshape(ray, [isP ? 1 : -1, 0, 0], 'a beam displacer');
          // The share each wave takes; an EOM's two states are passed as a
          // polarizing beamsplitter's port passes them.
          let share = isP ? pShare : 1 - pShare;
          let pulse = shape?.pulse || ray.pulse;
          if (modulated) {
            const high = isP ? modulated.high : 1 - modulated.high, low = isP ? modulated.low : 1 - modulated.low;
            if (ray.pulse) { share = 1; pulse = withGate(pulse, { ...modulated.gate, high, low }); } else share = modulated.duty * high + (1 - modulated.duty) * low;
            if (!(Math.max(high, low) > MIN_RETAINED_POWER_INT)) continue;
          }
          if (!(share > MIN_RETAINED_POWER_INT)) continue;
          const w = enterCrystal(kind, d, ray.ior || 1, frame, crystal);
          if (!w) continue;
          const stokes = linearStokes(isP ? 0 : 90);
          out.push({
            d: w.ray, stokes, pol: legacyPolarization(stokes), polMod: null,
            intensity: ray.intensity * sample.weight * share * T,
            tag: samples.length > 1 ? `${kind}${i}` : kind,
            medium: id, mediumMaterial: null, ior: w.phaseIndex,
            crystalWave: { el: id, kind, no: crystal.no, ne: crystal.ne, axis, params: crystalParams(data), nt0: (ray.ior || 1) * dot(d, frame.t), frames: [{ t: frame.t, into: frame.into }] },
            crystalBranches: [...(ray.crystalBranches || []), { split, branch: kind, crystal: id }],
            phaseValid: false, phaseIssue: CRYSTAL_PHASE_ISSUE,
            stateSpread: 0, retainWeak: true,
            ...(shape ? shape.caveat : {}),
            ...declinedPulse(ray, pulse, pulseIssue),
            ...(dispersive ? {
              wl: sample.wl, bw: 0, spec: null, color: wavelengthToColor(sample.wl), spectralCount: samples.length,
              ...(ray.spec?.kind === 'lines' ? { spectralContinuum: false } : {
                spectralContinuum: true, spectralLo: sample.spectralLo, spectralHi: sample.spectralHi,
                spectralWidthNm: sample.spectralHi - sample.spectralLo, sliceSpec: sliceSpecOf(ray),
              }),
            } : {}),
          });
        }
      });
      noteDisplacerCrossing(s, ray, missing[0] || null);
      return out;
    }
    case 'dmd': {
      const mid = mul(add(s.a, s.b), 0.5);
      const pitch = Math.max(0.1, data.pitch || 8);
      const h = dot(sub(hit.p, mid), t) + (data.length || 40) / 2 + pitch / 2;
      const phase = ((h % pitch) + pitch) % pitch / pitch;
      const on = phase < Math.min(0.95, Math.max(0.05, data.duty ?? 0.5));
      if (!on && !data.routeOff) return [];
      const base = reflect(d, n);
      const angle = (on ? 1 : -1) * 2 * (data.tilt || 12) * D2R;
      return [{ d: rotv(base, angle), tag: on ? 'on' : 'off' }];
    }
    case 'dm': {
      let out = reflect(d, n);
      if (data.f) out = lensBend(out, hit.p, s, data.f);
      if (data.steer) out = rotv(out, data.steer * D2R);
      return [{ d: out }];
    }
    case 'shaper': {
      // SLM / DMD / deformable mirror: base reflection (or transmission),
      // then apply each function layer in order. Layers that diffract
      // (grating) can multiply rays; capped to keep tracing bounded.
      const zf = data.zeroOrder && (data.layers || []).length
        ? Math.min(0.95, Math.max(0, data.zeroFrac ?? 0.1)) : 0;
      let rays = [{
        d: data.transmissive ? d : reflect(d, n), intensity: ray.intensity * (1 - zf), tag: '',
        wl: ray.wl, bw: ray.bw, spec: ray.spec, spectralContinuum: ray.spectralContinuum,
        spectralLo: ray.spectralLo, spectralHi: ray.spectralHi,
        // A sample fanned out upstream arrives as a slice and stays one.
        sliceSpec: ray.sliceSpec || null,
      }];
      const L = data.length;
      const mid = mul(add(s.a, s.b), 0.5);
      const layers = (data.layers || []).slice(0, 4);
      // Size the whole stack's sampling before tracing any of it. Each layer
      // multiplies the ray count, so a diffuser in front of a many-order
      // grating has to scatter into fewer grains — otherwise the grating's
      // orders, which are real directions the user asked for, get truncated
      // away with their power. Grains are the sampling choice that gives:
      // orders are not negotiable, and steering and lenslets are one-for-one.
      // Grating spectral sampling is budgeted separately, per layer, below.
      const orderCounts = layers.map(ly => ly.type === 'grating' ? shaperLayerOrders(ly).length : 1);
      const orderProduct = orderCounts.reduce((a, b) => a * b, 1);
      // A sized beam already traces one ray per spatial sample, so its speckle
      // deflects rather than fans and costs nothing here.
      const fanningLayers = ray.sample == null
        ? layers.filter(ly => ly.type === 'speckle').length : 0;
      // Split the room left over from the orders evenly across the diffusers:
      // n of them each fanning by f cost f**n. The epsilon keeps an exact
      // power (24 grains over two layers) from floor()ing down on rounding.
      const speckleFan = fanningLayers
        ? Math.max(1, Math.min(5, Math.floor((SHAPER_RAY_CAP / orderProduct) ** (1 / fanningLayers) + 1e-9)))
        : 1;
      // What one ray entering layer j still has to expand into afterwards, so
      // each layer can leave room for the ones behind it.
      const multipliers = layers.map((ly, j) => ly.type === 'speckle' ? speckleFan : orderCounts[j]);
      const afterLayer = multipliers.map((_, j) => multipliers.slice(j + 1).reduce((a, b) => a * b, 1));
      for (let li = 0; li < layers.length; li++) {
        const ly = layers[li];
        const next = [];
        for (const r of rays) {
          if (ly.type === 'steer') {
            const a = (ly.angle || 0) * D2R, c = Math.cos(a), sn = Math.sin(a);
            next.push({ ...r, d: { x: r.d.x * c - r.d.y * sn, y: r.d.x * sn + r.d.y * c } });
          } else if (ly.type === 'lensarray') {
            const nL = Math.min(8, Math.max(1, Math.round(ly.n || 1)));
            const pitch = L / nL;
            const h = dot(sub(hit.p, mid), t);
            let idx = Math.floor((h + L / 2) / pitch);
            idx = Math.max(0, Math.min(nL - 1, idx));
            const hc = -L / 2 + (idx + 0.5) * pitch;
            // lenslet index goes into the branch signature so beam strips
            // only pair up within the same lenslet
            next.push({ ...r, d: lensBend(r.d, hit.p, s, ly.f, hc), tag: r.tag + 'L' + idx });
          } else if (ly.type === 'grating') {
            const orders = shaperLayerOrders(ly);
            const gd = 1e6 / (ly.lines || 600);
            const si = dot(r.d, t);
            const sOut = dot(r.d, n) >= 0 ? 1 : -1;
            // Spend the budget on the orders first and the spectral sampling
            // second. An order is a distinct direction the user asked for; a
            // wavelength sample is only a quadrature node, and wlSamples
            // renormalises its weights to whatever count it is given. Sampling
            // more finely than the budget allows and letting the tail be
            // truncated would drop whole orders and their power with them —
            // a 400 nm band across 21 orders wants 189 rays and kept 24,
            // reporting an eighth of the light.
            const wls = wlSamples(r, Math.floor(
              SHAPER_RAY_CAP / (rays.length * orders.length * afterLayer[li])));
            const counts = propagatingOrderCounts(orders, wls, si, gd);
            const refined = wls.length > 1 ? refinedOrderSamples(r, orders, wls, counts, si, gd) : null;
            const lineSpectrum = r.spec?.kind === 'lines';
            // One slice per node, shared by every order — but only where the
            // budget has actually forced the sampling below what the model
            // would otherwise use. At full resolution the cells are narrow and
            // the children stay monochromatic, which is what lets the opposite
            // orders of two stacked gratings recombine wavelength by
            // wavelength; a cell carries a bandwidth, and a bandwidth gets
            // dispersed again by the next grating instead of cancelling.
            const naturalNodes = r.bw >= 200 ? 9 : 5;
            const cells = lineSpectrum || wls.length >= naturalNodes
              ? wls.map(() => null)
              : wls.map(w => cellSpectrum(r, w.spectralLo, w.spectralHi));
            // With enough orders the budget comes down to a single node, and
            // that node stands for the entire band rather than a slice of it:
            // only the direction has been collapsed, to the centroid. Such a
            // child still carries the whole spectrum, and has to say so.
            // Handing it bw: 0 and spec: null would tell everything
            // downstream the order is monochromatic at the centroid, and a
            // wavelength-selective element believes it — spectralLo/Hi are
            // read by detectors, but a filter takes its !ray.bw path and
            // would throw away a whole order on the strength of one number.
            // A 400-800 nm beam through 21 orders into a 650 nm longpass
            // passed 0.018 of the light where 0.375 of it is above the edge.
            //
            // Which colours each order carries then has to be settled across
            // the band rather than at one wavelength, or an order that passes
            // off inside the band takes all of it or none of it.
            // A line spectrum is excluded: re-gridding lines would smear them.
            const ports = r.bw > 0 && wls.length === 1 && !lineSpectrum
              ? coarseOrderPorts(r, orders, si, gd) : null;
            if (ports) {
              for (const [m, port] of ports) {
                // The representative angle comes from the centroid of what
                // this order actually keeps, not of the incident band: the
                // +-1 orders of a 400-800 nm beam that pass off at 625 nm
                // travel as their surviving blue half and point accordingly.
                // Clamped rather than skipped — the share is real even where
                // the rebuilt centroid lands a hair past grazing.
                const sd = m === 0 ? si
                  : Math.max(-1, Math.min(1, si + m * port.wl / gd));
                const c = Math.sqrt(1 - sd * sd);
                next.push({
                  ...r,
                  d: m === 0 ? r.d : norm(add(mul(n, sOut * c), mul(t, sd))),
                  spec: port.spec, wl: port.wl, bw: port.bw,
                  intensity: r.intensity * port.fraction,
                  tag: r.tag + 'm' + m,
                  // As above. A coarsened order can still span most of the
                  // band, and colorOf paints that as mixed light on its own --
                  // which is why this is a flag and not a colour: stamping the
                  // pale mix here would survive a bandpass that later narrows
                  // the ray to a single colour. The undiffracted order is
                  // still the incident beam and keeps the source's look.
                  dispersed: m !== 0 || r.dispersed,
                });
              }
              continue;
            }
            for (const m of orders) {
              if (m === 0) {
                const port = zeroOrderPort(r, orders, wls, counts, si, gd, refined);
                next.push({
                  ...r, intensity: r.intensity * port.fraction, tag: r.tag + 'm0',
                  ...(port.spec !== undefined ? { spec: port.spec, wl: port.wl, bw: port.bw } : {}),
                });
                continue;
              }
              const samples = refined ? refined.byOrder.get(m)
                : wls.map((w, index) => ({ index, wl: w.wl, lo: w.spectralLo, hi: w.spectralHi, share: null }));
              for (const sample of samples) {
                const wi = sample.index;
                const sd = si + m * sample.wl / gd;
                if (Math.abs(sd) > 1) continue;
                const c = Math.sqrt(1 - sd * sd);
                // A cell cut at a cutoff carries only the part this order
                // propagates in.
                const cell = sample.share != null && cells[wi] ? cellSpectrum(r, sample.lo, sample.hi) : cells[wi];
                next.push({
                  ...r, d: norm(add(mul(n, sOut * c), mul(t, sd))),
                  // The node sets the direction and the colour it is drawn
                  // in; the cell it stands for travels with it, so a filter
                  // downstream can cut inside the cell instead of taking or
                  // rejecting all of it. A lamp line has no cell — it is
                  // already the whole of what it carries.
                  wl: sample.wl,
                  ...(cell ? { bw: cell.bw, spec: cell.spec } : { bw: 0, spec: null }),
                  // A cell that travels as a real spectrum needs no reference
                  // to its parent; a bare slice does.
                  sliceSpec: cell || lineSpectrum || !(r.bw > 0) ? r.sliceSpec ?? null : sliceSpecOf(r),
                  // A continuum sample keeps its bounds so a detector can
                  // integrate across them. A lamp line stands for itself:
                  // wlSamples() still hands it midpoint bounds, and carrying
                  // those would let the detector paint invented power across
                  // the dark gaps between lines.
                  spectralContinuum: lineSpectrum ? false : r.bw > 0 || r.spectralContinuum,
                  spectralLo: lineSpectrum ? null : (sample.lo ?? r.spectralLo),
                  spectralHi: lineSpectrum ? null : (sample.hi ?? r.spectralHi),
                  intensity: sample.share != null ? r.intensity * sample.share
                    : r.intensity * wls[wi].weight / counts[wi],
                  tag: r.tag + 'm' + m + (wls.length > 1 ? 'w' + wi : ''),
                  // As above: its own colours where it really is a band taken
                  // apart, and the incident beam's otherwise.
                  dispersed: (m !== 0 && r.bw > 0) || r.dispersed,
                });
              }
            }
          } else if (ly.type === 'speckle') {
            const div = (ly.div || 8) * D2R;
            const sid = s.el?.scatterSeed ?? hit.surface.id;
            if (ray.sample == null) {
              // speckleFan was sized against the whole stack, so the grains
              // coarsen rather than the fan being truncated and its power
              // going with it.
              for (let k = 0; k < speckleFan; k++) {
                next.push({ ...r, d: rotv(r.d, jitter(k * 3 + 1, sid) * div), intensity: r.intensity / speckleFan, tag: r.tag + 's' + k, speckle: true });
              }
            } else {
              next.push({ ...r, d: rotv(r.d, jitter(ray.sample, sid) * div), speckle: true });
            }
          } else {
            next.push(r);
          }
        }
        // Everything above sizes itself to the budget, so this is a last
        // resort, and only one stack can still reach it: two grating layers,
        // whose orders multiply and where neither side is a sampling choice
        // that could give — 11 orders behind 11 orders is 121 real directions
        // against a cap of 24. Drop the dimmest rays rather than whichever
        // were generated last, so the loss is the smallest available and does
        // not depend on the order the user typed the orders in. Such a scene
        // then under-reports, which is the honest failure: rescaling the
        // survivors would report the full power out of the few directions that
        // happened to survive.
        // Equal-power children are the norm here — a grating divides evenly —
        // so intensity alone leaves the comparator returning 0 and a stable
        // sort falls back to generation order, which is the order the user
        // typed. The tag is built from the order numbers themselves, so
        // breaking ties on it makes the same set of orders survive however
        // the list was written.
        if (next.length > SHAPER_RAY_CAP) {
          next.sort((a, b) => b.intensity - a.intensity
            || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
        }
        rays = next.slice(0, SHAPER_RAY_CAP);
        if (!rays.length) break;
      }
      // Inverse layers put the band back: a +1 grating followed by a -1 of the
      // same pitch sends every wavelength back along the direction it came in
      // on, which is what a 4f pulse shaper is for. Light that leaves the way
      // it arrived was not, in the end, separated -- the samples land on top of
      // one another and should read as the one beam they draw, not as a stack
      // of coincident coloured strokes.
      // Inverse layers can bring a band back onto one direction -- a +1 grating
      // followed by a -1 is how a 4f shaper works -- and such a beam is drawn
      // as coincident coloured strokes rather than as the single mixed beam it
      // physically is. Detecting that reliably turned out to need more than a
      // direction test: it has to hold per outgoing port, tolerate a common
      // steering layer moving the recombined port off the incident axis, and
      // carry a rendering state of its own, because for an auto-coloured
      // source there is no fixed colour to fall back to and each sample would
      // still draw in its own wavelength. That is a feature, not a predicate,
      // and it does not belong in a change about fanning colours out.
      const out = rays.map(r => ({
        ...(r.color ? { color: r.color } : {}),
        dispersed: r.dispersed || undefined,
        d: r.d, intensity: r.intensity, tag: r.tag || (zf > 0 ? 'on' : undefined),
        wl: r.wl, bw: r.bw, spec: r.spec, spectralContinuum: r.spectralContinuum,
        spectralLo: r.spectralLo, spectralHi: r.spectralHi,
        // The profile a slice was cut from leaves with the slice; a ray that
        // carries a spectrum of its own has no use for one.
        sliceSpec: r.bw > 0 ? null : (r.sliceSpec || null),
        speckle: r.speckle || undefined,
      }));
      if (zf > 0) {
        out.push({ d: data.transmissive ? d : reflect(d, n), intensity: ray.intensity * zf, tag: 'z0' });
      }
      return out;
    }
    case 'opapump':
    case 'opaseed': {
      // The integrated OPA's two input ports. The probe pass records what
      // arrives; the real pass sends the seed on from the signal port and
      // turns each pump ray into its share of the residual pump, the signal
      // gain and the idler, as planned for the whole event (planOpaElements).
      const el = s.el;
      if (!el) return [];
      const axis = rotPt(1, 0, el.rot || 0);
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, dot(d, axis)))) / D2R;
      if (!(angleDeg <= OPA_ACCEPTANCE_DEG + 1e-9)) return [];
      const path = Array.isArray(ray.parametricPath) ? ray.parametricPath : [];
      const plan = opaStates.get(el.id);
      // Light that already went through this OPA and comes back to it would
      // amplify itself again in a loop: it is refused, and the readout says so.
      if (path.includes(el.id)) {
        if (!specimenProbe && plan) plan.loopInput = true;
        return [];
      }
      // Planning passes (see traceScene): record what arrives; once this OPA
      // has a plan from the previous pass, also emit its outputs, so the next
      // stage of a cascade sees them and can be planned in turn.
      if (specimenProbe) recordProbeBeam(s, ray, hit);
      if (!plan) return [];
      // Outputs leave along the body axis; a sampled beam keeps its samples'
      // order across the output diameter, a single ray leaves on the port axis.
      const launch = (role, fields) => {
        const local = opaPortLocal(role, el.params);
        const sampled = Number.isInteger(ray.sample) && ray.sampleCount > 1;
        const offset = data.outputBeamMm > 0 && sampled ? data.outputBeamMm * (ray.sample / (ray.sampleCount - 1) - 0.5) : 0;
        return [{ d: axis, origin: toWorld(el, local.x, local.y + offset), ...fields }];
      };
      // Light the probe pass did not see here -- above all what an upstream
      // OPA generated, which the probe pass does not trace -- was not part
      // of the plan. It passes through unchanged and the readout says why.
      const whole = probeBeamKey(ray), arrived = (plan.seen?.[k === 'opaseed' ? 'seed' : 'pump'] || []).filter(beam => wholeKey(beam) === whole);
      const key = ownArrival(ray, arrived)?.key ?? whole;
      if (!specimenProbe && !arrived.length) plan.unplannedInput = true;
      // A pump ray is converted only as the planned pump; anything else at the
      // pump port passes through.
      const planned = k === 'opaseed' || plan.pumpRecord?.key === key;
      // The seed itself is not split or converted: it continues unchanged.
      // Tagged children leave from their port; an untagged single child would
      // be continued from the input face instead (the tracer's shortcut).
      // Every output carries this element in its parametric path, so none of
      // it can come back and be amplified by the same element again.
      const throughHere = [...path, el.id];
      // An amplified seed does not leave on its own: it is part of the one
      // signal beam the pump's rays launch below, which carries its watts as
      // well as the gain's. A seed that is not amplified passes through.
      if (k === 'opaseed') {
        const mine = plan.seeds.find(seed => seed.key === key);
        if (mine?.state === 'amplifying' && mine.output && plan.pumpRecord) return [];
        return launch('signal', { tag: 'opaSeed', parametricPath: throughHere });
      }
      if (!planned) return data.outputPump ? launch('pump', { tag: 'opaPump', parametricPath: throughHere }) : [];
      const out = [];
      if (data.outputPump && plan.pumpScale > 0) out.push(...launch('pump', { tag: 'opaPump', intensity: ray.intensity * plan.pumpScale, parametricPath: throughHere }));
      const pumpRecord = plan.pumpRecord;
      const pumpSourceW = wattsPerPower(ray);
      const share = pumpRecord?.power > 0 && Number.isFinite(ray.power) ? ray.power / pumpRecord.power : 0;
      if (!(share > 0) || !(pumpSourceW > 0) || !(ray.power > 0)) return out;
      // Both pulses as they arrive here, stretched or compressed on the way.
      const pumpPulse = ray.pulse && plan.pumpPulse ? { ...ray.pulse, pulseWidthFs: plan.pumpPulse.pulseWidthFs } : ray.pulse;
      for (const seed of plan.seeds) {
        if (seed.state !== 'amplifying' || !seed.record) continue;
        const seedAtPort = { ...seed.record, pulse: seed.arrivingPulse || seed.record.pulse };
        const pumpOpl = pathAsBeam(ray, pumpRecord), overlap = mixOverlap({ opl: pumpOpl, pulse: pumpPulse }, seedAtPort);
        // Generated light: new watts taken from the pump, so it stays a child
        // of the pump ray and counts against the pump laser's power.
        const seedBeam = plan.seen.seed.find(beam => beam.key === seed.key) || seed.record, pair = mixedIdentity(ownArrival(ray, arrived) || ray, seedBeam);
        const generated = (wave, powerW, kind) => {
          const power = share * powerW / pumpSourceW;
          // A signal that keeps the seed's phase arrives where its light sits
          // in the chirped seed: the seed's nearest pulse plus the group delay
          // of the amplified wavelengths.
          const kept = kind === 'opaSignal' && seed.phaseKept;
          const seedArrivalNs = Number.isFinite(overlap.offsetNs)
            ? pumpOpl / C_MM_PER_NS + (Number(pumpPulse?.phaseNs) || 0) - overlap.offsetNs : overlap.centerNs;
          const centerNs = kept && Number.isFinite(seedArrivalNs) ? seedArrivalNs + (seed.signalDelayFs || 0) * 1e-6 : overlap.centerNs;
          const mixed = mixPulse(pumpPulse, seedAtPort.pulse, {
            crystalId: el.id, kind, wl: wave.wl, bandwidthNm: wave.bw || 0,
            centerNs, oplMm: ray.opl, repRateMHz: overlap.repRateMHz,
            partnerPulseOffset: overlap.partnerPulseOffset, periodNs: overlap.periodNs,
          });
          // A seeded signal carries the seed's spectral phase: a stretched seed
          // comes out stretched, ready for a compressor (opa.js). The idler's
          // phase is the conjugate one, which is not modelled.
          const keepsPhase = kept && mixed
            ? chirpedSignalPulse(mixed, seed.signal, seed.chirp.gddFs2, seed.amplifiedProfile) : null;
          // Below a gain of 1000 the output is seed and gain together, and its
          // pulse is the gain's estimate: a caveat every reading downstream shows.
          const together = kind === 'opaSignal' && seed.output && seed.seedW > (seed.seedW + seed.gainW) / MIN_PHASE_KEPT_GAIN;
          const pulse = keepsPhase || mixed;
          return {
            wl: wave.wl, bw: wave.bw || 0, spec: wave.spec || null, tag: kind,
            intensity: ray.intensity * power / ray.power, power,
            // Its offset makes up for each ray's own way, so it is told by its two beams.
            photons: { ...generatedPhotons(ray, { originId: ray.originId, sourceId: ray.sourceId, pulse }, el.id, kind), pair },
            // A small fraction of a strong pump is still a real beam: held to
            // the weak-ray floor, like a band an AOTF selects, not culled.
            keepWeak: true,
            pulse,
            // Made from the pump and the seed together, it carries both
            // histories: it can go back into neither's earlier stages.
            parametricPath: unionPath(throughHere, seed.record.parametricPath),
            gdd: 0,
            groupDelayDifferenceFs: 0,
            ...(together ? { approximation: OPA_OUTPUT_TOGETHER } : {}),
            phaseValid: false,
            phaseIssue: 'OPA output: optical phase relative to the inputs is not modelled',
          };
        };
        // The signal beam: the seed with the gain added, one beam (the seed's
        // own rays stopped at the seed port above). When no one spectrum can
        // hold both (opa.js, signalOutput), the seed passed through and the
        // gain leaves as a beam of its own.
        if (seed.gainW > 0 && seed.output) out.push(...launch('signal', generated(seed.output, seed.seedW + seed.gainW, 'opaSignal')));
        else if (seed.gainW > 0 && seed.signal) out.push(...launch('signal', generated(seed.signal, seed.gainW, 'opaSignal')));
        if (data.outputIdler && seed.idlerW > 0 && seed.idler) out.push(...launch('idler', generated(seed.idler, seed.idlerW, 'opaIdler')));
      }
      return out;
    }
    case 'opoin': {
      // The integrated OPO's rear aperture. Accepted pump light is converted
      // by the same model as the crystal's OPO mode and leaves the front
      // ports along the body axis; everything else stays inside the box.
      const el = s.el;
      const elementId = el?.id || null;
      if (!el) return [];
      const axis = rotPt(1, 0, el.rot || 0);
      const cosine = Math.max(-1, Math.min(1, dot(d, axis)));
      const angleDeg = Math.acos(cosine) / D2R;
      const tuningNote = data.tuning && Number.isInteger(data.tuning.index)
        ? { index: data.tuning.index, count: data.tuning.count } : null;
      const firstState = state => {
        if (!companionMode && elementId && !opoStates.has(elementId)) opoStates.set(elementId, { ...state, tuning: tuningNote });
      };
      if (!(angleDeg <= OPO_ACCEPTANCE_DEG + 1e-9)) {
        firstState({ state: 'rejected', angleDeg });
        return [];
      }
      const tuning = data.tuning || {};
      if (!Number.isFinite(tuning.signalWl)) {
        firstState({ state: 'noProgram' });
        return [];
      }
      const efficiency = Math.min(MAX_OPO_DEPLETION, Math.max(0, Number(data.opoDepletion) || 0));
      // Whatever pump arrives is the pump: the window is centred on it.
      recordOpoArrival(s, ray, hit);
      const pumpNm = opoPumpOf(ray, elementId)?.centerNm ?? ray.wl;
      const result = opoConversion(ray, { ...data, pumpWl: pumpNm, pumpAcceptanceNm: 0, signalWl: tuning.signalWl }, elementId, efficiency);
      // The shared helper records converting and invalid readings; the step
      // being played is the element's to add.
      if (elementId && (result.state === 'converting' || result.state === 'invalid') && opoStates.has(elementId)) {
        Object.assign(opoStates.get(elementId), { tuning: tuningNote, pumpNm });
      }
      if (result.state === 'badParams') firstState({ state: 'badParams' });
      if (result.state !== 'converting' || !(efficiency > 0)) return [];
      // Each output leaves as a beam of its own set diameter, whatever the
      // pump's width. A sized pump beam's samples keep their places across it:
      // sample i of K leaves at i/(K-1) of the output diameter, so the output
      // is drawn as one beam and a clipped pump loses the samples it lost.
      // A single-ray pump is spread over OPO_OUTPUT_SAMPLES rays sharing its
      // power. The outputs take no path inside the box: their timing is
      // referenced to the pump's arrival at the aperture, not to a cavity.
      const launch = (output, portRole) => {
        const local = opoPortLocal(portRole, data);
        const diameter = portRole === 'idler' ? data.idlerBeamMm : data.signalBeamMm;
        const at = offset => toWorld(el, local.x, local.y + offset);
        const sampled = Number.isInteger(ray.sample) && ray.sampleCount > 1;
        if (!(diameter > 0)) return [{ d: axis, origin: at(0), ...output.ray }];
        if (sampled) {
          return [{ d: axis, origin: at(diameter * (ray.sample / (ray.sampleCount - 1) - 0.5)), ...output.ray }];
        }
        // Each spatial sample keeps the converted ray's tracing intensity --
        // the quantity continuation cutoffs read -- and carries an equal share
        // of its power, as a sized source's samples do. The pump's incoming
        // attenuation is kept in that power.
        const n = OPO_OUTPUT_SAMPLES;
        const pumpPower = Number.isFinite(ray.power) ? ray.power : ray.intensity;
        const converted = ray.intensity > 0 ? pumpPower * output.ray.intensity / ray.intensity : 0;
        return Array.from({ length: n }, (_, i) => ({
          d: axis, origin: at(diameter * (i / (n - 1) - 0.5)), ...output.ray,
          power: converted / n,
          sample: i, sampleCount: n, sampleGrid: 'even',
        }));
      };
      // At degeneracy signal and idler share a wavelength and leave together
      // through the signal port, whatever the idler toggle says.
      if (result.waves.degenerate) return result.outputs.flatMap(output => launch(output, 'signal'));
      return result.outputs
        .filter(output => output.role !== 'idler' || data.outputIdler)
        .flatMap(output => launch(output, output.role === 'idler' ? 'idler' : 'signal'));
    }
    case 'transmit': {
      const efficiency = data.convert === 'opo'
        ? Math.min(MAX_OPO_DEPLETION, Math.max(0, Number(data.opoDepletion ?? data.efficiency) || 0))
        : data.convert && data.convert !== 'none'
        ? clampConversion(data.efficiency ?? 1)
        : Math.min(1, Math.max(0, data.efficiency ?? 1));
      // The probe pass records which colours reach a mixing crystal, so the
      // real pass afterwards knows what there is to mix with. Conversion still
      // happens on that pass, so a harmonic made upstream is available as a
      // colour further downstream.
      if (specimenProbe && MIX_CONVERTS.has(data.convert)) recordProbeBeam(s, ray, hit);
      if (data.convert === 'opo') {
        // Optical parametric oscillation (see parametric.js for the model).
        const pass = () => [{ d }];
        recordOpoArrival(s, ray, hit);
        const result = opoConversion(ray, data, s.el?.id || null, efficiency);
        // Pump outside the window, and light this crystal already generated,
        // pass straight through regardless of the residual toggle.
        if (result.state === 'reconverted' || result.state === 'outOfWindow') return pass();
        if (result.state !== 'converting' || !(efficiency > 0)) return data.transmitPump ? pass() : [];
        const out = result.outputs.map(output => ({ d, ...output.ray }));
        if (data.transmitPump && efficiency < 0.999) out.push({ d, intensity: ray.intensity * (1 - efficiency), tag: 'p' });
        return out;
      }
      // Every converting mode states its output spectrum explicitly. A child
      // that sets neither bw nor spec inherits the parent's, and that spectrum
      // -- not wl -- is what dichroics and detectors act on: harmonics of any
      // pulsed or broadband pump used to keep the pump's, so SHG of a 1064 nm
      // pulse still read as 1064 nm and no 532 nm light appeared downstream.
      let wl = ray.wl, bw, spec, harmonic = null, matched = null;
      if (HARMONIC_ORDER[data.convert]) {
        harmonic = harmonicLight(ray, HARMONIC_ORDER[data.convert], s.el?.id || null, data.convert);
        // Step P6: with a crystal material, the harmonic is what phase
        // matching leaves of it, out of the s part of the light.
        if (data.convert === 'shg' && hasPhaseMatching(data.material)) {
          matched = matchedHarmonic(s, ray, d, data, harmonic);
          noteMatching(s, ray, matched, sShareOf(switchedStates(ray)));
          if (!matched.issue) harmonic = { ...harmonic, ...matched.fields, ...('pulse' in harmonic ? { pulse: matched.pulse } : {}) };
        }
        ({ wl, bw, spec } = harmonic);
      } else if (data.convert === 'custom' || data.convert === 'cars') {
        wl = data.outWl; bw = 0; spec = null; // one fixed output line, whatever the pump's width
      } else if (data.convert === 'sc') {
        // A bulk continuum: estimated from the pump and the medium, or an
        // authored band. The estimate covers pulsed pumps at wavelengths the
        // medium has published spectra for; anything else needs a manual band.
        const crystalId = s.el?.id || null;
        let band;
        if (data.scRange === 'manual') {
          const lo = Number(data.scMinNm ?? 430), hi = Number(data.scMaxNm ?? 870);
          band = { state: 'manual', minNm: Math.min(lo, hi), maxNm: Math.max(lo, hi) };
        } else if (!ray.pulse) {
          if (!companionMode && crystalId && !supercontinuumStates.has(crystalId)) supercontinuumStates.set(crystalId, { state: 'cw' });
          return data.transmitPump ? [{ d }] : [];
        } else {
          band = { pumpNm: ray.wl, medium: data.scMedium, ...supercontinuumRange(ray.wl, data.scMedium) };
          if (band.state !== 'estimate') {
            if (!companionMode && crystalId && !supercontinuumStates.has(crystalId)) supercontinuumStates.set(crystalId, band);
            return data.transmitPump ? [{ d }] : [];
          }
        }
        if (!companionMode && crystalId) supercontinuumStates.set(crystalId, band);
        wl = (band.minNm + band.maxNm) / 2; bw = band.maxNm - band.minNm; spec = flatSpectrum(band.minNm, band.maxNm);
      }
      // A crystal with a non-zero chi(2) does not choose between doubling and
      // mixing: it does both. Each beam's second harmonic is drawn whatever
      // else is present, and any second colour at the crystal is mixed with it
      // when the two arrive together.
      const mixed = data.convert === 'shg' && (!specimenProbe || planningEmission) ? mixingOutputs(s, ray, d, data, hit) : null;
      const takenByMixing = mixed ? mixed.converted : 0;
      // The share of the light that is doubled. A switching modulator's two
      // states double by their own s parts: a pulse train carries that as a
      // gate, continuous light as its average.
      let doubled = efficiency, polarized = {};
      if (matched) {
        const states = switchedStates(ray), gated = Boolean(ray.polMod && harmonic.pulse);
        const share = gated ? 1 : states.reduce((sum, { part, weight, own }) => sum + part * weight * own ** 2, 0);
        doubled = matched.issue ? 0 : efficiency * matched.factor * share;
        polarized = { stokes: linearStokes(0), pol: 0, polMod: null, stateSpread: 0,
          ...(gated ? { pulse: withGate(harmonic.pulse, stateGate(ray.polMod, ...states.map(({ own }) => own ** 2))) } : {}) };
      }
      const conv = { ...(harmonic || {}), d, wl, intensity: ray.intensity * doubled, ...polarized };
      if (harmonic) {
        // Where nothing is mixed, one pulse makes one pulse (nextPulseRoute).
        if (!mixed) conv.harmonicOrder = HARMONIC_ORDER[data.convert];
        conv.photons = photonsFrom({ pulse: harmonic.pulse || ray.pulse, originId: ray.originId, sourceId: ray.sourceId }, [ray, HARMONIC_ORDER[data.convert]]);
      } else {
        // One output whichever port name it leaves by: that depends on whether
        // the pump passes beside it.
        conv.photons = generatedPhotons(ray, conv.pulse ? { ...ray, pulse: conv.pulse } : ray, s.el?.id, data.convert);
      }
      if (bw !== undefined) conv.bw = bw;
      if (spec !== undefined) conv.spec = spec;
      // A continuum generated here is a pulse of its own: a new, flat band and
      // a spectral phase nobody knows. It carries a record that says so --
      // timed to the pump, as the OPO's outputs are -- instead of the pump's,
      // whose bandwidth and duration describe different light.
      if (data.convert === 'sc' && ray.pulse && spec?.kind === 'flat') {
        const [lo, hi] = spectrumSupport(spec);
        const trainId = ray.pulse.sourceId || '';
        conv.pulse = {
          ...ray.pulse,
          sourceId: `${trainId}›${s.el?.id || 'crystal'}:sc`,
          syncSourceId: ray.pulse.syncSourceId || trainId,
          centerWavelengthNm: wl, bandwidthNm: bw,
          spectrumKind: 'flat', spectrumLoNm: lo, spectrumHiNm: hi,
          transformLimited: false, transformLimitFs: null, spectralPhase: 'unknown', durationUnknown: true,
          field: null, fieldIssue: null, spectrumReshaped: false,
        };
      }
      // A gate that cuts a long pulse can pass another share of the shorter pulse
      // made from it. The beam gives what its light carries, and no more of what
      // the gate let through than the crystal's efficiency.
      const gated = Boolean(conv.pulse?.gates?.length), passes = gated ? averageGateTransmission(ray.pulse) : 1;
      const kept = gated ? averageGateTransmission(conv.pulse) : 1;
      if (kept > passes) conv.intensity *= passes / kept;
      const given = passes > 0 ? doubled * Math.min(1, kept / passes) : doubled;   // of nothing, where all is rejected
      if (matched) {
        // Each state of a switching modulator loses by its own s part, twice for
        // the harmonic. An edge inside a long pulse leaves the shorter harmonic
        // another share than the pump: together the states give what the harmonic
        // carries, no state more than its s part, and the harmonic carries no more
        // than they give. (Mixing is left only to states with one s part.)
        const states = switchedStates(ray), sum = of => states.reduce((total, state) => total + state.part * state.weight * of(state), 0);
        const square = sum(({ own }) => own ** 2), share = sum(({ own }) => own);
        const lostBy = ({ own }) => Math.min(own, square > 0 ? given * own ** 2 / square : 0);
        const yielded = ray.polMod ? sum(lostBy) : given;
        if (yielded < given) conv.intensity *= yielded / given;
        const taken = yielded + takenByMixing, out = conv.intensity > 0 ? [{ ...conv, tag: 'c' }] : [];
        if (!data.transmitPump || !(1 - taken > 1e-12)) return [...out, ...(mixed?.rays || [])];
        // What is left has lost it from its s part only.
        const averaged = taken > 0 && (mixed?.averaged || (gated && !ray.polMod)) ? appendCaveat(ray, MIXING_AVERAGED_NOTE) : {};
        const m = ray.polMod;
        if (!m) {
          const left = withoutOrdinary(ray.stokes, taken);
          return [...out, ...(mixed?.rays || []), { d, intensity: ray.intensity * (1 - taken), tag: 'p', stokes: left, pol: legacyPolarization(left), ...averaged }];
        }
        const [high, low] = states.map(state => {
          const lost = Math.min(state.own, lostBy(state) + (share > 0 ? takenByMixing * state.own / share : 0));
          return { left: 1 - lost, stokes: withoutOrdinary(state.stokes, lost), w: state.part * state.weight * (1 - lost) };
        });
        const mean = high.w + low.w, left = averagedStokes([high, low]);
        const switched = { ...m, stokesHigh: high.stokes, stokesLow: low.stokes };
        return [...out, ...(mixed?.rays || []), { d, tag: 'p', stokes: left, pol: legacyPolarization(left), ...averaged,
          ...(ray.pulse ? { polMod: switched, pulse: withGate(ray.pulse, stateGate(m, high.left, low.left)) }
            : { intensity: ray.intensity * mean, polMod: mean > 0 ? { ...switched, weightHigh: (m.weightHigh ?? 1) * high.left / mean, weightLow: (m.weightLow ?? 1) * low.left / mean } : switched }) }];
      }
      // samples can co-transmit the excitation beam alongside the converted signal
      if (data.transmitExc && wl !== ray.wl) {
        conv.tag = 'c';
        const transmission = Math.min(1, Math.max(0, data.transmission ?? 1));
        return [conv, { d, intensity: ray.intensity * (1 - efficiency) * transmission, tag: 'x' }];
      }
      const residual = 1 - given - takenByMixing;
      if (data.transmitPump && wl !== ray.wl && residual > (takenByMixing > 0 ? 1e-12 : 0.001)) {
        conv.tag = 'c';
        // The residual is debited by everything this beam actually produced,
        // its own harmonic and its share of the mixing.
        return [conv, ...(mixed?.rays || []), { d, intensity: ray.intensity * residual, tag: 'p', ...(mixed?.averaged || (efficiency > 0 && gated && gatedWidthFs(conv.pulse) !== gatedWidthFs(ray.pulse) && averageThroughGates(ray.pulse).cuts) ? appendCaveat(ray, MIXING_AVERAGED_NOTE) : {}) }];
      }
      return [conv, ...(mixed?.rays || [])];
    }
    default: return [{ d }];
  }
}

// How many rays an integrated OPO spreads a single-ray pump over, per output,
// with equal power weights across the authored diameter.
const OPO_OUTPUT_SAMPLES = 9;

// ---- One pulse behind glass is one OPO pump ----
// Dispersive glass cuts a pulse into wavelength samples of no width. Converted
// one by one they are pumps of their own: most fall outside the acceptance,
// and each has the duration the laser emitted. Where the light is positively
// known to be one pulse, it is read as one (docs/physics/opo-pump.md):
//   centre and width   those of the arriving band;
//   duration           what a detector standing at the crystal reads;
//   output             launched by the ray nearest the centre, with the power
//                      of the colours beside it.
// Known means one laser's own pulse, or the harmonic a crystal made of it, by
// one route, once, and alone at its wavelengths. Everything else, and anything
// not foreseen here, converts ray by ray.
const LASER_TYPES = new Set(['pulsedlaser', 'sclaser']);
const isOpoSurface = s => s.kind === 'opoin' || (s.kind === 'transmit' && s.data.convert === 'opo');
// Optics that pass a pulse on as one pulse. An element that sends colours or
// orders different ways, gates, generates, relaunches or scatters is not here.
const PULSE_ROUTE_KINDS = new Set(['refract', 'lens', 'mirror', 'cmirror', 'conicmirror', 'filter', 'dichroic',
  'split', 'wp', 'retarder', 'polarizer', 'pbs', 'isolator', 'faraday', 'gdd', 'attenuate']);
// Which surface it is: an element can hold two of one kind (the lenses of a
// telescope, the facets of a scanner), while the pieces of a parabola are one.
const routeSurfaceKey = surface => (surface.data.parab ? surfaceInteractionKey(surface) : surface.id);
// What a ray met there, for the arrivals of a beam (arrival-split.js): the surface, and which
// part of it where one surface delays its parts differently.
function metAt({ surface, u }) {
  const { profile } = surface.data, region = surface.kind === 'phaseplate' && (profile === 'step' || profile === 'bar') ? `=${phasePlateOpdFraction(profile, u)}` : '';
  return `${routeSurfaceKey(surface)}${region}`;
}
// The surfaces a laser's pulse has met, and on which side it left each: null
// from the first one that is not on the list or that switches from pulse to
// pulse, and for all other light.
function nextPulseRoute(r, c, surface, normal) {
  const harmonic = surface.kind === 'transmit' && c.harmonicOrder > 1;
  if (!r.pulseRoute || !normal || !(harmonic || PULSE_ROUTE_KINDS.has(surface.kind)) || surface.data.specimen || surface.data.switching) return null;
  const side = dot(c.d, normal) * (r.dx * normal.x + r.dy * normal.y) < 0 ? 'back' : 'on';
  return { order: r.pulseRoute.order * (harmonic ? c.harmonicOrder : 1), path: `${r.pulseRoute.path}/${routeSurfaceKey(surface)}:${side}` };
}

// OPO element id -> what reaches it, while a trace without a plan collects it.
let opoArrivals = null;
// OPO element id -> ray key -> the pump that ray is a part of.
let opoPumps = new Map();
const opoRayKey = ray => JSON.stringify([ray.originId, ray.pulseRoute.order, ray.pulseRoute.path, ray.sample ?? null, ray.wl]);
const opoPumpOf = (ray, elementId) => (ray.pulseRoute && opoPumps.get(elementId)?.get(opoRayKey(ray))) || null;

function recordOpoArrival(surface, ray, hit) {
  if (companionMode || !opoArrivals || !surface.el) return;
  const id = surface.el.id, cell = sampleCell(ray), { pulse } = ray;
  const span = cell || (ray.spec ? spectrumSupport(ray.spec) : null) || [ray.wl - (ray.bw || 0) / 2, ray.wl + (ray.bw || 0) / 2];
  if (!opoArrivals.has(id)) opoArrivals.set(id, []);
  opoArrivals.get(id).push({
    lo: span[0], hi: span[1], wl: ray.wl, power: ray.power, sample: ray.sample ?? null, originId: ray.originId, pulse,
    key: ray.pulseRoute ? opoRayKey(ray) : null, route: ray.pulseRoute,
    sampled: Boolean(cell), shape: cell ? ray.sliceSpec || null : ray.spec || null, widthNm: pumpWidthNm(ray),
    dispersed: Boolean(cell || ray.gdd || ray.groupDelayDifferenceFs),
    // The route already leaves out mixed, gated and switched light, and what a
    // grating or another OPO made. All of it is asked again.
    plain: Boolean(pulse) && ray.power > 0 && !ray.paidBy && !pulse.gates?.length && !ray.polMod
      && !ray.pulseBorrowed && !ray.parametricPath?.length && !ray.dispersed,
    at: hit.p,
    stokes: ray.stokes, polarizationSpread: ray.polarizationSpread || false, stateSpread: ray.stateSpread || 0,
    approximation: ray.approximation || null,
    hit: detectorSample(ray, surface, hit.u, ray.opl, ray.sig || ''),
  });
}

function planOpoPumps() {
  const plans = new Map();
  for (const [id, arrivals] of opoArrivals) {
    const lights = new Map();
    for (const a of arrivals) {
      if (!a.route) continue;
      const light = `${a.originId}|${a.route.order}`;
      lights.set(light, [...(lights.get(light) || []), a]);
    }
    plans.set(id, new Map([...lights.values()].flatMap(parts => onePump(id, parts, arrivals))));
  }
  return plans;
}

// How far from one another the colours of a pulse may land and still be one
// pump: a glass lens parts them by microns, or by a small share of a wide beam.
const COLOURS_MEET_MM = 0.1, COLOURS_MEET_SHARE = 0.05;
// The plan of one laser's light at one OPO, [ray key, share] for each ray of
// it; empty unless all of it is one pulse.
function onePump(id, parts, arrivals) {
  const { route, pulse, sampled, shape } = parts[0], shapeKey = spectrumKey(shape);
  if (!parts.every(a => a.plain && a.dispersed && a.route.path === route.path
    && a.sampled === sampled && spectrumKey(a.shape) === shapeKey)) return [];
  // Each part of the band once at each place across the beam...
  if (new Set(parts.map(a => a.key)).size < parts.length) return [];
  // ...and no other light where the pulse's spectrum lies.
  const lo = Math.min(...parts.map(a => a.lo)), hi = Math.max(...parts.map(a => a.hi));
  const from = Math.min(lo, pulse.spectrumLoNm ?? lo), to = Math.max(hi, pulse.spectrumHiNm ?? hi);
  if (arrivals.some(a => !parts.includes(a) && a.lo <= to && a.hi >= from)) return [];
  // Its colours still meet: a prism sends them to places of their own.
  const columns = new Map();
  for (const a of parts) columns.set(a.sample, [...(columns.get(a.sample) || []), a]);
  const extent = list => Math.max(...list.map(a => Math.hypot(a.at.x - list[0].at.x, a.at.y - list[0].at.y)));
  const apart = Math.max(COLOURS_MEET_MM, COLOURS_MEET_SHARE * extent([...columns.values()].map(column => column[0])));
  if ([...columns.values()].some(column => extent(column) > apart)) return [];
  const band = sampled ? arrivingBand(parts, lo, hi) : parts.every(a => a.wl === parts[0].wl) ? { centerNm: parts[0].wl, widthNm: parts[0].widthNm } : null;
  const timing = band && arrivingDuration(id, parts);
  if (!timing) return [];
  return [...columns.values()].flatMap(column => {
    const away = a => Math.abs(a.wl - band.centerNm);
    const emitter = column.reduce((best, a) => (away(a) < away(best) ? a : best));
    const gain = column.reduce((sum, a) => sum + a.power, 0) / emitter.power;
    return column.map(a => [a.key, { ...band, ...timing, emits: a === emitter, gain, state: a === emitter ? columnState(column, emitter) : null }]);
  });
}

// The polarization and the caveats of all the colours of a column, for the one
// ray that launches for them: the average state in power, as a band that no
// glass has cut carries it, marked where a Faraday element turned them apart.
function columnState(column, emitter) {
  const notes = [...new Set(column.flatMap(a => (a.approximation || '').split('. ')).filter(Boolean))];
  const state = { approximation: notes.join('. ') || null, replacesApproximation: true };
  if (column.every(a => sameStokes(a.stokes, emitter.stokes))) return state;
  const parts = column.map(a => ({ w: a.power, stokes: a.stokes })), stokes = averagedStokes(parts);
  Object.assign(state, { stokes, pol: legacyPolarization(stokes) });
  if (!column.some(a => a.polarizationSpread)) return state;
  const fell = Math.max(...column.map(a => dop(a.stokes))) - dop(stokes) > FARADAY_DOP_DROP;
  if (fell && !notes.includes(faradaySpreadNote)) state.approximation = [...notes, faradaySpreadNote].join('. ');
  // Each colour's own spread is counted from its own state, and that state
  // from the average: no wavelength is farther from the average than the sum.
  const mean = stokesVector(stokes), from = a => { const v = stokesVector(a.stokes); return Math.hypot(v[1] - mean[1], v[2] - mean[2], v[3] - mean[3]); };
  return { ...state, polarizationSpread: true, stateSpread: Math.max(...column.map(a => from(a) + a.stateSpread)) };
}

// The spectrum the wavelength samples of one pulse were cut from, between the
// ends of what arrives. Null unless they lie side by side and share the power
// as that spectrum does (to 1 - FAN_COVERAGE): a notch, or an optic that
// weakens part of the band, leaves something else.
function arrivingBand(parts, lo, hi) {
  const whole = parts[0].shape || (parts[0].pulse.spectrumKind === 'flat' ? flatSpectrum(lo, hi) : null);
  if (!whole) return null;
  const cells = new Map();
  for (const a of parts) cells.set(a.lo, { lo: a.lo, hi: a.hi, power: a.power + (cells.get(a.lo)?.power || 0) });
  const line = [...cells.values()].sort((a, b) => a.lo - b.lo);
  if (line.some((c, i) => i && Math.abs(c.lo - line[i - 1].hi) > 1e-6)) return null;
  const kept = spectrumPower(whole, lo, hi), total = parts.reduce((sum, a) => sum + a.power, 0);
  const moved = line.reduce((sum, c) => sum + Math.max(0, spectrumPower(whole, c.lo, c.hi) / kept - c.power / total), 0);
  if (!(moved <= 1 - FAN_COVERAGE)) return null;
  // (The slices of a harmonic end a hair inside its profile.)
  if (kept < (1 - 1e-3) * spectrumPower(whole, ...spectrumSupport(whole))) {
    const cut = spectralSlice(whole, lo, hi);
    return cut && { centerNm: cut.wl, widthNm: cut.bw };
  }
  const stats = whole.kind === 'gauss' ? whole : spectrumStats(whole);
  return stats && { centerNm: stats.center, widthNm: stats.fwhm };
}

// What a detector in the crystal's place reads of the pulse's duration.
function arrivingDuration(id, parts) {
  const key = `opo-pump:${id}`;
  detectorHits.set(key, parts.map(a => a.hit));
  try {
    const pulse = detectorReading(key)?.pulse;
    if (!pulse) return null;
    const durationFs = pulse.stretchedPulseWidthFs;
    return durationFs > 0 ? { durationFs, issue: null } : { durationFs: null, issue: pulse.dispersionModel || DISPERSION_UNAVAILABLE.unknownPhase };
  } finally { detectorHits.delete(key); }
}

// The optical parametric conversion both OPO packagings share: the crystal's
// OPO mode and the integrated OPO element. It decides whether this pump
// converts, records the reading, and returns the generated waves with their
// power, spectrum and pulse already worked out; the caller only routes them.
//   state 'reconverted' -- light this element already generated (never
//                          converted twice, or a resonating signal would
//                          re-split on every round trip)
//   state 'badParams'   -- a non-finite or non-positive pump or signal
//   state 'outOfWindow' -- pump centre outside the authored acceptance
//   state 'invalid'     -- a signal at or beyond the pump frequency: no idler
//   state 'converting'  -- outputs: [{ role, ray }] with role 'signal',
//                          'idler' or 'merged', and `ray` a child without `d`;
//                          none for a ray whose share another ray of its
//                          pump launches
function opoConversion(ray, data, elementId, efficiency) {
  if (elementId && Array.isArray(ray.parametricPath) && ray.parametricPath.includes(elementId)) {
    return { state: 'reconverted' };
  }
  // The pulse this ray is a part of, where it is known to be one pump
  // (planOpoPumps); any other ray converts as a pump of its own.
  const pump = opoPumpOf(ray, elementId);
  const pumpNm = pump ? pump.centerNm : ray.wl;
  const pumpWl = Number(data.pumpWl ?? 532);
  const sig = Number(data.signalWl ?? 800);
  if (!(Number.isFinite(pumpWl) && pumpWl > 0 && Number.isFinite(sig) && sig > 0)) return { state: 'badParams' };
  // Phase matching accepts pump light whose centre lies within an authored
  // window; everything else is not converted.
  const acceptance = Math.max(0, Number(data.pumpAcceptanceNm ?? 1));
  // (A centre read from an arriving spectrum is exact to rounding only.)
  if (!(Math.abs(pumpNm - pumpWl) <= acceptance + (pump ? 1e-6 : 0))) return { state: 'outOfWindow' };
  // The cavity holds the signal; the idler follows the pump that arrives.
  const waves = opoWaves({
    pumpWl: pumpNm, pumpFwhmNm: pump ? pump.widthNm : pumpWidthNm(ray), signalWl: sig,
    linewidthMode: data.linewidthMode,
    signalLinewidthCm: data.signalLinewidthCm, idlerLinewidthCm: data.idlerLinewidthCm,
  });
  if (!waves) {
    recordOpo(elementId, { state: 'invalid', signalWl: sig });
    return { state: 'invalid' };
  }
  const phase = { outputPhase: data.outputPhase, durationFactor: data.durationFactor, crystalId: elementId };
  // A set duration is a multiple of the pump's where it reaches the crystal.
  const pumpPulse = pump ? { ...ray.pulse, pulseWidthFs: pump.durationFs ?? ray.pulse.pulseWidthFs, durationUnknown: pump.issue || false } : ray.pulse;
  const pulses = waves.merged
    ? { merged: opoPulse(pumpPulse, waves.merged, { ...phase, role: 'degenerate' }) }
    : {
      signal: opoPulse(pumpPulse, waves.signal, { ...phase, role: 'signal' }),
      idler: opoPulse(pumpPulse, waves.idler, { ...phase, role: 'idler' }),
    };
  recordOpo(elementId, { state: 'converting', efficiency, waves, pulses, signalWl: sig });
  // The ray nearest the band's centre launches for the colours beside it.
  if (pump && !pump.emits) return { state: 'converting', efficiency, waves, pulses, outputs: [] };
  const converted = ray.intensity * (pump ? pump.gain : 1) * efficiency;
  const path = [...(Array.isArray(ray.parametricPath) ? ray.parametricPath : []), elementId].filter(Boolean);
  const gen = (wave, pulse, intensity, tag) => ({
    wl: wave.wl, bw: wave.bw, spec: wave.spec, intensity, tag, pulse,
    parametricPath: path,
    // The pulse's reference plane is where the light is generated. A chirped
    // output leaves carrying the GDD that stretches it to its set duration.
    gdd: pulse?.chirpGddFs2 || 0,
    // Launched for the whole pulse: a beam of its own, with nothing of the
    // wavelength sample that launched it.
    ...(pump ? { ...pump.state, newBeam: true, color: undefined, spectralCount: undefined, groupDelayDifferenceFs: 0 } : {}),
    // New light does not carry the pump's reconstructable CW field.
    phaseValid: false,
    phaseIssue: 'parametric output: optical phase relative to the pump is not modelled',
  });
  // At degeneracy with equal widths, signal and idler are one beam carrying
  // their combined power. Otherwise one signal and one idler photon are
  // created per pump photon; their photon fluxes are equal, so
  // P_s/P_i = nu_s/nu_i = lambda_i/lambda_s. At degeneracy with different
  // widths they stay two coincident beams, each with its own spectrum.
  const outputs = waves.merged
    ? [{ role: 'merged', ray: gen(waves.merged, pulses.merged, converted, 's=i') }]
    : [
      { role: 'signal', ray: gen(waves.signal, pulses.signal, converted * waves.signalShare, 's') },
      { role: 'idler', ray: gen(waves.idler, pulses.idler, converted * (1 - waves.signalShare), 'i') },
    ];
  return { state: 'converting', efficiency, waves, pulses, outputs };
}

// trace all rays of one source; returns finished polylines.
// `couplings` collects light captured by fiber input connectors.
// Whether an element reshapes a pulse's spectrum. A dispersive element fans a
// broadband ray into wavelength samples, so by the time a filter acts, each
// ray may be one sample and the filter shows up only as samples that vanish:
// comparing a ray's spectrum with its parent's cannot see that. What can is
// the element itself -- whether its transmission varies across the band the
// pulse was emitted with. Every spectrally selective interaction goes through
// applyTransmission() below, which asks exactly that of the ray being traced.
// A dichroic far from its edge, or a neutral density filter, transmits the
// band evenly and leaves the pulse's duration alone.
let interactionRay = null;
let interactionReshapesPulse = false;
// What each output port of the element being interacted with does to a
// spectrum, declared by the elements that select by wavelength: `shapeFor`
// gives a child's transmission(wavelength), `keyFor` names the port it leaves
// by, and `edges` are the wavelengths the transmissions step at. It lets the
// pulse's record be kept for the whole train a port carries rather than for
// the one ray that happened to be traced.
let interactionPorts = null;
// The surface normal at the hit being interacted with, for the reflection
// rule (reflectPolarization).
let interactionNormal = null;

// ---- Whose light a pulse record describes ----
// A pulse's record -- its emitted band, the pieces filters left of it, its
// phase -- describes the light a source emitted and what was selected from
// it. Light an element GENERATES (a crystal's harmonic, a specimen's
// emission) often keeps the pump's record: it still times the train, but
// says nothing about the new light's spectrum, and that cannot be read back
// from wavelengths -- a pump broad enough holds its own second harmonic's
// band, and a conversion can land on the pump's own wavelength.
//
// So the question is answered the safe way round. A ray is `pulseDescribed`
// only while that is positively known:
//
//   it starts true on a ray a pulsed source emits;
//   it stays true through an element on the list below, which only select
//     from, fan out, or copy what arrives, and through any element that
//     passes the light on without touching its wavelength or spectrum;
//   it becomes true again on a child that brings a record of its own for
//     its light (a continuum's, an OPO's, a mixing product's), told by the
//     record's identity and not by its mere presence -- an AOM's or a
//     chopper's copy is the same record;
//   anything else leaves it false, and so does any ray rebuilt without it
//     (a fibre's relaunch).
//
// Where it is false, the whole-train record below is not applied, and the
// light is handled exactly as it was before that existed. Only the new
// record depends on the flag; nothing that was already there is gated by
// it, so a ray that loses the flag loses a refinement and nothing else. An
// element or a path nobody thought of therefore costs a missing refinement,
// never an invented number.
const SPECTRUM_SELECTING_KINDS = new Set([
  'refract', 'metalens', 'grating', 'shaper', 'aod', 'aom', 'filter', 'dichroic', 'aotf', 'etalon', 'uniaxial',
]);
const pulseIdentity = pulse => (pulse ? [pulse.sourceId, pulse.centerWavelengthNm, pulse.bandwidthNm,
  pulse.spectrumKind, pulse.spectrumLoNm, pulse.spectrumHiNm].join('|') : '');
function childPulseDescribed(r, c, kind) {
  const pulse = 'pulse' in c ? c.pulse : r.pulse;
  if (!pulse) return false;
  if ('pulse' in c && pulseIdentity(c.pulse) !== pulseIdentity(r.pulse)) return true;
  if (r.pulseDescribed !== true) return false;
  if (SPECTRUM_SELECTING_KINDS.has(kind)) return true;
  // Elsewhere, only light passed on as it came: no new wavelength, band,
  // spectrum or source.
  return !('wl' in c) && !('bw' in c) && !('spec' in c) && !('sourceId' in c);
}

// Whether a child is light an element generated that still carries the record
// of the pulse that made it: told by the element, never by wavelengths, since
// a crystal's fixed line can land inside the pump's own band. Unlike
// `pulseDescribed`, which any unknown step clears, it stays false for light
// whose record is still its own (a fiber's relaunch) and follows generated
// light through everything after, a fiber included.
const generatesLight = ({ kind, data }) => kind === 'specimen' || kind === 'fluor'
  || (kind === 'transmit' && Boolean(data?.convert) && data.convert !== 'none');
function childPulseBorrowed(r, c, surface) {
  if ('pulse' in c && pulseIdentity(c.pulse) !== pulseIdentity(r.pulse)) return false;
  return r.pulseBorrowed === true || (generatesLight(surface) && ('wl' in c || 'sourceId' in c));
}

// A pulse's recorded spectrum after a port's transmission has acted on all of
// it: every piece is cut at the port's edges and reshaped, keeping the power
// each part holds. Returns null when the transmission is uniform over the
// record (nothing to re-record), and an empty list when nothing is left.
function reshapedPulsePieces(pulse, shape, edges = []) {
  const band = pulseBand(pulse);
  const recorded = (pulse?.filteredPieces || []).filter(p => p?.spec && p.hi > p.lo && p.power > 0);
  const base = recorded.length ? recorded
    : band ? [{ spec: band, lo: spectrumSupport(band)[0], hi: spectrumSupport(band)[1], power: 1 }] : null;
  if (!base) return null;
  const at = wl => Math.max(0, Math.min(1, Number(shape(wl)) || 0));
  const cuts = [...new Set(edges.filter(Number.isFinite))].sort((a, b) => a - b);
  let low = Infinity, high = -Infinity;
  const out = [];
  for (const piece of base) {
    const bounds = [piece.lo, ...cuts.filter(e => e > piece.lo && e < piece.hi), piece.hi];
    const parts = [];
    let whole = 0;
    for (let j = 0; j + 1 < bounds.length; j++) {
      const a = bounds[j], b = bounds[j + 1];
      if (!(b > a)) continue;
      const n = gridFor(b - a, profileStep(piece.spec), 65);
      const eps = (b - a) * 1e-9;
      const incoming = [], kept = [];
      for (let i = 0; i < n; i++) {
        const wl = a + (b - a) * i / (n - 1);
        const w = Math.max(0, spectrumWeight(piece.spec, wl));
        // Judged just inside the part, so a step on its edge is not sampled.
        const t = at(Math.min(b - eps, Math.max(a + eps, wl)));
        low = Math.min(low, t); high = Math.max(high, t);
        incoming.push(w); kept.push(w * t);
      }
      const area = values => values.reduce((sum, v, i) => sum + v * (i === 0 || i === n - 1 ? 0.5 : 1), 0) * (b - a) / (n - 1);
      whole += area(incoming);
      parts.push({ a, b, kept, area: area(kept) });
    }
    if (!(whole > 0)) continue;
    for (const part of parts) {
      const peak = Math.max(...part.kept);
      if (!(part.area > 0) || !(peak > 0)) continue;
      out.push({
        spec: { kind: 'sampled', lo: part.a, hi: part.b, w: part.kept.map(v => v / peak) },
        lo: part.a, hi: part.b, power: piece.power * part.area / whole,
      });
    }
  }
  if (high - low <= 1e-9 && low > 0) return null;
  return out;
}
function pulseBand(pulse) {
  if (!pulse) return null;
  if (pulse.spectrumKind === 'flat' && Number.isFinite(pulse.spectrumLoNm) && Number.isFinite(pulse.spectrumHiNm)
    && pulse.spectrumHiNm > pulse.spectrumLoNm) {
    return flatSpectrum(pulse.spectrumLoNm, pulse.spectrumHiNm);
  }
  const bw = Number(pulse.bandwidthNm), center = Number(pulse.centerWavelengthNm);
  return bw > 0 && center > 0 ? gaussianSpectrum(center, bw) : null;
}
// The piece of a pulse's spectrum one ray (or detector hit) carries, for the
// filtered-duration model: its own spectrum when it has a bandwidth, or --
// for a wavelength sample of a fanned-out band -- the band it was cut from,
// restricted to its slice. That band is the spectrum the last filter left
// when the slice was cut after it, and the emitted band otherwise; the slice
// itself is drawn flat, but the light in it keeps the band's shape.
function pulseSpectrumPiece(ray, pulse, power = 1) {
  if (ray.bw > 0 && ray.spec && ray.spec.kind !== 'lines') {
    const [lo, hi] = spectrumSupport(ray.spec);
    return hi > lo ? { spec: ray.spec, lo, hi, power } : null;
  }
  const cell = sampleCell(ray);
  if (!cell) return null;
  const parent = (pulse?.filteredPieces || []).find(p => p.lo <= cell[0] + 1e-9 && p.hi >= cell[1] - 1e-9);
  // A slice that carries a profile of its own is timed by it: the band it was
  // cut from, or what an AOTF channel made of the light inside the slice. The
  // pulse's record keeps one spectrum per piece and cannot hold the second.
  // Only for light inside the band the pulse was emitted with, though: a
  // harmonic a crystal generated still carries the pump's record, whose phase
  // is not this light's, and a profile to time must not make it look timed.
  const region = ray.sliceSpec ? pulseBandRegion(pulse) : null;
  const own = region && rayWithinPulseBand(ray, region) ? ray.sliceSpec : null;
  const spec = own || parent?.spec || pulseBand(pulse) || flatSpectrum(cell[0], cell[1]);
  const lo = Math.max(cell[0], parent?.lo ?? -Infinity), hi = Math.min(cell[1], parent?.hi ?? Infinity);
  return hi > lo ? { spec, lo, hi, power } : null;
}
// Where the pulse's emitted band carries at least 1 % of its peak weight.
// It is asked for at every filter and detector a pulse meets and depends
// only on the band, a flat or Gaussian profile, so it is computed once per
// band and trace. Callers only read the region.
const BAND_GRID = 257;
let pulseBandRegionCache = new Map();
function pulseBandRegion(pulse) {
  const band = pulseBand(pulse);
  if (!band) return null;
  const key = [band.kind, band.center, band.fwhm, band.lo, band.hi].join('|');
  if (!pulseBandRegionCache.has(key)) pulseBandRegionCache.set(key, bandRegion(band));
  return pulseBandRegionCache.get(key);
}
function bandRegion(band) {
  const [lo, hi] = spectrumSupport(band);
  const weights = Array.from({ length: BAND_GRID }, (_, i) => spectrumWeight(band, lo + (hi - lo) * i / (BAND_GRID - 1)));
  const peak = Math.max(...weights);
  const kept = weights.map((w, i) => (w >= 0.01 * peak ? i : -1)).filter(i => i >= 0);
  if (!kept.length) return null;
  const at = i => lo + (hi - lo) * i / (BAND_GRID - 1);
  return { band, lo: at(kept[0]), hi: at(kept.at(-1)), points: kept.map(at) };
}
// Whether one interaction reshapes the band. Box filters -- bandpass,
// longpass, shortpass, notch -- name their edges, and an edge inside the band
// is decisive whatever a sample grid would have seen: a 1 nm passband lying
// between two sample points is still a 1 nm slice. For smooth transmissions
// (etalon, AOTF) the band is sampled, and two backstops catch what the samples
// miss: the ray's own wavelength or cell transmitting differently from the
// sampled value, and applyTransmission() integrating to a different fraction.
// Uniform attenuation passes all three and leaves the duration alone.
function sampledBandTransmission(region, transmissionFn) {
  let tMin = Infinity, tMax = -Infinity;
  for (const wl of region.points) {
    const t = Math.max(0, Math.min(1, Number(transmissionFn(wl)) || 0));
    tMin = Math.min(tMin, t); tMax = Math.max(tMax, t);
  }
  return { tMin, tMax };
}
// Light a specimen or crystal generated at a new colour can still carry the
// pump's pulse record. That record's band then says nothing about this
// light's spectrum, so it is not used to judge a filter acting on it.
function rayWithinPulseBand(ray, region) {
  const lo = Math.min(...[ray.wl - (ray.bw || 0) / 2, ray.spectralLo, ray.fanLo].filter(Number.isFinite));
  const hi = Math.max(...[ray.wl + (ray.bw || 0) / 2, ray.spectralHi, ray.fanHi].filter(Number.isFinite));
  return hi >= region.lo && lo <= region.hi;
}
function notePulseSelection(transmissionFn, edges = []) {
  const pulse = interactionRay?.pulse;
  if (!pulse || pulse.spectrumReshaped || interactionReshapesPulse) return null;
  const region = pulseBandRegion(pulse);
  if (!region || !rayWithinPulseBand(interactionRay, region)) return null;
  if (edges.some(e => Number.isFinite(e) && e > region.lo && e < region.hi)) {
    interactionReshapesPulse = true;
    return null;
  }
  const { tMin, tMax } = sampledBandTransmission(region, transmissionFn);
  if (!(tMax - tMin <= 0.01)) { interactionReshapesPulse = true; return null; }
  const uniform = (tMin + tMax) / 2;
  const ray = interactionRay;
  const own = [ray.wl, ray.spectralLo, ray.spectralHi].filter(Number.isFinite);
  if (own.some(wl => Math.abs(Math.max(0, Math.min(1, Number(transmissionFn(wl)) || 0)) - uniform) > 0.01)) {
    interactionReshapesPulse = true;
    return null;
  }
  return uniform;
}
// A dichroic's or notch's piece of a profile, under the same floor.
const spectrumSlice = (spec, lo, hi) => spectralSlice(spec, lo, hi, interactionRay?.retainWeak ? { block: WEAK_LIGHT_FLOOR } : {});
function applyTransmission(spec, centerWl, transmissionFn, edges = null, options = {}) {
  const uniform = notePulseSelection(transmissionFn);
  // Faint light the tracer keeps on purpose (an isolator's leak, a
  // polarizer's output) stops only below WEAK_LIGHT_FLOOR of what arrives.
  const block = interactionRay?.retainWeak ? WEAK_LIGHT_FLOOR : undefined;
  const result = applySpectralTransmission(spec, centerWl, transmissionFn, edges, { ...(block ? { block } : {}), ...options });
  // The integration runs on a finer grid than the band sample: a passband it
  // finds, where the samples saw none, is a reshaping they missed.
  if (Number.isFinite(uniform) && Math.abs((result?.fraction ?? 0) - uniform) > 0.01) interactionReshapesPulse = true;
  return result;
}

// Whether the wavelength cells of a fanned-out pulse that reach a detector
// still carry the band it was emitted with. Measured as the share of the
// emitted spectral weight inside the arriving cells, which must be 95 % or
// more: the faint outermost samples of a Gaussian (about 2.4 % of the weight)
// can still be dropped on the tracer's own account, when its weak-branch
// budget runs out, while an aperture catching part of a prism fan
// removes a fifth or more. Light that was never fanned out carries no cells,
// and a uniformly clipped broadband beam keeps its whole band, so both pass.
// This is a bounded guard: it sees samples that miss entirely, not a sample
// clipped partly more than its neighbours.
export const FAN_COVERAGE = 0.95;
function fannedBandCovered(pulse, hits) {
  const cellOf = h => (Number.isFinite(h.fanLo) && Number.isFinite(h.fanHi) ? [h.fanLo, h.fanHi]
    : Number.isFinite(h.spectralLo) && Number.isFinite(h.spectralHi) ? [h.spectralLo, h.spectralHi] : null);
  const region = pulseBandRegion(pulse);
  if (!region) return true;
  const band = region.band;
  // Only arrivals the pulse record describes: converted light is left out.
  const cells = hits.filter(h => rayWithinPulseBand(h, region)).map(cellOf).filter(c => c && c[1] > c[0]);
  if (!cells.length) return true;
  const [lo, hi] = spectrumSupport(band);
  let total = 0, covered = 0;
  for (let i = 0; i < BAND_GRID; i++) {
    const wl = lo + (hi - lo) * (i + 0.5) / BAND_GRID;
    const w = Math.max(0, spectrumWeight(band, wl));
    total += w;
    if (cells.some(([a, b]) => wl >= a && wl <= b)) covered += w;
  }
  return !(total > 0) || covered / total >= FAN_COVERAGE;
}

// Light the weak-branch budget or the depth limit stopped, charged to the
// source that emitted it. Only the final pass reports: the probe passes that
// plan specimens and OPAs, and the coherent planning passes (dryRun), run the
// same budget over the same light.
function noteWeakLightShortfall(light, power, coherent) {
  if (companionMode) return;
  if (specimenProbe || coherent?.dryRun || !(power > 0)) return;
  // Counted as a detector counts it: only the pulses its gates let through.
  const missed = power * averageGateTransmission(light.pulse);
  if (!(missed > 0)) return;
  for (const { sourceId, fraction } of fractionsBySource([[light, missed]])) {
    weakLightShortfall.set(sourceId, (weakLightShortfall.get(sourceId) || 0) + fraction);
  }
}

// Closed passive loops (a cavity's round trip) are summed in closed form.
//
// Every interaction leaves a checkpoint on the ray's trail: which surface,
// where, in which direction, with what power and in what state. A ray that
// reaches a checkpoint it has been at twice before -- same surface, point and
// direction within LOOP_POSITION_MM / LOOP_DIRECTION, the same state, after
// two passes through the same surfaces taking the same branches -- is going
// round a closed loop, and has lost the same fraction of its power on each
// pass: g, the loop's round-trip transmission. Linear, passive and time
// invariant, the loop does to every later pass exactly what it did to this
// one, scaled by g. So the rest of the series, g + g^2 + ..., is carried by a
// single further pass whose power is divided by (1 - g): every branch that
// leaves the loop on that pass (an output coupler's leak, a dichroic's
// rejected band) carries its whole geometric sum, and the ray itself stops
// when it closes the loop again, its remaining power already accounted for.
// Only power is scaled: the drawn intensity keeps its per-pass value, so the
// picture of the cavity does not change.
//
// Refused, falling back to the depth limit and its "reading incomplete"
// caveat: a loop with any element that generates, converts, gates or
// modulates light (a crystal that would convert the circulating light again,
// an AOM, a chopper, a specimen); a lossless loop (g = 1), whose light never
// leaves; a coherent ray, whose passes add as fields, not powers; a loop the
// remaining depth cannot take round once more; and pulsed light whose echoes
// would not keep the train's timing. Each pass leaves one round trip later:
// in a synchronously pumped cavity that is on the next pulse of the train, so
// every echo keeps the train's timing and the summed average power is exact.
// Otherwise the echoes fall between the pulses, or drift along the train, and
// their timing matters to anything downstream: a gate edge can fall between
// two echoes however little they drift. So the round trip must be a whole
// number of periods to numerical precision: a mismatch d per round trip
// drifts the n-th echo by n d, which averages d / (1 - g) over the sum, and
// that may not exceed LOOP_SYNC_NS, rounding in the geometry. A
// train already gated or polarization-modulated upstream is refused outright:
// its modulation need not repeat with the laser period, so delayed echoes
// meet it differently.
const LOOP_POSITION_MM = 1e-6;
const LOOP_SYNC_NS = 1e-9;
const LOOP_DIRECTION = 1e-9;
const LOOP_MAX_GAIN = 1 - 1e-9;
const PASSIVE_LOOP_SURFACES = new Set([
  'mirror', 'cmirror', 'conicmirror', 'dm', 'lens', 'metalens', 'refract', 'dichroic', 'filter',
  'etalon', 'split', 'pbs', 'grating', 'polarizer', 'wp', 'retarder', 'isolator', 'faraday', 'attenuate',
  'gdd', 'delay', 'phaseplate', 'transmit',
]);

// Whether an interaction is linear, passive and time invariant for the light
// that met it: nothing generated (no new source or pulse, no power set
// outright), and a nonlinear crystal only when it let this light straight
// through untouched -- light it generated itself, or a pump outside its window.
function passiveInteraction(surface, children) {
  if (!PASSIVE_LOOP_SURFACES.has(surface.kind)) return false;
  if (children.some(c => c.power !== undefined || 'sourceId' in c || 'pulse' in c || c.speckle || c.chopped)) {
    return false;
  }
  const convert = surface.kind === 'transmit' ? surface.data.convert : null;
  if (convert && convert !== 'none') {
    return children.length === 1 && Object.keys(children[0]).every(key => key === 'd');
  }
  return true;
}

// The part of a ray's state that decides what the loop does to it next.
function loopState(r) {
  return [
    r.wl, r.bw, r.spec, r.pol, r.stokes?.s1, r.stokes?.s2, r.stokes?.s3, r.polMod, r.pulse,
    r.gdd, r.groupDelayDifferenceFs, r.medium, r.mediumMaterial, r.ior, r.sourceId, r.color,
    r.dispersed, r.spectralContinuum, r.spectralWidthNm, r.spectralLo, r.spectralHi, r.fanLo, r.fanHi, r.sliceSpec,
    r.pulseDescribed, r.trainPieces,
    r.approximation, r.parametricPath, r.keepWeak, r.retainWeak, r.hidden, r.sample, r.phaseValid, r.paidBy || null,
    r.pickoffPasses || null,
  ];
}

// Equal within rounding: a dichroic that reflects a band whole still
// renormalizes the sampled spectrum it hands on, a few parts in 1e14 each
// pass. A spectrum a loop really reshapes differs far more, and is refused.
function sameLoopValue(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-15;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(key => Object.hasOwn(b, key) && sameLoopValue(a[key], b[key]));
}

const samePlace = (a, b) => a.key === b.key
  && Math.abs(a.x - b.x) <= LOOP_POSITION_MM && Math.abs(a.y - b.y) <= LOOP_POSITION_MM
  && Math.abs(a.dx - b.dx) <= LOOP_DIRECTION && Math.abs(a.dy - b.dy) <= LOOP_DIRECTION;

// The last pass of a loop the ray has just closed twice, with its round-trip
// transmission, or null. `node` is the checkpoint at the current hit.
// Exported for the tests, which build checkpoint trails directly.
export function closedLoop(node, r) {
  // Point-source light still bound by its capture range (`rangeLeft`) runs out
  // after a finite number of round trips, so it is traced pass by pass rather
  // than summed as an endless series.
  if (r.phaseValid || r.evan || r.rangeLeft || r.chopped || r.polMod || r.pulse?.gates?.length
      || !(Number.isFinite(r.power) && r.power > 0)) return null;
  const earlierVisit = from => {
    for (let at = from, steps = 1; at; at = at.prev, steps++) if (samePlace(at, node)) return { at, steps };
    return null;
  };
  const second = earlierVisit(node.prev);
  if (!second) return null;
  const first = earlierVisit(second.at.prev);
  if (!first || first.steps !== second.steps) return null;
  // Walk both passes side by side: the same surfaces, points and branches,
  // every interaction passive, the same state at each end.
  const pass = [];
  for (let a = node, b = second.at; a !== second.at; a = a.prev, b = b.prev) {
    if (!samePlace(a, b) || a.via !== b.via || !a.viaPassive || !b.viaPassive) return null;
    pass.unshift(a);
  }
  // The summing pass must fit in the depth left, or branches met after the
  // cutoff would miss the sum the earlier ones received.
  if ((r.depth || 0) + pass.length > MAX_DEPTH) return null;
  const states = [first.at.state, second.at.state, node.state];
  for (let i = 0; i < states[0].length; i++) {
    if (!sameLoopValue(states[0][i], states[1][i]) || !sameLoopValue(states[1][i], states[2][i])) return null;
  }
  const g = node.power / second.at.power;
  const previous = second.at.power / first.at.power;
  if (!(g > 0 && g <= LOOP_MAX_GAIN) || Math.abs(g - previous) > 1e-9 * previous) return null;
  if (r.pulse) {
    const periodNs = 1000 / r.pulse.repRateMHz;
    const roundTripNs = (node.opl - second.at.opl) / C_MM_PER_NS;
    const periods = Math.round(roundTripNs / periodNs);
    const driftNs = Math.abs(roundTripNs - periods * periodNs) / (1 - g);
    if (!(periodNs > 0) || periods < 1
        || !(driftNs <= LOOP_SYNC_NS)) return null;
  }
  return { g, pass };
}

// What collects a point source's light: the working surfaces of every element
// in the Lenses, Mirrors and Detectors categories, and a fiber tip. An
// absorbing rim or housing on one of those elements is not a collector. A
// sketch saved before detectors collected (`lensmirror`) keeps them out.
const POINT_SOURCE_COLLECTOR_CATEGORIES = new Set(['Lenses', 'Mirrors']);
function collectsPointSource(surface, mode) {
  if (surface.kind === 'fiberin') return true;
  if (surface.kind === 'absorb') return false;
  const category = registry[surface.el?.type]?.category;
  if (category === 'Detectors') return mode !== 'lensmirror';
  return POINT_SOURCE_COLLECTOR_CATEGORIES.has(category);
}
const collectorRule = mode => mode === 'collectors' || mode === 'lensmirror';
// What catches a point source set to be caught by every optical element: any
// traced surface except the housing of another light source, which is not an
// optic -- a laser next to a lamp must not soak up its rays.
function catchesPointSource(surface) {
  return registry[surface.el?.type]?.category !== 'Sources';
}
// The surfaces a point-source ray looks along for a collector: the collectors
// of its rule and whatever is opaque. Cached per surface list, which is built
// once per trace, and per rule: under the saved-sketch rule the eye's pupil
// lens is not a collector, so it must not stand in front of one.
const sightlines = new WeakMap();
function pointSourceSightline(surfaces, mode) {
  let byMode = sightlines.get(surfaces);
  if (!byMode) sightlines.set(surfaces, byMode = new Map());
  let list = byMode.get(mode);
  if (!list) {
    list = surfaces.filter(s => s.kind === 'absorb' || s.kind === 'detector' || s.kind === 'retina' || collectsPointSource(s, mode));
    byMode.set(mode, list);
  }
  return list;
}

// Path a surface adds without a segment (a delay line, a phase object or
// modulator), added to a split sample's phase path as it is to its OPL.
function addPathPhaseOpl(r, extraOpl) {
  if (r.pathPhase && !r.pathPhase.issue && extraOpl) r.pathPhase = { ...r.pathPhase, pathMm: r.pathPhase.pathMm + extraOpl };
}

// What a child carries of its parent's path phase. A split at a prism or
// grating starts a family; afterwards each interaction either adds its known
// contribution or marks the family as one whose phase is not modelled, which
// sends its detector back to each ray's glass GDD.
// How much a refraction turns neighbouring colours apart, |dθ/dλ| in rad/nm,
// from Snell's law n₁ sin θ₁ = n₂ sin θ₂ at fixed incidence:
// cos θ₂ dθ₂ = (sin θ₁ dn₁ − sin θ₂ dn₂) / n₂. The surface normal is along
// n₁ d₁ − n₂ d₂, so curved faces need nothing more.
function refractionDispersionRadPerNm(r, c) {
  if (!c.d || String(c.tag || '').endsWith('tir')) return 0;
  const n1 = r.ior || 1, n2 = c.ior || 1;
  const axis = { x: n1 * r.dx - n2 * c.d.x, y: n1 * r.dy - n2 * c.d.y };
  const length = Math.hypot(axis.x, axis.y);
  if (!(length > 1e-12)) return 0;
  const nn = { x: axis.x / length, y: axis.y / length };
  const sin1 = Math.abs(r.dx * nn.y - r.dy * nn.x), sin2 = Math.abs(c.d.x * nn.y - c.d.y * nn.x);
  const cos2 = Math.abs(c.d.x * nn.x + c.d.y * nn.y);
  const slope = material => (material
    ? (glassIndexUnbucketed(material, r.wl + 0.5) - glassIndexUnbucketed(material, r.wl - 0.5)) : 0);
  const after = 'mediumMaterial' in c ? c.mediumMaterial : r.mediumMaterial;
  const value = Math.abs(sin1 * slope(r.mediumMaterial) - sin2 * slope(after)) / (n2 * Math.max(cos2, 1e-6));
  return Number.isFinite(value) ? value : 0;
}

// Below this summed angular dispersion the colours stay together for all
// practical purposes (a window a few degrees off normal, a converging cone
// through a rod: about 1e-6 rad/nm, a few fs² per metre of angular GDD); a
// Brewster prism face gives about 1.4e-5.
const FANNED_RAD_PER_NM = 2e-6;

// The same for an optic that steers each wavelength by its own angle without
// being glass: an acousto-optic deflector's diffracted order, a metalens.
function steeringDispersionRadPerNm(r, c, surface, at) {
  const { kind, data } = surface;
  let value = 0;
  if (kind === 'aod' && c.d && Math.abs(r.dx * c.d.y - r.dy * c.d.x) > 1e-12) {
    value = (aodDeflectionDeg(data, r.wl + 0.5, data.position) - aodDeflectionDeg(data, r.wl - 0.5, data.position)) * D2R;
  } else if (kind === 'metalens' && at) {
    const [a, b] = [-0.5, 0.5].map(nm => lensBend({ x: r.dx, y: r.dy }, at, surface, metalensFocalLength(data, r.wl + nm)));
    value = a && b ? a.x * b.y - a.y * b.x : 0;
  }
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

// `fanned` records that the colours have been turned apart (refraction in
// dispersive glass above FANNED_RAD_PER_NM, a diffracted order): from there
// a single sample's glass GDD no longer describes the pulse, which a probe,
// seeing one sample, needs to know, and which decides whether a detector
// reads the family's path phase. `apart` records the same past an optic that
// has no path phase, where `fanned` stops being followed: the colours still
// separate behind it, and a probe on one of them still has no pulse to time.
const colourTurnRadPerNm = (r, c, surface, at) => (surface.kind === 'refract' && isDispersiveGlass(surface.data.material)
  ? refractionDispersionRadPerNm(r, c) : steeringDispersionRadPerNm(r, c, surface, at));
const isDiffracted = (c, surface) => surface.kind === 'grating' && Boolean(c.gratingOrder);
// The same record for the samples that follow no path phase, which a
// birefringent crystal or a deflector cuts: what has turned them. A crystal's
// own faces undo each other unless the light leaves by one at an angle to the
// one it entered.
function nextSampleTurn(r, c, surface, at) {
  if ((c.bw ?? r.bw) > 0 || !(c.spectralCount > 1 || r.spectralCount > 1 || r.sampleTurnRadPerNm > 0)) return 0;
  if (isDiffracted(c, surface) || c.leavesByAnotherFace) return Infinity;
  return (r.sampleTurnRadPerNm || 0) + colourTurnRadPerNm(r, c, surface, at);
}
function nextPathPhase(r, c, surface, at) {
  const turn = colourTurnRadPerNm(r, c, surface, at), diffracted = isDiffracted(c, surface);
  const fresh = family => ({ family, pathMm: 0, cycles: 0, lensPathMm: 0, glassGddFs2: 0, glassSpreadFs: 0,
    turnRadPerNm: turn, fanned: diffracted || turn > FANNED_RAD_PER_NM, apart: diffracted || turn > FANNED_RAD_PER_NM, issue: null });
  if (c.pathFamily) {
    if (!r.pathPhase) return fresh(c.pathFamily);
    const again = fresh(c.pathFamily);
    return { ...again, apart: again.apart || r.pathPhase.apart, issue: 'split again after an earlier split' };
  }
  const pp = r.pathPhase;
  if (!pp) return null;
  // A harmonic's samples start together at the crystal, a family of their own.
  if (c.harmonicSample && !pp.issue) return { ...fresh(`${pp.family}›${surface.el?.id || ''}`), turnRadPerNm: 0, fanned: false, apart: pp.apart };
  const turned = pp.turnRadPerNm + turn, apart = pp.apart || diffracted || turned > FANNED_RAD_PER_NM;
  if (pp.issue) return turn || apart !== pp.apart ? { ...pp, turnRadPerNm: turned, apart } : pp;
  const issue = !PATH_PHASE_SURFACES.has(surface.kind) ? `${surface.kind} has no modelled path phase`
    : (c.wl !== undefined && c.wl !== r.wl) ? 'wavelength changed on the way'
    : c.origin ? 'relaunched away from the surface'
    : ('sourceId' in c && c.sourceId !== r.sourceId) ? 'light generated on the way'
    : null;
  if (issue) return { ...pp, turnRadPerNm: turned, apart, issue };
  if (!c.gratingCycles && !c.lensPathMm && !turn && !diffracted) return pp;
  return {
    ...pp, cycles: pp.cycles + (c.gratingCycles || 0), lensPathMm: pp.lensPathMm + (c.lensPathMm || 0),
    turnRadPerNm: turned, fanned: pp.fanned || diffracted || turned > FANNED_RAD_PER_NM, apart,
  };
}

// ---------------------------------------------------------------------------
// Beam propagation in the drawing plane (step G1, docs/physics/
// beam-propagation.md). A source with a beam parameter marks one central ray;
// every interaction it meets is kept as a step (the surface, the hit, the ray
// as it arrived and which child it continued as). After the final trace two
// companion rays replay those steps through the tracer's own intersections
// and interact(), so the measured ray-transfer matrix is the drawn rays' own.
// The beam adds the diffraction the drawn rays leave out, and the readouts
// say where that moves it away from them (drawnRaysApart).

// Surfaces with no paraxial model: the beam parameter stops there.
// What each of them does to the beam, for the readout.
const NO_PARAXIAL_MODEL = new Map([
  ['diffuser', 'it scatters the light into many directions'],
  ['dm', 'its surface is shaped point by point, not as one curvature'],
  ['dmd', 'its micromirrors cut the beam into a pattern'],
  ['shaper', 'its pattern reshapes the beam'],
  ['specimen', 'the specimen scatters and absorbs the light'],
  ['fluor', 'the specimen scatters and absorbs the light'],
  ['retina', 'the retina is a diffuse surface'],
  ['metalens', 'a metasurface lens has no first-order (ABCD) model here'],
  ['opoin', 'a parametric crystal generates new beams'],
  ['opapump', 'a parametric crystal generates new beams'],
  ['opaseed', 'a parametric crystal generates new beams'],
]);
const NOT_FOLLOWED = 'so the Gaussian beam is not followed past it';

function beamElementName(surface) {
  const el = surface?.el;
  if (el) return el.label || registry[el.type]?.label || el.type;
  // A fiber's connectors belong to the fiber path, not to an element.
  if (surface?.data?.beam) return surface.data.beam.kind === 'fiber' ? 'Fiber' : 'Manual beam';
  return 'An optic';
}

// What a surface belongs to: its element, or the fiber whose connector it is.
const surfaceOwnerId = surface => surface?.el?.id ?? surface?.data?.beam?.id ?? null;

function beamStepIssue(parent, surface, child) {
  const issue = reason => ({ elementId: surfaceOwnerId(surface), element: beamElementName(surface), reason });
  const kind = surface.kind === 'attenuate' && surface.data?.specimen ? 'specimen' : surface.kind;
  if (NO_PARAXIAL_MODEL.has(kind)) return issue(`${NO_PARAXIAL_MODEL.get(kind)}, ${NOT_FOLLOWED}`);
  // Converted light is told by where it comes from, not by its wavelength
  // (a conversion can land inside the pump's own band): a crystal set to
  // convert hands every light it generates an explicit wavelength, while
  // the pump passing through keeps the one it had.
  const converting = surface.kind === 'transmit' && surface.data?.convert && surface.data.convert !== 'none';
  if (converting && child.wl !== undefined) {
    return issue('it converts the wavelength: the light it generates is new light, whose beam is not computed (the light that passes unconverted keeps its own)');
  }
  if ('sourceId' in child && child.sourceId !== parent.sourceId) return issue(`the light leaving it is generated there, ${NOT_FOLLOWED}`);
  if (child.speckle && !parent.speckle) return issue(`it scatters the light, ${NOT_FOLLOWED}`);
  return null;
}

// The step a child (or the continuing ray itself) adds, or the reason its
// beam parameter stops here.
function continueBeam(target, parent, parentSteps, base, child, childIndex, vertex, origin) {
  const issue = beamStepIssue(parent, base.surface, child);
  if (issue) {
    // The beam stops at this interaction, not before it: the ray keeps the
    // steps it met so far, and the decline holds from this vertex of its
    // path on (a child's from its start).
    beamStepLists.set(target, parentSteps);
    target.beamIssue = { ...issue, atVertex: vertex };
    // The wavelength the readout names is the one of the light that is
    // declined: a crystal's generated light carries its own, not the pump's.
    const before = parent.beamSeedNow || parent.beamSeed;
    if (before && child.wl > 0 && child.wl !== before.wavelengthNm) target.beamIssueSeed = { ...before, wavelengthNm: child.wl };
    return;
  }
  // A part of the spectrum already present (dispersive glass, a grating, a
  // filter, a dichroic separating it) whose centre wavelength differs: the
  // same beam goes on, evaluated at the centre wavelength of the light that
  // is there. A laser's waist is the same at every wavelength, so its
  // Rayleigh range scales as 1/λ; a supercontinuum's waist scales with λ
  // (sourceBeamParameter), so its Rayleigh range does too. The distance from
  // the waist does not change.
  const now = parent.beamSeedNow || parent.beamSeed;
  const ratio = now && child.wl > 0 ? child.wl / now.wavelengthNm : 1;
  const seed = now && Math.abs(ratio - 1) > 1e-12
    ? (now.scalesWithWavelength
      ? { ...now, wavelengthNm: child.wl, waistUm: now.waistUm * ratio, q: { re: now.q.re, im: now.q.im * ratio } }
      : { ...now, wavelengthNm: child.wl, q: { re: now.q.re, im: now.q.im / ratio } })
    : null;
  target.beamSeedNow = seed || now;
  // Inside a birefringent crystal a Gaussian beam diffracts with the index
  // curve's radius of curvature at its wave (step P3, uniaxial.js beamIndex),
  // not with the phase index along its ray.
  const crystalN = target.crystalWave ? waveFromDirection(target.crystalWave.kind, child.d, target.crystalWave) : null;
  const index = crystalN ? beamIndex(target.crystalWave.kind, crystalN, target.crystalWave)
    : target.mediumMaterial ? (glassIndex(target.mediumMaterial, target.wl) || target.ior || 1) : (target.ior || 1);
  beamStepLists.set(target, [...parentSteps, {
    ...base, childIndex, childTag: child.tag ?? null, dout: norm({ x: child.d.x, y: child.d.y }), origin: { x: origin.x, y: origin.y },
    nOut: index, owner: target, vertex, seed,
  }]);
}

// A lossless optic keeps the determinant of its reduced matrix at 1, and an
// aberration-free lens keeps a beam's quality M². The ideal lens met off its
// axis does not keep the determinant (its perfect imaging onto a flat focal
// plane gives cos³θ_out / cos³θ_in), so there it is not a physical lens. The
// beam still follows the matrix as measured, which is what the drawn rays do
// (their focus, for a collimated or a converging beam alike); where the
// determinant has moved more than this from 1, the readout says its values
// are an estimate and by how much the ideal lens fails to keep the beam
// quality.
const ESTIMATE_DEVIATION = 0.01;
function beamEstimate(matrix, prev, step) {
  const det = matrix.A * matrix.D - matrix.B * matrix.C;
  const deviation = Math.abs(det - 1);
  if (!(deviation > ESTIMATE_DEVIATION)) return null;
  // Named after the optic that moved it, the last one that did.
  const p = prev.matrix, prevDet = p.A * p.D - p.B * p.C;
  const moved = Math.abs(det / prevDet - 1) > 1e-4;
  return moved || !prev.estimate
    ? { elementId: surfaceOwnerId(step.surface), element: beamElementName(step.surface), deviationPercent: Number((deviation * 100).toFixed(1)) }
    : { ...prev.estimate, deviationPercent: Number((deviation * 100).toFixed(1)) };
}

// A companion meets the surface the central ray met at this step, extended
// beyond a straight facet's ends: the companions are a micrometre away.
function companionHit(companion, surface) {
  const { p, d } = companion;
  const hit = surface.data.asphere ? rayAsphereHit(p, d, surface)
    : surface.data.arc ? rayArcHit(p, d, surface) : rayInfiniteLineHit(p, d, surface);
  return hit ? { ...hit, surface, ambiguous: false } : null;
}

// interact() on a companion: a copy of the central ray as it arrived, moved
// to the companion, with nothing recorded about the scene.
function companionInteract(snapshot, companion, hit) {
  const saved = [interactionRay, interactionReshapesPulse, interactionPorts, interactionNormal];
  companionMode = true;
  try {
    const ray = { ...snapshot, x: companion.p.x, y: companion.p.y, dx: companion.d.x, dy: companion.d.y };
    interactionRay = ray; interactionReshapesPulse = false; interactionPorts = null; interactionNormal = null;
    return interact(ray, hit);
  } catch (_) {
    return null;
  } finally {
    companionMode = false;
    [interactionRay, interactionReshapesPulse, interactionPorts, interactionNormal] = saved;
  }
}

const formatBeamMm = mm => (mm < 0.9995 ? `${Number((mm * 1000).toPrecision(3))} µm` : `${Number(mm.toPrecision(3))} mm`);
const beamRadiusMm = (q, seed, index) => (beamFromQ(q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index })?.radiusUm ?? NaN) / 1000;
const samePoint = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

// An element's edge within CLIP_RADII beam radii of the central ray between
// two interactions clips the beam. The elements met at either end are left
// to hitEdgeIssue, and a pickoff the ray passes by is not in its way.
//
// The beam's radius changes along the way (a converging beam is widest where
// it starts), so the test is the clearance along the whole stretch, not only
// at the edge's closest approach. It is solved exactly: along a straight
// stretch the squared distance to a facet is quadratic on each of at most
// three pieces (beside the facet, or nearest one of its ends) and the squared
// beam radius w(s)² is quadratic, so g(s) = dist² − (CLIP_RADII·w)² is a
// quadratic per piece whose roots give where the clearance runs out. The
// issue gives `atMm`, the first such point from `from`, where the beam stops
// being Gaussian (the beam envelope ends there); the reason quotes the
// deepest point of the violation, which for a beam of nearly constant size
// is the closest approach.
function quadraticRoots(a, b, c) {
  if (Math.abs(a) < 1e-300) return Math.abs(b) < 1e-300 ? [] : [-c / b];
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const r = Math.sqrt(disc), q = -0.5 * (b + (b >= 0 ? r : -r));
  return [q / a, ...(q !== 0 ? [c / q] : [])];
}
function clearanceViolation(from, d, length, shape, surface) {
  const w0sq = (shape.waistUm / 1000) ** 2, zR = shape.rayleighMm, ahead = shape.waistAheadMm;
  if (!(w0sq > 0) || !(zR > 0)) return null;
  const k2 = CLIP_RADII * CLIP_RADII;
  // (CLIP_RADII·w(s))² = k² w0² (1 + ((s − ahead)/zR)²) = W2 s² + W1 s + W0.
  const W2 = k2 * w0sq / (zR * zR), W1 = -2 * W2 * ahead, W0 = k2 * w0sq + W2 * ahead * ahead;
  const A = surface.a, e = sub(surface.b, surface.a), len2 = dot(e, e);
  if (!(len2 > 0)) return null;
  const fa = sub(from, A);
  // Where the foot of the perpendicular lies on the facet: u(s) = u0 + u1·s.
  const u0 = dot(fa, e) / len2, u1 = dot(d, e) / len2;
  const pieces = [0, length];
  for (const u of [0, 1]) if (Math.abs(u1) > 1e-300) { const s = (u - u0) / u1; if (s > 0 && s < length) pieces.push(s); }
  pieces.sort((x, y) => x - y);
  // dist²(s) on each piece: to the facet's line, or to its nearer end.
  const toPoint = P => { const f = sub(from, P); return [1, 2 * dot(d, f), dot(f, f)]; };
  const c0 = cross(fa, e), c1 = cross(d, e);
  const toLine = [c1 * c1 / len2, 2 * c0 * c1 / len2, c0 * c0 / len2];
  const distOf = s => { const u = u0 + u1 * s; return u < 0 ? toPoint(A) : u > 1 ? toPoint(surface.b) : toLine; };
  const g = (s, D) => (D[0] - W2) * s * s + (D[1] - W1) * s + (D[2] - W0);
  let first = null, deepest = null;
  const depth = s => Math.sqrt(Math.max(0, distOf(s)[0] * s * s + distOf(s)[1] * s + distOf(s)[2])) - Math.sqrt(Math.max(0, W2 * s * s + W1 * s + W0));
  for (let i = 0; i < pieces.length - 1; i++) {
    const lo = pieces[i], hi = pieces[i + 1];
    if (!(hi > lo)) continue;
    const D = distOf((lo + hi) / 2);
    const a = D[0] - W2, b = D[1] - W1;
    const roots = quadraticRoots(a, b, D[2] - W0).filter(r => r > lo && r < hi).sort((x, y) => x - y);
    const marks = [lo, ...roots, hi];
    for (let j = 0; j < marks.length - 1; j++) {
      const m = (marks[j] + marks[j + 1]) / 2;
      if (!(g(m, D) < 0)) continue;
      if (first === null) first = marks[j];
      // The deepest point of this violating interval: its ends and g's vertex.
      const candidates = [marks[j], marks[j + 1], m];
      if (Math.abs(a) > 1e-300) { const v = -b / (2 * a); if (v > marks[j] && v < marks[j + 1]) candidates.push(v); }
      for (const s of candidates) { const v = depth(s); if (!deepest || v < deepest.v) deepest = { s, v }; }
    }
  }
  if (first === null) return null;
  const at = { x: from.x + d.x * deepest.s, y: from.y + d.y * deepest.s };
  return { atMm: first, distance: distToSegment(at, surface.a, surface.b), need: Math.sqrt(Math.max(0, W2 * deepest.s ** 2 + W1 * deepest.s + W0)) };
}
function beamClipIssue(from, to, q, index, seed, surfaces, exclude) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!(length > 0)) return null;
  const d = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const shape = beamFromQ(q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index });
  if (!shape) return null;
  let found = null;
  for (const surface of surfaces) {
    if (!surface.a || !surface.b || surface.data?.pickoff) continue;
    const owner = surfaceOwnerId(surface);
    if (owner && exclude.has(owner)) continue;
    const v = clearanceViolation(from, d, length, shape, surface);
    if (v && (!found || v.atMm < found.v.atMm)) found = { v, surface };
  }
  if (!found) return null;
  const { v, surface } = found;
  return {
    elementId: surfaceOwnerId(surface), element: beamElementName(surface), clip: true, atMm: v.atMm,
    reason: `its edge lies ${formatBeamMm(v.distance)} from the beam's centre, closer than ${CLIP_RADII} beam radii (${formatBeamMm(v.need)} here): it clips the beam, which is no longer Gaussian past it`,
  };
}

// The next surface of the same element that continues `surface` smoothly
// past `joint` (the facets of a curved mirror), or null at a real edge.
function smoothNeighbour(surface, joint, surfaces) {
  const end = samePoint(surface.a, joint) ? surface.b : surface.a;
  const into = norm(sub(joint, end));
  for (const other of surfaces) {
    if (other === surface || other.kind !== surface.kind || !other.el || other.el.id !== surface.el?.id) continue;
    const far = samePoint(other.a, joint) ? other.b : samePoint(other.b, joint) ? other.a : null;
    if (!far) continue;
    if (dot(into, norm(sub(far, joint))) > Math.cos(10 * D2R)) return other;
  }
  return null;
}

// The root of f nearest s0: bracketed by stepping out from s0 both ways,
// doubling, and found by bisection; null when there is none within reach.
function nearestRoot(f, s0, step0) {
  const f0 = f(s0);
  if (!Number.isFinite(f0)) return null;
  if (f0 === 0) return s0;
  let best = null;
  for (const dir of [1, -1]) {
    let a = s0, fa = f0;
    for (let step = Math.max(step0, 1e-6), k = 0; k < 60 && step < 1e7; k++, step *= 2) {
      const b = s0 + dir * step, fb = f(b);
      if (!Number.isFinite(fb)) break;
      if ((fa > 0) !== (fb > 0)) {
        let lo = a, hi = b;
        for (let j = 0; j < 80 && Math.abs(hi - lo) > 1e-12 * Math.max(1, Math.abs(hi)); j++) {
          const m = (lo + hi) / 2;
          if ((f(m) > 0) === (fa > 0)) lo = m; else hi = m;
        }
        const root = (lo + hi) / 2;
        if (best === null || Math.abs(root - s0) < Math.abs(best - s0)) best = root;
        break;
      }
      a = b; fa = fb;
    }
  }
  return best;
}

// The beam's footprint on the surface it meets, CLIP_RADII radii either
// side of the central ray, must lie on that surface or its smooth
// continuation. On a flat face the footprint runs from where one edge of the
// arriving beam (at CLIP_RADII·w) meets the face to where the other does:
// on a leaning face one edge meets it before the central hit and the other
// after, where a spreading beam is wider (`radiusAt(s)`, the arriving beam's
// radius s past the hit along its direction). Without `radiusAt`, or on an
// arc, the footprint is CLIP_RADII·w/cos(incidence) either side.
function hitEdgeIssue(step, w, surfaces, radiusAt = null) {
  const surface = step.surface;
  if (!(w > 0) || !surface.a || !surface.b || surface.kind === 'detector' || surface.kind === 'retina') return null;
  const named = (reach, need, why) => ({
    elementId: surfaceOwnerId(surface), element: beamElementName(surface), clip: true,
    reason: why || `its edge lies ${formatBeamMm(reach)} from the beam's centre along its surface, closer than ${CLIP_RADII} beam radii (${formatBeamMm(need)} here${need > CLIP_RADII * w * 1.001 ? ', widened by the tilt' : ''}): it clips the beam, which is no longer Gaussian past it`,
  });
  const normal = surface.data.arc
    ? norm(sub(step.hit.p, { x: surface.data.arc.cx, y: surface.data.arc.cy }))
    : perp(norm(sub(surface.b, surface.a)));
  const tilted = CLIP_RADII * w / Math.max(0.05, Math.abs(dot(step.din, normal)));
  // How far along the face the footprint reaches towards each end.
  let needTowards = () => tilted;
  if (radiusAt && !surface.data.arc) {
    const tangent = norm(sub(surface.b, surface.a)), d = step.din, across = { x: -d.y, y: d.x };
    const along = [1, -1].map(side => {
      const edgeAt = s => ({ x: d.x * s + side * across.x * CLIP_RADII * radiusAt(s), y: d.y * s + side * across.y * CLIP_RADII * radiusAt(s) });
      const s = nearestRoot(x => dot(normal, edgeAt(x)), 0, w);
      return s === null ? null : dot(edgeAt(s), tangent);
    });
    if (along.some(v => v === null)) {
      return named(0, Infinity, `the beam spreads faster than its surface leans away from it, so its footprint does not fit on it: it clips the beam, which is no longer Gaussian past it`);
    }
    needTowards = end => {
      const e = Math.sign(dot(sub(end, step.hit.p), tangent)) || 1;
      return Math.max(0, ...along.map(v => e * v));
    };
  }
  for (const end of [surface.a, surface.b]) {
    const need = needTowards(end);
    let reach = Math.hypot(step.hit.p.x - end.x, step.hit.p.y - end.y);
    let current = surface, joint = end;
    for (let guard = 0; reach < need && guard < 64; guard++) {
      const next = smoothNeighbour(current, joint, surfaces);
      if (!next) break;
      reach += Math.hypot(next.b.x - next.a.x, next.b.y - next.a.y);
      joint = samePoint(next.a, joint) ? next.b : next.a;
      current = next;
    }
    if (reach < need) return named(reach, need);
  }
  return null;
}

// The beam parameter a state of the track holds for `seed`: every state's
// matrix runs from the track's start, where the seed's q is given.
const qForSeed = (state, seed) => transformQ(seed.q, state.matrix, seed.n || 1, state.n);
const paraxialReason = beam => `it focuses the beam too steeply for the Gaussian-beam formulas, which hold for small angles: half-angle ${Math.round(beam.halfDivergenceMrad)} mrad, above ${PARAXIAL_LIMIT_RAD * 1000} mrad`;

// A part of the spectrum this step leaves at another wavelength was part of
// the light all along, with a beam of its own size (a supercontinuum's
// waist scales with λ): its path so far is checked again with that beam,
// against every edge it passed and every surface it met, and against the
// paraxial limit; the first failure, or null.
function beamTrailIssue(trail, seed, surfaces) {
  const start = beamFromQ(seed.q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: seed.n || 1 });
  if (!(start?.halfDivergenceMrad <= PARAXIAL_LIMIT_RAD * 1000)) {
    return { elementId: seed.elementId, element: seed.elementName || 'The source', reason: `the beam it starts spreads too fast for the Gaussian-beam formulas, which hold for small angles: half-angle ${Math.round(start?.halfDivergenceMrad ?? Infinity)} mrad, above ${PARAXIAL_LIMIT_RAD * 1000} mrad` };
  }
  for (const { from, step, after } of trail) {
    const q = qForSeed(from, seed);
    const elementId = surfaceOwnerId(step.surface);
    const clip = beamClipIssue(from.p, step.hit.p, q, from.n, seed, surfaces, new Set([from.elementId, elementId].filter(Boolean)));
    if (clip) return clip;
    const arriving = Math.hypot(step.hit.p.x - from.p.x, step.hit.p.y - from.p.y);
    const edge = hitEdgeIssue(step, beamRadiusMm(propagateQ(q, arriving), seed, from.n), surfaces, s => beamRadiusMm(propagateQ(q, arriving + s), seed, from.n));
    if (edge) return edge;
    const beam = beamFromQ(qForSeed(after, seed), { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: after.n });
    if (!(beam?.halfDivergenceMrad <= PARAXIAL_LIMIT_RAD * 1000)) {
      return { elementId, element: beamElementName(step.surface), reason: paraxialReason(beam || { halfDivergenceMrad: Infinity }) };
    }
  }
  return null;
}

// The beam after one more step, from the state after the last. Declines
// that depend on the wavelength (an edge closer than 1.5 w, focusing past
// the paraxial limit) are `soft`: the beam is declined from there, but the
// companions go on, so that a later step that leaves a part of the spectrum
// at another wavelength can check that part's own beam along the whole path
// and take it up again. Declines that do not depend on it (companions that
// part from the central ray) stop the track.
function advanceBeam(prev, step, sourceSeed, surfaces) {
  const elementId = surfaceOwnerId(step.surface), element = beamElementName(step.surface);
  const fail = reason => ({ ...prev, issue: typeof reason === 'string' ? { elementId, element, reason } : reason });
  // The beam arriving is the one at the wavelength in force so far; a step
  // that leaves a part of the spectrum with another centre switches to it,
  // and that part's own beam is what reaches this surface.
  const before = prev.seed || sourceSeed;
  const seed = step.seed || before;
  const reseeded = seed !== before;
  const companions = [];
  for (const companion of prev.companions) {
    const hit = companionHit(companion, step.surface);
    if (!hit) return fail('the beam cannot be followed through it: a ray just beside the beam\'s centre misses it');
    const children = companionInteract(step.ray, companion, hit);
    // A crystal's two waves are told apart by their tags, not their order
    // (step P3); elsewhere a child is the one at the central ray's index.
    const child = step.surface.kind === 'uniaxial' && step.childTag != null
      ? children?.find(c => c.tag === step.childTag) : children?.[step.childIndex];
    if (!child?.d || dot(norm(child.d), step.dout) < Math.cos(0.01)) return fail('the beam cannot be followed through it: rays just beside the beam\'s centre take another path there');
    const o = child.origin || hit.p;
    companions.push({ p: { x: o.x, y: o.y }, d: norm(child.d) });
  }
  const matrix = measuredMatrix({ p: step.origin, d: step.dout }, companions, step.nOut, seed.n, companionStep);
  const q = matrix && transformQ(seed.q, matrix, seed.n, step.nOut);
  const arrivingQ = reseeded ? qForSeed(prev, seed) : prev.q;
  if (!q || !arrivingQ) return fail('the beam cannot be followed through it');
  // The path so far, for a part of the spectrum that a later step leaves.
  const trail = [...(prev.trail || []), { from: prev, step, after: { matrix, n: step.nOut } }];
  const state = { companions, q, n: step.nOut, p: step.origin, d: step.dout, elementId, matrix, estimate: beamEstimate(matrix, prev, step), seed, trail, issue: null };
  // A beam declined at this wavelength stays declined, with the same
  // decline, until a part at another one is left; that part is checked
  // along the whole path first, and a decline it meets is its own.
  const earlier = reseeded ? beamTrailIssue(prev.trail || [], seed, surfaces) : prev.issue;
  if (earlier) return { ...state, issue: earlier.soft ? earlier : { ...earlier, soft: true } };
  const named = issue => ({ ...(typeof issue === 'string' ? { elementId, element, reason: issue } : issue), soft: true });
  const clip = beamClipIssue(prev.p, step.hit.p, arrivingQ, prev.n, seed, surfaces, new Set([prev.elementId, elementId].filter(Boolean)));
  if (clip) return { ...state, issue: named(clip) };
  const arriving = Math.hypot(step.hit.p.x - prev.p.x, step.hit.p.y - prev.p.y);
  const edge = hitEdgeIssue(step, beamRadiusMm(propagateQ(arrivingQ, arriving), seed, prev.n), surfaces, s => beamRadiusMm(propagateQ(arrivingQ, arriving + s), seed, prev.n));
  if (edge) return { ...state, issue: named(edge) };
  const beam = beamFromQ(q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: step.nOut });
  if (!(beam?.halfDivergenceMrad <= PARAXIAL_LIMIT_RAD * 1000)) return { ...state, issue: named(paraxialReason(beam || { halfDivergenceMrad: Infinity })) };
  return state;
}

// Every central path of the last trace with its beam parameter at each of
// its vertices (`q[vertex]`, valid along the segment that starts there), or
// the reason it stops (`issue`, from `issueVertex` on).
function propagateBeams(paths, surfaces) {
  lastBeamSurfaces = surfaces;
  const memo = new Map();
  const tracks = [];
  for (const path of paths) {
    // A path that only carries a decline (a fiber that starts no beam) still
    // gets a track, so the detectors it reaches can say why.
    if (!path.beamSeed && !path.beamIssue) continue;
    const seed = path.beamSeed || { sourceId: path.sourceId || path.originId || null, wavelengthNm: path.wl, m2: 1, elementId: null };
    // The wavelength in force where the beam stops: the path's own at its end
    // (a part a filter left keeps its centre past a diffuser), or the one at
    // the step that declines.
    const track = { path, seed, issueSeed: path.beamIssueSeed || path.beamSeedNow || null, q: [], issue: path.beamIssue || null, issueVertex: path.beamIssue ? (path.beamIssue.atVertex ?? 0) : null };
    beamTrackOf.set(path, track);
    tracks.push(track);
    // The beam a source or fiber starts is held to the paraxial limit too
    // (a soft decline: a part of its spectrum may still start within it).
    const start = path.beamSeed && beamFromQ(seed.q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: seed.n || 1 });
    const startIssue = start && !(start.halfDivergenceMrad <= PARAXIAL_LIMIT_RAD * 1000) ? {
      elementId: seed.elementId, element: seed.elementName || 'The source', soft: true,
      reason: `the beam it starts spreads too fast for the Gaussian-beam formulas, which hold for small angles: half-angle ${Math.round(start.halfDivergenceMrad)} mrad, above ${PARAXIAL_LIMIT_RAD * 1000} mrad`,
    } : null;
    const steps = beamStepsOf(path);
    if (!steps) {
      if (startIssue) Object.assign(track, { issue: startIssue, issueVertex: 0 });
      continue;
    }
    let state = {
      companions: companionStarts(seed.p, seed.d, companionStep), q: seed.q, n: seed.n, p: seed.p, d: seed.d,
      elementId: seed.elementId, matrix: { A: 1, B: 0, C: 0, D: 1 }, estimate: null, seed, trail: [], issue: startIssue,
    };
    if (!startIssue && (!steps.length || steps[0].owner === path)) track.q[0] = { q: seed.q, n: seed.n, p: seed.p, d: seed.d, elementId: seed.elementId, matrix: state.matrix, seed };
    // A soft decline in force: from which vertex, why, at which wavelength.
    // A later step that takes the beam up again closes it into
    // `track.declines`, the stretches where this path has no beam.
    let open = startIssue ? { issue: startIssue, from: 0, seed } : null;
    track.declines = [];
    for (const step of steps) {
      let next = memo.get(step);
      if (!next) {
        next = advanceBeam(state, step, seed, surfaces);
        memo.set(step, next);
      }
      state = next;
      const vertex = step.owner === path ? step.vertex : 0;
      if (state.issue?.soft) {
        // The same decline carried on, or a new one: a part at another
        // wavelength declined for its own reason starts a stretch of its
        // own, and the earlier explanation keeps only the stretch before.
        if (open?.issue !== state.issue) {
          if (open && vertex > open.from) track.declines.push({ ...open, to: vertex });
          open = { issue: state.issue, from: vertex, seed: step.seed || state.seed };
        }
        continue;
      }
      if (open) {
        if (vertex > open.from) track.declines.push({ ...open, to: vertex });
        open = null;
      }
      if (state.issue) {
        if (track.issueVertex === null || vertex <= track.issueVertex) {
          track.issue = state.issue;
          track.issueVertex = vertex;
          track.issueSeed = step.seed || state.seed || track.issueSeed;
        }
        break;
      }
      if (step.owner === path) {
        track.q[step.vertex] = { q: state.q, n: state.n, p: step.origin, d: step.dout, elementId: state.elementId, matrix: state.matrix, seed: state.seed, estimate: state.estimate };
      }
    }
    // A soft decline still in force at the end holds to the end of the path.
    if (open && (track.issueVertex === null || open.from <= track.issueVertex)) {
      track.issue = open.issue;
      track.issueVertex = open.from;
      track.issueSeed = open.seed;
    }
  }
  for (const track of tracks) {
    for (const hit of beamDetectorHitsOf.get(track.path) || []) addBeamReading(track, hit, surfaces);
  }
  return tracks;
}

// The beam parameter of a track at a vertex, or null where it is declined:
// past its decline, or within a stretch a later step took the beam up
// again after.
const trackDeclineAt = (track, vertex) => track.declines?.find(d => vertex >= d.from && vertex < d.to) || null;
function trackStateAt(track, vertex) {
  if (trackDeclineAt(track, vertex)) return null;
  if (track.issue && track.issueVertex !== null && vertex >= track.issueVertex) return null;
  for (let j = vertex; j >= 0; j--) if (track.q[j]) return track.q[j];
  return null;
}
// Why a track has no beam at a vertex, and the wavelength in force there.
const trackIssueAt = (track, vertex) => trackDeclineAt(track, vertex)?.issue || track.issue;
const trackIssueSeedAt = (track, vertex) => trackDeclineAt(track, vertex)?.seed || track.issueSeed;

function addBeamReading(track, hit, surfaces) {
  const id = hit.surface.el?.id;
  if (!id) return;
  const vertex = Math.max(0, hit.vertex - 1);
  const at = trackStateAt(track, vertex);
  // The beam at the wavelength in force where the light arrives.
  const seed = at?.seed || trackIssueSeedAt(track, vertex) || track.seed;
  const entry = { sourceId: seed.sourceId, branch: track.path.branch || '', wavelengthNm: seed.wavelengthNm, m2: seed.m2, beam: null, issue: null, power: hit.power, p: hit.p,
    stokes: segmentPolarization(track.path, vertex).stokes, band: crystalBand(track.path) };
  if (!at) entry.issue = trackIssueAt(track, vertex) || { elementId: null, element: 'The beam', reason: 'no Gaussian beam reaches this detector' };
  else {
    const clip = beamClipIssue(at.p, hit.p, at.q, at.n, seed, surfaces, new Set([id, at.elementId].filter(Boolean)));
    if (clip) entry.issue = clip;
    else {
      const along = dot(sub(hit.p, at.p), at.d);
      entry.q = propagateQ(at.q, along);
      entry.n = at.n;
      entry.beam = beamFromQ(entry.q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: at.n });
      entry.estimate = at.estimate || null;
      entry.notes = beamReadingNotes(at, along, seed, entry.beam);
    }
  }
  if (!beamReadings.has(id)) beamReadings.set(id, []);
  beamReadings.get(id).push(entry);
}

// A decline as a readout states it: the element and the reason (the vertex
// it holds from is the tracer's bookkeeping).
const beamIssueReading = ({ atVertex, soft, clip, atMm, ...issue }) => issue;

// A source's drawn rays leave its output parallel, at the edge of the waist
// (sourceBeamParameter): they are the beam's geometric part, without
// diffraction. Through a lossless system the beam radius is that geometric
// ray and a diffraction ray added in quadrature, w² = y_g² + y_d², and the
// beam's waist lies |u_d / u_g| Rayleigh ranges from where the geometric
// rays cross. Within a Rayleigh range of that crossing the drawn rays show
// where the beam focuses. Beyond it, diffraction moves the focus, and the
// readout says so with both places wherever the card would contradict the
// drawing: the beam is wider than √2 times the geometric ray's height, or it
// converges where the drawn rays diverge (or the reverse). Drawn rays that
// stay parallel are contradicted only by a beam wider than √2 times them,
// as a beam is beyond one Rayleigh range of its waist. A supercontinuum's
// part at another wavelength is compared with its own waist's geometric
// ray, which crosses where the drawn rays do.
const DRAWN_PARALLEL_MM = 1e5;
function drawnRaysApart(at, along, seed, beam) {
  if (!seed?.parallelRays || !beam || !at?.matrix) return null;
  const h = seed.waistUm / 1000;
  const y = h * (at.matrix.A + along * at.matrix.C / at.n), slope = h * at.matrix.C / at.n;
  const w = beam.radiusUm / 1000, wider = w * w > 2 * y * y;
  const crossAheadMm = slope !== 0 ? -y / slope : Infinity;
  if (!(Math.abs(crossAheadMm) < DRAWN_PARALLEL_MM)) return wider ? { parallel: true, waistAheadMm: beam.waistAheadMm } : null;
  if (!(Math.abs(crossAheadMm - beam.waistAheadMm) > beam.rayleighMm)) return null;
  const opposite = Math.abs(crossAheadMm) > 1e-6 && Math.abs(beam.waistAheadMm) > 1e-3 * beam.rayleighMm && crossAheadMm * beam.waistAheadMm < 0;
  return wider || opposite ? { crossAheadMm, waistAheadMm: beam.waistAheadMm } : null;
}
// What a reading adds about how to read it: where the drawn rays part from
// the beam, and a supercontinuum's band centre (its Beam width's wavelength).
const beamReadingNotes = (at, along, seed, beam) => {
  const apart = drawnRaysApart(at, along, seed, beam);
  return { ...(apart ? { drawnRays: apart } : {}), ...(seed.scalesWithWavelength ? { bandCentreNm: seed.referenceNm } : {}) };
};

const beamBranchReading = (entry, spectralParts = 1) => ({
  sourceId: entry.sourceId, wavelengthNm: entry.wavelengthNm, m2: entry.m2, index: entry.n,
  ...entry.beam, gouyScope: 'circular', ...(spectralParts > 1 ? { spectralParts } : {}),
  ...(entry.estimate ? { estimate: entry.estimate } : {}), ...entry.notes,
});

// What a group of overlapping branches of one source reads. Branches that
// share wavelengths (by the bands they carry, bandsShare: a broadband
// sample's node wavelength is not its band) are two beams on one spot, which
// no single beam describes: in polarizations that are not orthogonal they add as
// fields and interfere; in orthogonal ones (the two beams of a beam
// displacer, say) their powers add without interfering. Branches of
// different wavelengths are parts of one spectrum that a dispersive element
// or a filter separated: they add in power, and the strongest stands for
// them. Null when no light arrives.
function overlapReading(group, powerOf) {
  const lit = group.filter(item => powerOf(item) > LIT_W);
  if (!lit.length) return null;
  const pairs = group.flatMap((item, i) => group.filter((other, j) => j > i && bandsShare(item.band, other.band)).map(other => [item, other]));
  if (pairs.length) {
    const orthogonal = pairs.every(([a, b]) => polarizationRelation(a.stokes ?? null, b.stokes ?? null) === 'orthogonal');
    return { recombine: true, reason: orthogonal ? ORTHOGONAL_OVERLAP_REASON : RECOMBINE_REASON };
  }
  const strongest = lit.reduce((best, item) => (powerOf(item) > powerOf(best) ? item : best));
  return { item: strongest, parts: group.length };
}

// Light below this power (W) is not there: a dark port of an interferometer
// keeps its path with nothing on it. The probe's other views use the same.
const LIT_W = 1e-12;
const RECOMBINE_REASON = 'branches of one source recombine here: they overlap and add as fields (they interfere), so no single Gaussian beam describes the light';
const ORTHOGONAL_OVERLAP_REASON = 'branches of one source overlap here in orthogonal polarizations: their powers add without interfering, but they are two beams, and no single Gaussian beam describes the light';

// Groups of branches that overlap: `near(a, b)` joins two.
function overlapGroups(items, near) {
  const groups = [];
  for (const item of items) {
    const joined = groups.filter(group => group.some(other => near(item, other)));
    const merged = [item, ...joined.flat()];
    for (const group of joined) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  return groups;
}

// What a detector reads of the propagated beams that reach it: one entry
// per source and branch, and the declines, each naming the element and the
// reason. Branches of one source whose spots overlap on the face add as
// fields, which no single beam parameter describes; separate spots are read
// one by one. Only light that arrives counts: a dark interference port reads
// no beam.
export function detectorBeam(elementId) {
  const entries = beamReadings.get(elementId);
  if (!entries?.length) return null;
  const bySource = new Map();
  for (const entry of entries) {
    const list = bySource.get(entry.sourceId) || [];
    if (!list.some(other => other.branch === entry.branch)) list.push(entry);
    bySource.set(entry.sourceId, list);
  }
  const branches = [], declined = [];
  const decline = item => {
    if (!declined.some(d => d.element === item.element && d.reason === item.reason)) declined.push(item);
  };
  const near = (a, b) => Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < CLIP_RADII * (a.beam.radiusUm + b.beam.radiusUm) / 1000;
  for (const [sourceId, list] of bySource) {
    if (!list.some(entry => entry.power > LIT_W)) continue;
    for (const group of overlapGroups(list.filter(entry => entry.beam), near)) {
      const read = overlapReading(group, entry => entry.power);
      if (!read) continue;
      if (read.recombine) decline({ sourceId, wavelengthNm: group[0].wavelengthNm, elementId, element: 'This detector', reason: read.reason });
      else branches.push(beamBranchReading(read.item, read.parts));
    }
    for (const entry of list) {
      if (entry.beam || !entry.issue || !(entry.power > LIT_W)) continue;
      decline({ sourceId, wavelengthNm: entry.wavelengthNm, ...beamIssueReading(entry.issue) });
    }
  }
  return branches.length || declined.length ? { branches, declined } : null;
}

// A focus plane's waist: the propagated beam's where there is exactly one,
// the cone estimate otherwise, each labelled.
function focusFromBeam(convergence, beam) {
  if (beam && beam.branches.length === 1 && !beam.declined.length) {
    const b = beam.branches[0];
    return { ...convergence, waistMm: b.waistUm / 1000, rayleighMm: b.rayleighMm, waistAheadMm: b.waistAheadMm, wavelengthNm: b.wavelengthNm, waistModel: 'propagated',
      // Past an ideal lens met far from its axis the waist is an estimate,
      // and every display of it says so.
      ...(b.estimate ? { estimate: b.estimate } : {}) };
  }
  return Number.isFinite(convergence.waistMm) ? { ...convergence, waistModel: 'cone' } : convergence;
}

// The point of segment AB nearest P, and the 2D cross product.
function closestOnSegment(P, A, B) {
  const ab = sub(B, A), len2 = dot(ab, ab);
  const t = len2 > 0 ? Math.min(1, Math.max(0, dot(sub(P, A), ab) / len2)) : 0;
  return { x: A.x + ab.x * t, y: A.y + ab.y * t };
}
const cross = (a, b) => a.x * b.y - a.y * b.x;

// The beam a track has at `point` on its segment `i`, or why it has none.
function trackBeamAt(track, i, point) {
  const at = trackStateAt(track, i);
  const seed = at?.seed || trackIssueSeedAt(track, i) || track.seed;
  const base = { sourceId: seed.sourceId, branch: track.path.branch || '', wavelengthNm: seed.wavelengthNm, m2: seed.m2 };
  // The beam where the segment passes closest to the point: a probe whose
  // circle reaches past the segment's end reads the beam at that end, not
  // extrapolated through the element that ends it.
  const pts = track.path.pts;
  const along = at ? Math.min(Math.max(dot(sub(point, at.p), at.d), dot(sub(pts[i], at.p), at.d)), dot(sub(pts[i + 1], at.p), at.d)) : 0;
  // An edge between the last interaction and the probed point clips the
  // beam there, though the next interaction has not been reached.
  // The element that ends this segment is checked where the beam meets
  // it (hitEdgeIssue), not as an edge lying ahead of the probe.
  const ahead = beamVertexOwnersOf.get(track.path)?.[i + 1] ?? null;
  const clip = at && beamClipIssue(at.p, { x: at.p.x + at.d.x * along, y: at.p.y + at.d.y * along }, at.q, at.n,
    seed, lastBeamSurfaces, new Set([at.elementId, ahead].filter(Boolean)));
  if (!at || clip) return { ...base, issue: beamIssueReading(clip || trackIssueAt(track, i) || { elementId: null, element: 'The beam', reason: 'no Gaussian beam reaches this point' }) };
  const q = propagateQ(at.q, along);
  const beam = beamFromQ(q, { wavelengthNm: seed.wavelengthNm, m2: seed.m2, index: at.n });
  return { ...base, index: at.n, q, ...beam, ...(at.estimate ? { estimate: at.estimate } : {}), ...beamReadingNotes(at, along, seed, beam) };
}

// The propagated beams crossing a circle of `radius` about (x, y): one
// entry per source and branch that carries light there, each with its
// direction of travel; or why there is none. Branches of one source that
// travel together through the circle add as fields there (the output of an
// interferometer), so they give one decline, as on a detector; a dark port,
// whose path carries no light, gives nothing.
export function beamAtPoint(x, y, radius = 5) {
  const point = { x, y };
  const arrivals = [];
  const seen = new Set();
  for (const track of lastBeamTracks) {
    if (track.path.hidden) continue;
    const key = `${track.seed.sourceId}|${track.path.branch || ''}`;
    if (seen.has(key)) continue;
    const pts = track.path.pts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegment(point, pts[i], pts[i + 1]) > radius) continue;
      seen.add(key);
      const reading = trackBeamAt(track, i, point);
      const near = closestOnSegment(point, pts[i], pts[i + 1]);
      arrivals.push({ track, power: track.path.segmentPowers?.[i] ?? 0, direction: norm(sub(pts[i + 1], pts[i])), near, reading, stokes: segmentPolarization(track.path, i).stokes, band: crystalBand(track.path) });
      break;
    }
  }
  const found = [];
  const bySource = new Map();
  for (const arrival of arrivals) {
    const list = bySource.get(arrival.track.seed.sourceId) || [];
    list.push(arrival);
    bySource.set(arrival.track.seed.sourceId, list);
  }
  // Two branches recombine when they travel together (directions within
  // 0.1 rad) and overlap across the beam, closer than 1.5 (w₁ + w₂), as on
  // a detector: parallel beams side by side in a wide circle are two beams,
  // and crossing beams are listed apart.
  const together = (a, b) => dot(a.direction, b.direction) > Math.cos(0.1)
    && Math.abs(cross(sub(b.near, a.near), a.direction)) < CLIP_RADII * (a.reading.radiusUm + b.reading.radiusUm) / 1000;
  for (const list of bySource.values()) {
    if (!list.some(arrival => arrival.power > LIT_W)) continue;
    const withBeam = list.filter(arrival => !arrival.reading.issue).map(arrival => ({ ...arrival, wavelengthNm: arrival.reading.wavelengthNm }));
    for (const group of overlapGroups(withBeam, together)) {
      const read = overlapReading(group, arrival => arrival.power);
      if (!read) continue;
      if (read.recombine) {
        const { reading, direction } = group.find(arrival => arrival.power > LIT_W);
        found.push({ sourceId: reading.sourceId, branch: reading.branch, wavelengthNm: reading.wavelengthNm, m2: reading.m2, direction,
          issue: { elementId: null, element: 'Here', reason: read.reason } });
      } else found.push({ ...read.item.reading, direction: read.item.direction, ...(read.parts > 1 ? { spectralParts: read.parts } : {}) });
    }
    // Light that lost its beam upstream says why, once per reason.
    for (const { reading, direction, power } of list) {
      if (!reading.issue || !(power > LIT_W)) continue;
      if (found.some(f => f.issue && f.sourceId === reading.sourceId && f.issue.element === reading.issue.element && f.issue.reason === reading.issue.reason)) continue;
      found.push({ ...reading, direction });
    }
  }
  return found;
}

// The tracks of the last trace, for tests and the zoom: each with its
// path, seed, per-vertex states (beam parameter and measured matrix) and
// any decline.
export const beamTracksFromLastTrace = () => lastBeamTracks;
// The propagated track of one traced path, or null.
export const beamTrackOfPath = path => beamTrackOf.get(path) || null;

// The beam parameter along segment `segment` of a traced path (the zoom's
// waist): q at the segment's start vertex `p`, travelling along `d`, with
// what turns q into a beam; null where the path has none.
// The traced path a branch was started from, from the last trace; null for
// a path a source emitted.
export function branchParent(path) {
  return (path && branchParentOf.get(path)) || null;
}

export function beamOnPathSegment(path, segment) {
  const track = beamTrackOf.get(path);
  const at = track && trackStateAt(track, segment);
  if (!at) return null;
  const start = path.pts?.[segment];
  if (!start) return null;
  const q = propagateQ(at.q, dot(sub(start, at.p), at.d));
  // The element that ends this segment is checked where the beam meets it.
  const exclude = new Set([at.elementId, beamVertexOwnersOf.get(path)?.[segment + 1]].filter(Boolean));
  const seed = at.seed || track.seed;
  return {
    q, p: { x: start.x, y: start.y }, d: at.d, index: at.n, wavelengthNm: seed.wavelengthNm, m2: seed.m2, estimate: at.estimate || null,
    // Whether the bench draws this beam's envelope on the segment (step G2).
    drawnAsEnvelope: envelopeSegmentsOf.get(path)?.has(segment) || false,
    // Where another arm of the same light begins to overlap this one along
    // the segment (they recombine there, as the readouts say), or null.
    overlapAt: stretchesOf.get(path)?.get(segment)?.overlapAt ?? null,
    // How far past the segment's start an edge first clips the beam, within
    // `distanceMm` of it, or null: the beam envelope ends there, and the
    // zoom keeps a propagated waist only where the beam reaches it unclipped.
    clipAt: distanceMm => {
      const issue = beamClipIssue(at.p, { x: start.x + at.d.x * distanceMm, y: start.y + at.d.y * distanceMm },
        at.q, at.n, seed, lastBeamSurfaces, exclude);
      return issue ? Math.max(0, issue.atMm - dot(sub(start, at.p), at.d)) : null;
    },
  };
}

// The direction along a surface at a point on it: along a facet, or square
// to an arc's radius. Null for a surface without one (an asphere's profile,
// which the band then meets square to the beam).
function surfaceTangentAt(surface, p) {
  if (!surface || surface.data?.asphere) return null;
  const arc = surface.data?.arc;
  if (arc) {
    const r = norm(sub(p, { x: arc.cx, y: arc.cy }));
    return Number.isFinite(r.x) ? { x: -r.y, y: r.x } : null;
  }
  if (!surface.a || !surface.b) return null;
  const e = sub(surface.b, surface.a), len = Math.hypot(e.x, e.y);
  return len > 1e-12 ? { x: e.x / len, y: e.y / len } : null;
}

// The beam envelope of every source set to draw it (step G2), added to the
// drawables: on each segment of a traced path that carries light and a beam
// parameter, the band ±w(z) about the central ray (beamOnPathSegment, the
// beam the probe and the zoom read) and its edges. "Envelope" fills the band in
// place of the rays' fill wherever the beam is defined; where it is not
// (past a diffuser, a clipping edge or a recombination, on a stretch whose
// light the readouts decline), the rays stay drawn, so no light disappears
// from the drawing. "Both" draws the band's edges, dashed, over the rays,
// as "Envelope" does on a stretch an edge clips part-way or whose ending
// element clips the beam with its rim (light may go round it).
//
// The rays' fill is replaced only on the same route: within one emission,
// the same interactions before the segment and the same one ending it, so
// a sampling ray that misses what stops the central ray keeps its fill.
// Branches of one source at one wavelength that travel together and overlap
// recombine, as the readouts say: a band stops where that overlap begins.
const RECOMBINE_RAD = 0.1;
// Where along stretch `p` it first overlaps stretch `q` by the readouts'
// rule (beamAtPoint): across the beam, closer than CLIP_RADII (w_p + w_q),
// with the local radii, over the part of `p` that `q` runs beside; or null.
// On either side of the point where their axes cross, the lateral distance
// is linear in s and the radii convex, so h(s) = CLIP_RADII (w_p + w_q) −
// distance is convex there: it turns positive at most once, found by
// bisection between a point where it is not and one where it is.
function firstOverlap(p, q) {
  const sq0 = dot(sub(p.a, q.a), q.d), sq1 = dot(p.d, q.d);
  const l0 = cross(sub(p.a, q.a), q.d), l1 = cross(p.d, q.d);
  // Each arm only as far as it carries a Gaussian beam.
  let lo = 0, hi = p.validEnd;
  if (Math.abs(sq1) > 1e-12) {
    const x = -sq0 / sq1, y = (q.validEnd - sq0) / sq1;
    lo = Math.max(lo, Math.min(x, y));
    hi = Math.min(hi, Math.max(x, y));
  } else if (sq0 < 0 || sq0 > q.validEnd) return null;
  if (!(hi > lo)) return null;
  const h = s => CLIP_RADII * (p.w(s) + q.w(sq0 + sq1 * s)) - Math.abs(l0 + l1 * s);
  const cuts = [lo, hi];
  if (Math.abs(l1) > 1e-12) {
    const crossing = -l0 / l1;
    if (crossing > lo && crossing < hi) cuts.splice(1, 0, crossing);
  }
  for (let i = 0; i < cuts.length - 1; i++) {
    let a = cuts[i], b = cuts[i + 1];
    if (h(a) > 0) return a;
    if (!(h(b) > 0)) continue;
    for (let k = 0; k < 60 && b - a > 1e-9 * Math.max(1, p.length); k++) {
      const m = (a + b) / 2;
      if (h(m) > 0) b = m; else a = m;
    }
    return b;
  }
  return null;
}
function clipsAtVertex(track, vertex) {
  const issue = track.declines?.find(d => d.from === vertex)?.issue || (track.issueVertex === vertex ? track.issue : null);
  return Boolean(issue?.clip);
}
// Every straight stretch of every propagated path, with how far along it
// the beam stays Gaussian: up to the first edge that clips it (`clipAt`)
// and up to where another arm of the same light begins to overlap it
// (`overlapAt`), each null when nothing ends it. For every source, whatever
// it draws: the zoom asks too. Dark segments are kept to tell whether a lit
// one recombines with them (coherent grouping can give one path of an
// interferometer's output all the power and its partner none), and an arm
// counts only as far as it carries a Gaussian beam.
function classifyBeamStretches(tracks) {
  stretchesOf = new WeakMap();
  const stretches = [];
  for (const track of tracks) {
    const path = track.path;
    if (path.hidden) continue;
    const pts = path.pts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const lit = path.segmentPowers?.[i] > LIT_W;
      const segment = beamOnPathSegment(path, i);
      if (!segment) continue;
      const a = pts[i], b = pts[i + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(length > 1e-6)) continue;
      const shape = beamFromQ(segment.q, { wavelengthNm: segment.wavelengthNm, m2: segment.m2, index: segment.index });
      if (!shape) continue;
      const w = s => shape.waistUm / 1000 * Math.sqrt(1 + ((s - shape.waistAheadMm) / shape.rayleighMm) ** 2);
      const clipAt = segment.clipAt(length);
      const stretch = {
        track, path, i, a, b, d: segment.d, length, shape, lit, w, clipAt, validEnd: clipAt ?? length,
        sourceId: track.seed.sourceId, wavelengthNm: segment.wavelengthNm, overlapAt: null,
      };
      stretches.push(stretch);
      if (!stretchesOf.has(path)) stretchesOf.set(path, new Map());
      stretchesOf.get(path).set(i, stretch);
    }
  }
  // Recombination, by the readouts' rule: the same light (one source, one
  // wavelength) travelling together, within 0.1 rad, and overlapping.
  for (let m = 0; m < stretches.length; m++) {
    for (let n = m + 1; n < stretches.length; n++) {
      const p = stretches[m], q = stretches[n];
      if (p.path === q.path || p.sourceId !== q.sourceId || !(Math.abs(p.wavelengthNm - q.wavelengthNm) < 1e-3)) continue;
      if (!(dot(p.d, q.d) > Math.cos(RECOMBINE_RAD))) continue;
      for (const [x, y] of [[p, q], [q, p]]) {
        const at = firstOverlap(x, y);
        if (at !== null && (x.overlapAt === null || at < x.overlapAt)) x.overlapAt = at;
      }
    }
  }
  return stretches;
}
function drawBeamEnvelopes(stretchList, elements, drawables) {
  const byId = new Map(elements.map(el => [el.id, el]));
  const stretches = [];
  for (const base of stretchList) {
    const origin = byId.get(base.path.originId);
    const display = beamDisplayOf(origin);
    if (display === 'rays') continue;
    const { path, i, b, track, w, length } = base;
    const color = rayColor(path, origin.params.autoColor === false && origin.params.color ? origin.params.color : null);
    // The element that ends the stretch clips the beam with its rim when
    // the footprint does not fit on it: recorded as a decline where the
    // light goes on, checked here where the path ends on it (a block
    // smaller than the beam, which light goes round).
    const endSurface = (beamVertexSurfacesOf.get(path) || [])[i + 1];
    const endsHere = i + 1 === path.pts.length - 1 && endSurface;
    const rimClips = endsHere && Boolean(hitEdgeIssue({ surface: endSurface, hit: { p: b }, din: base.d }, w(length), lastBeamSurfaces, s => w(length + s)));
    stretches.push({ ...base, display, origin, color, clippedAtEnd: clipsAtVertex(track, i + 1) || rimClips });
  }
  const covered = new Set();
  for (const s of stretches) {
    if (!s.lit) continue;
    // Where an edge clips the beam or the arms begin to overlap, the band
    // ends; from the start of the stretch, nothing is drawn but the rays.
    const ends = [s.clipAt, s.overlapAt].filter(v => v !== null);
    const end = ends.length ? Math.min(...ends) : null;
    if (end !== null && !(end > 1e-6)) continue;
    const { path, i, a, b, display, color } = s;
    const surfacesAt = beamVertexSurfacesOf.get(path) || [];
    const face = (vertex, p) => {
      const t = surfaceTangentAt(surfacesAt[vertex], p);
      return t ? { at: p, t } : null;
    };
    const band = envelopeBand({
      start: a, d: s.d, length: end ?? s.length, shape: s.shape,
      faces: [face(i, a), end === null ? face(i + 1, b) : null],
    });
    if (!band) continue;
    // A stretch an edge clips, part-way or with the rim of the element that
    // ends it, keeps its rays (the beam is not Gaussian past the edge, and
    // light may go round it), so the band is drawn there as over rays.
    const filled = display === 'envelope' && end === null && !s.clippedAtEnd;
    if (filled) {
      drawables.push({ type: 'poly', pts: band.outline, color, opacity: beamFillOpacity(path, path.segmentIntensities?.[i] ?? path.intensity), precision: ENVELOPE_PRECISION });
    }
    const edge = filled ? { w: 1.2, opacity: 0.75 } : { w: 1.2, opacity: 0.85, dash: '5 3' };
    for (const side of [band.left, band.right]) drawables.push({ type: 'path', pts: side, color, ...edge, precision: ENVELOPE_PRECISION });
    if (!envelopeSegmentsOf.has(path)) envelopeSegmentsOf.set(path, new Set());
    envelopeSegmentsOf.get(path).add(i);
    // The rays' fill on this route is left out only where the band covers
    // the whole segment; a chopped beam keeps its chopped rays.
    const emission = emissionOfPath.get(path);
    if (filled && !path.chopped && emission !== undefined) {
      covered.add(`${emission}|${path.segmentHistories?.[i] ?? path.sig}|${path.segmentEvents?.[i] ?? null}`);
    }
  }
  let kept = 0;
  for (const d of drawables) {
    if (d.beamRoute !== undefined && covered.has(d.beamRoute)) continue;
    delete d.beamRoute;
    drawables[kept++] = d;
  }
  drawables.length = kept;
}
// A band's edges are microns apart at a tight focus: drawn and exported to
// 10 nm, where the bench's other drawables are written to 0.01 mm.
const ENVELOPE_PRECISION = 5;

// Step P3: the GDD and the group-delay spread a stretch `dr` inside a
// birefringent crystal adds, as appendPoint adds glass's (its optical path
// `oplStep` is already counted).
function addCrystalDispersion(r, dr, oplStep) {
  // At the wavelength the ray carries, as in glass: a harmonic is dispersed
  // at its own wavelength, whatever pulse record it still carries, and each
  // sample of a pulse at its own. A pulse's GDD is read at its centre sample
  // (a detector's centre hits, the probe's durationSample).
  const here = crystalStretchDispersion(r.crystalWave, r.wl, dr);
  const oplStart = r.opl - oplStep;
  if (!here) {
    if (r.pulse && !r.pulse.fieldIssue) r.pulse = { ...r.pulse, field: null, fieldIssue: CRYSTAL_PULSE_ISSUE };
    return;
  }
  const gddStart = r.gdd;
  r.gdd += here.gddFs2;
  if (r.gddTrace && r.gdd !== gddStart) {
    const last = r.gddTrace.at(-1);
    if (!last || last.opl !== oplStart || last.gdd !== gddStart) r.gddTrace.push({ opl: oplStart, gdd: gddStart, linear: false });
    r.gddTrace.push({ opl: r.opl, gdd: r.gdd, linear: true });
  }
  // The delay spread across the record's band, which only times a pulse that
  // still has that whole band; whether the crystal's data cover the light
  // that is there is checked where it enters (crystalPulseIssue).
  const lo = r.pulse?.spectrumLoNm, hi = r.pulse?.spectrumHiNm;
  const banded = Number.isFinite(lo) && Number.isFinite(hi) && hi > lo;
  const a = banded ? crystalStretchDispersion(r.crystalWave, lo, dr) : null;
  const b = banded ? crystalStretchDispersion(r.crystalWave, hi, dr) : null;
  if (a && b) {
    const spreadStart = r.groupDelayDifferenceFs;
    r.groupDelayDifferenceFs += b.delayFs - a.delayFs;
    if (r.pathPhase && !r.pathPhase.issue) {
      r.pathPhase = { ...r.pathPhase, glassGddFs2: r.pathPhase.glassGddFs2 + (r.gdd - gddStart), glassSpreadFs: r.pathPhase.glassSpreadFs + (r.groupDelayDifferenceFs - spreadStart) };
    }
    if (r.groupDelayDifferenceTrace && r.groupDelayDifferenceFs !== spreadStart) {
      const last = r.groupDelayDifferenceTrace.at(-1);
      if (!last || last.opl !== oplStart || last.value !== spreadStart) r.groupDelayDifferenceTrace.push({ opl: oplStart, value: spreadStart, linear: false });
      r.groupDelayDifferenceTrace.push({ opl: r.opl, value: r.groupDelayDifferenceFs, linear: true });
    }
  } else if (r.pathPhase && !r.pathPhase.issue) {
    r.pathPhase = { ...r.pathPhase, glassGddFs2: r.pathPhase.glassGddFs2 + (r.gdd - gddStart) };
  }
}

// ---------------- optical path and group delay (step T2) ----------------
// Every traced ray carries, beside `opl`, the optical path Σ n·L and the
// group path Σ n_g·L since its source (`pathFrom`), both in mm and both at
// one wavelength (`pathWl`): the light's own, kept through the slices a
// dispersive element cuts and replaced only where a crystal or specimen
// makes light of a new wavelength. Air is taken as vacuum (n = n_g = 1), as
// everywhere in the tracer. A catalogue glass gives n and n_g from its
// dispersion fit at pathWl; a glass with a set index has no dispersion, so
// n_g = n there, and the reading says so. A value the tracer cannot follow
// (the optical path inside a fiber, which has a group index only) becomes
// null from there on, with the reason in `pathNotes`: { text, from }, the
// note and the first segment of the ray it applies to (0 for one inherited).
export const PATH_NOTES = {
  constantIndex: 'Glass or crystal with a set index, not a catalogue material, is taken as non-dispersive: n_g = n there.',
  fiber: 'The optical path inside a fiber is not computed (a fiber is given its group index only); the group delay includes the fiber.',
  converted: 'Light converted to a new wavelength: the path before the conversion is the light that made it.',
  crystal: 'The crystal\'s data do not cover this wavelength: optical path and group delay are not computed past it.',
  insideCrystal: 'This light starts inside a beam displacer, or crosses its face within 0.05 mm of its source or of another element: optical path and group delay are not computed from there on.',
  crystalDelay: 'This wavelength is at the edge of the crystal\'s data, where its group index cannot be computed: the group delay is not given past it.',
  loop: 'A closed loop sends later round trips as well; these values are the first pass.',
  fanned: 'A dispersive element has spread the colours: this is the path of one spectral part, at the beam\'s wavelength.',
  selected: 'An element selected part of the spectrum: the values are the path of the light at the wavelength named, not of the part selected.',
  ambiguous: 'A fiber merged light of more than one route: no probe upstream is compared.',
  mergedDelay: 'A fiber merged light that arrived with different group delays: the group delay past it is not one value and is not given.',
};
// Couplings merged into one fiber emission agree on their group path to 1 nm.
const MERGED_PATH_TOLERANCE_MM = 1e-6;
// A catalogue glass's fit does not cover the wavelength: its index is not
// known there, so the paths are not computed from it on.
const outOfRangeNote = (id, wl) => {
  const range = glassWavelengthRange(id);
  return `The glass's dispersion fit covers ${range ? `${range[0]}–${range[1]} nm` : 'other wavelengths'}, not ${Number(wl.toFixed(1))} nm: optical path and group delay are not computed past it.`;
};
// Elements that make light of a new wavelength (step T2): a converting
// crystal, a specimen's emission, a parametric stage.
const CONVERTING_KINDS = new Set(['transmit', 'specimen', 'fluor', 'opoin', 'opapump', 'opaseed']);
const convertsLight = surface => CONVERTING_KINDS.has(surface?.kind)
  && (surface.kind !== 'transmit' || (surface.data?.convert && surface.data.convert !== 'none'));

function addPathNote(r, text) {
  if (!Array.isArray(r.pathNotes)) r.pathNotes = [];
  if (!r.pathNotes.some(note => note.text === text)) {
    r.pathNotes = [...r.pathNotes, { text, from: Math.max(0, (r.pts?.length || 1) - 1) }];
  }
}
// The notes a child starts with: all of its parent's, from its own start.
const inheritedPathNotes = notes => (Array.isArray(notes) ? notes.map(note => ({ text: note.text, from: 0 })) : []);

// The phase and group indices of the medium a ray is in, at its path
// wavelength.
function pathIndices(r) {
  if (r.mediumMaterial) {
    const n = glassIndexUnbucketed(r.mediumMaterial, r.pathWl);
    const ng = glassGroupIndex(r.mediumMaterial, r.pathWl);
    if (Number.isFinite(n) && Number.isFinite(ng)) return { n, ng, assumed: false };
  }
  const n = Math.min(3, Math.max(1, r.ior || 1));
  return { n, ng: n, assumed: n > 1 + 1e-12 };
}

// Inside a birefringent crystal (step P3) both come from the plane wave's
// spectral phase ψ(ω) = (ω/c)·N(ω)·Δr along the stretch: N·Δr, and c·dψ/dω.
// The extraordinary wave's index then goes with its direction, and its walk-off
// is counted.
function addCrystalPath(r, dr) {
  const wave = r.crystalWave;
  const N = waveAtWavelength(wave, r.pathWl);
  // The derivative needs the data a little way past the wavelength, the
  // optical path only at it.
  const here = N && crystalStretchDispersion(wave, r.pathWl, dr);
  if (!here) {
    addPathNote(r, N ? PATH_NOTES.crystalDelay : PATH_NOTES.crystal);
    if (!N) r.phasePathMm = null;
    r.groupPathMm = null;
  }
  if (wave.params.material === 'custom') addPathNote(r, PATH_NOTES.constantIndex);
  if (r.phasePathMm !== null) r.phasePathMm += dot(N, dr);
  if (here && r.groupPathMm !== null) r.groupPathMm += here.delayFs * 1e-6 * C_MM_PER_NS;
}

function addOpticalPath(r, length, end = null) {
  if (!(length > 0)) return;
  if (r.crystalWave && end) {
    addCrystalPath(r, sub(end, r.pts[r.pts.length - 1]));
    return;
  }
  if (r.mediumMaterial && !isWavelengthInGlassRange(r.mediumMaterial, r.pathWl)) {
    addPathNote(r, outOfRangeNote(r.mediumMaterial, r.pathWl));
    r.phasePathMm = null;
    r.groupPathMm = null;
    return;
  }
  const { n, ng, assumed } = pathIndices(r);
  if (assumed) addPathNote(r, PATH_NOTES.constantIndex);
  if (r.phasePathMm !== null) r.phasePathMm += length * n;
  if (r.groupPathMm !== null) r.groupPathMm += length * ng;
}

// Path an element adds without geometry (a delay line, a phase plate or
// modulator): the same in both, as the pulse timing takes it.
function addExtraPath(r, mm) {
  if (Number.isFinite(mm)) {
    if (r.phasePathMm !== null) r.phasePathMm += mm;
    if (r.groupPathMm !== null) r.groupPathMm += mm;
  }
  r.phasePaths.push(r.phasePathMm);
  r.groupPaths.push(r.groupPathMm);
}

// What a child ray starts with: its parent's values at the hit, moved by the
// path between the hit and a child launched away from it. A child of a new
// wavelength made from the light (a crystal's or a specimen's) evaluates the
// rest of its path at its own; a slice cut from the parent's spectrum keeps
// the parent's.
function childPathFields(r, c, shiftMm, surface) {
  const shift = Number.isFinite(shiftMm) ? shiftMm : 0;
  const notes = inheritedPathNotes(r.pathNotes);
  const newWl = c.wl !== undefined && c.wl !== r.wl;
  const slice = c.spectralCount !== undefined || Number.isFinite(c.spectralLo) || c.pathFamily !== undefined;
  // Conversion is told by the element that made the light, never by a
  // changed wavelength alone: a filter selecting part of a band is not one.
  const converted = newWl && ('sourceId' in c || convertsLight(surface));
  const note = text => { if (!notes.some(n => n.text === text)) notes.push({ text, from: 0 }); };
  if (converted) note(PATH_NOTES.converted);
  else if (newWl && !slice) note(PATH_NOTES.selected);
  const carry = v => (v === null ? null : (Number.isFinite(v) ? v : 0) + shift);
  const phasePathMm = carry(r.phasePathMm), groupPathMm = carry(r.groupPathMm);
  return {
    phasePathMm, groupPathMm, phasePaths: [phasePathMm], groupPaths: [groupPathMm],
    pathWl: converted ? c.wl : (Number.isFinite(r.pathWl) ? r.pathWl : r.wl),
    pathFrom: r.pathFrom || r.originId || r.sourceId || null,
    pathNotes: notes,
    routePrefix: r.routePrefix || '',
    fiberHops: r.fiberHops || null,
    routeAmbiguous: Boolean(r.routeAmbiguous),
  };
}

function traceRays(rays0, surfaces, couplings, writeHits, signalHits, coherent = null) {
  const done = [];
  // Genuine branches weaker than the old 2 % drawing floor, spent against
  // weakBranchBudget: what bounds the cost of tracing faint light.
  let weakBranches = 0;
  const integrationSurfaces = surfaces.filter(surface => surface.kind === 'detector' || surface.kind === 'retina');
  const missedDisplacer = displacerMissed(surfaces);
  const stack = rays0.map(r => {
    const opl = Number.isFinite(r.oplStart) ? r.oplStart : 0;
    const gdd = Number.isFinite(r.gddStart) ? r.gddStart
      : Number.isFinite(r.gdd) ? r.gdd : 0;
    const groupDelayDifferenceFs = Number.isFinite(r.groupDelayDifferenceStartFs)
      ? r.groupDelayDifferenceStartFs
      : Number.isFinite(r.groupDelayDifferenceFs) ? r.groupDelayDifferenceFs : 0;
    const visualizesDispersion = Boolean(r.pulse);
    // Step T2: the optical path and the group path since the source, apart
    // from `opl` (which times the pulses and is left as it was).
    const phasePathMm = r.pathStart ? r.pathStart.phaseMm : 0;
    const groupPathMm = r.pathStart ? r.pathStart.groupMm : 0;
    return {
      ...r, opl, gdd, groupDelayDifferenceFs, pts: [{ x: r.x, y: r.y }], opls: [opl],
      phasePathMm, groupPathMm, phasePaths: [phasePathMm], groupPaths: [groupPathMm],
      pathWl: Number.isFinite(r.pathWl) ? r.pathWl : r.wl,
      pathFrom: r.pathFrom || r.originId || r.sourceId || null,
      pathNotes: inheritedPathNotes(r.pathNotes),
      // Sparse local-GDD events exist only for pulses whose duration the app
      // can honestly derive. `linear` marks propagation through real glass;
      // a lens or compressor is an instantaneous step at one optical path.
      gddTrace: visualizesDispersion ? [{ opl, gdd, linear: false }] : null,
      groupDelayDifferenceTrace: visualizesDispersion
        ? [{ opl, value: groupDelayDifferenceFs, linear: false }] : null,
      segmentIntensities: [], segmentPowers: [], segmentHistories: [], segmentMets: [], segmentEvents: [],
      sig: '', depth: 0, last: null,
      loopTrail: null, loopVia: null, loopViaPassive: false, loopTail: null,
    };
  });
  const appendPoint = (r, p, geometricLength) => {
    const length = Math.max(0, geometricLength);
    const ng = Math.min(3, Math.max(1, r.ior || 1));
    r.opl += length * ng;
    // Past a displacer's face that was not met, the path is not computed.
    if (missedDisplacer && length > 0 && missedDisplacer(r.crystalWave, r.pts[r.pts.length - 1], p)) {
      addPathNote(r, PATH_NOTES.insideCrystal);
      r.phasePathMm = null;
      r.groupPathMm = null;
    } else addOpticalPath(r, length, p);
    // The phase path of a split pulse's sample, in glass from the exact
    // curve (as its refraction is).
    if (r.pathPhase && !r.pathPhase.issue) {
      const n = r.mediumMaterial ? glassIndexUnbucketed(r.mediumMaterial, r.wl) : ng;
      r.pathPhase = { ...r.pathPhase, pathMm: r.pathPhase.pathMm + length * (Number.isFinite(n) ? n : ng) };
    }
    // Step P3: inside a birefringent crystal, the GDD and the delay spread
    // of the stretch come from the plane wave's own spectral phase
    // (crystalStretchDispersion), the extraordinary wave's change of
    // direction with frequency included.
    if (r.crystalWave && length > 0) addCrystalDispersion(r, sub(p, r.pts[r.pts.length - 1]), length * ng);
    if (r.mediumMaterial) {
      const oplStart = r.opl - length * ng;
      const gddStart = r.gdd;
      const materialGVD = glassGVD(r.mediumMaterial, r.wl);
      if (Number.isFinite(materialGVD)) r.gdd += length * materialGVD;
      if (r.gddTrace && r.gdd !== gddStart) {
        const last = r.gddTrace.at(-1);
        if (!last || last.opl !== oplStart || last.gdd !== gddStart) {
          r.gddTrace.push({ opl: oplStart, gdd: gddStart, linear: false });
        }
        r.gddTrace.push({ opl: r.opl, gdd: r.gdd, linear: true });
      }
      const lo = r.pulse?.spectrumLoNm, hi = r.pulse?.spectrumHiNm;
      const spreadStart = r.groupDelayDifferenceFs;
      const delayDifference = glassGroupDelayDifferenceFs(r.mediumMaterial, lo, hi, length);
      if (Number.isFinite(delayDifference)) r.groupDelayDifferenceFs += delayDifference;
      if (r.pathPhase && !r.pathPhase.issue) {
        r.pathPhase = {
          ...r.pathPhase,
          glassGddFs2: r.pathPhase.glassGddFs2 + (r.gdd - gddStart),
          glassSpreadFs: r.pathPhase.glassSpreadFs + (r.groupDelayDifferenceFs - spreadStart),
        };
      }
      if (r.groupDelayDifferenceTrace && r.groupDelayDifferenceFs !== spreadStart) {
        const last = r.groupDelayDifferenceTrace.at(-1);
        if (!last || last.opl !== oplStart || last.value !== spreadStart) {
          r.groupDelayDifferenceTrace.push({ opl: oplStart, value: spreadStart, linear: false });
        }
        r.groupDelayDifferenceTrace.push({
          opl: r.opl, value: r.groupDelayDifferenceFs, linear: true,
        });
      }
    }
    r.segmentIntensities.push(r.intensity);
    r.segmentPowers.push(r.power);
    r.segmentHistories.push(r.sig);
    r.segmentMets.push(r.met || '');
    r.segmentEvents.push(null);
    r.pts.push(p);
    r.opls.push(r.opl);
    r.phasePaths.push(r.phasePathMm);
    r.groupPaths.push(r.groupPathMm);
  };
  while (stack.length) {
    const r = stack.pop();
    for (; ;) {
      if (r.depth > MAX_DEPTH) {
        markIncompleteCoherence(r, 'coherent path exceeded the trace-depth budget');
        // Light the depth limit stops is not dropped silently: a cavity can
        // outlast it with power to spare.
        noteWeakLightShortfall(r, r.power, coherent);
        break;
      }
      const { hit, passed: pickoffsPassed } = nearestMetHit(r, surfaces);
      // A weak branch that directly reaches a detector/sample is always
      // recorded, however faint.
      const measuredNext = LOW_POWER_MEASUREMENT_SURFACES.has(hit?.surface.kind);
      const onward = hit && hit.surface.kind !== 'absorb';
      // Coherent branches are amplitudes, so their floor is far higher than
      // the power floor below. A coherent branch that drops under it before
      // another optical interaction makes its source's field sum incomplete,
      // which forces safe (incoherent) deposition at cameras. The light
      // itself carries on as ordinary power, drawn and counted like any other
      // weak beam.
      if (r.phaseValid && r.intensity < MIN_COHERENT_INT && !r.retainZeroField && !measuredNext) {
        if (!r.coherentlySuppressed && onward) {
          markIncompleteCoherence(r, 'coherent path fell below the bounded trace threshold');
        }
        r.phaseValid = false;
        r.phaseIssue = r.phaseIssue || 'coherent path fell below the bounded trace threshold';
      }
      // Weak light is part of the setup: a beam behind an ND filter, out of a
      // fiber or through a weak port is drawn and traced like any other, down
      // to a millionth of a millionth of its source. The cost is bounded by
      // the weak-branch budget below, not by hiding faint light.
      // A summed loop's branches carry more power than their drawn intensity
      // says; what they carry decides whether they are still followed.
      if (r.intensity * (r.loopSum || 1) < MIN_RETAINED_POWER_INT && !r.retainZeroField && !measuredNext) {
        if (!coherent?.dryRun && !r.evan) recordDetectorNearMisses(r, integrationSurfaces, hit?.t ?? MAXLEN);
        // What a meter would still have received on this stretch, for the
        // beam probe's power reading (final pass only).
        if (!specimenProbe && !coherent?.dryRun && Number.isFinite(r.power) && r.power > 1e-12) {
          const end = hit ? hit.p : { x: r.x + r.dx * MAXLEN, y: r.y + r.dy * MAXLEN };
          const length = Math.hypot(end.x - r.x, end.y - r.y);
          weakProbeSegments.push({
            pts: [{ x: r.x, y: r.y }, { x: end.x, y: end.y }],
            opls: [r.opl, r.opl + length * Math.min(3, Math.max(1, r.ior || 1))],
            segmentPowers: [r.power], segmentIntensities: [r.intensity], intensity: r.intensity, power: r.power,
            originId: r.originId || null, sourceId: r.sourceId || null, branch: r.branch || null,
            wl: r.wl, bw: r.bw, spec: r.spec, pol: r.pol, stokes: r.stokes, polMod: r.polMod, pulse: r.pulse,
            approximation: r.approximation || null,
          });
        }
        break;
      }
      if (!coherent?.dryRun && !r.evan) recordDetectorNearMisses(r, integrationSurfaces, hit?.t ?? MAXLEN);
      if (r.evan) {
        // evanescent (isotropic fluorescence, or a diagram point source):
        // the glow decays like 1/r² and dies within the ray's evanescent
        // range (fluorescence: 25 mm, point source: 110 mm) unless a lens /
        // objective / fiber tip collects it first. The collector must sit
        // within 1.5x that range (a small grace margin so an optic right at
        // the fade boundary still counts); otherwise the light is simply
        // gone and never reaches downstream detectors.
        // `??`, not `||`: a range of exactly zero means exhausted, and falling
        // back to the default there would hand a spent branch a fresh 22 mm.
        const EVAN_LEN = r.evanLen ?? 22;
        // How far the glow is DRAWN and how far an optic can still collect it
        // are separate: a collection lens routinely sits well outside the few
        // centimetres of visible glow, and the light is really there.
        const CAPTURE = r.captureLen ?? EVAN_LEN * 1.5;
        // Mirrors collect too. A parabolic mirror with an emitter at its focus
        // is the standard way to collimate a lamp or an arc without chromatic
        // aberration, and a collection mirror round a fluorescing sample is
        // ordinary spectroscopy -- leaving them off this list meant a point
        // source's light passed straight through any mirror as if it were not
        // there, which is what made a parabola fail to collimate it.
        // `cmirror` is the concave/convex pair, which is what an actual
        // collection mirror around a sample usually is -- leaving it out
        // would have fixed the flat and parabolic cases and left the two
        // components most likely to be used for collection still broken.
        const COLLECTORS = new Set(['lens', 'metalens', 'fiberin', 'mirror', 'cmirror']);
        // A point source is collected by a lens or a mirror -- every element
        // of those two palette categories -- or by a fiber tip, anywhere
        // within the range its user set. Other optics on the way neither
        // collect its light nor hide the collector behind them: a ray that
        // will reach a collector is ordinary light from the source on, so a
        // filter in front of the lens filters it. Only what is opaque -- a
        // blocker, a housing, a detector -- ends the search, and a ray with
        // no collector ahead of it fades without being traced further.
        // Fluorescence keeps the collector list above and the nearest hit.
        // A point source caught by every optical element is caught by the
        // first one it meets within its range, whatever that is.
        const ahead = collectorRule(r.captureMode)
          ? nearestMetHit(r, pointSourceSightline(surfaces, r.captureMode)).hit
          : null;
        const captured = collectorRule(r.captureMode)
          ? Boolean(ahead && ahead.t <= CAPTURE && collectsPointSource(ahead.surface, r.captureMode))
          : r.captureMode === 'all'
            ? Boolean(hit && hit.t <= CAPTURE && catchesPointSource(hit.surface))
            : hit && hit.t <= CAPTURE && COLLECTORS.has(hit.surface.kind);
        if (!captured) {
          // The glow of an uncollected ray stops at the first surface it
          // meets, whatever that is: drawn on through a filter it would show
          // unfiltered light behind it.
          const L = hit ? Math.min(hit.t, EVAN_LEN) : EVAN_LEN;
          appendPoint(r, { x: r.x + r.dx * L, y: r.y + r.dy * L }, L);
          r.evanFade = true;
          break;
        }
        r.evan = false; // collected: from here on it behaves like normal light
        // ...but a partial mirror only collects what it REFLECTS. Light that
        // goes through a 1%-reflective mirror was gathered by nothing, so it
        // has to keep fading; otherwise it leaves as ordinary light carrying
        // 99% of the power and reaches any detector on the bench. The
        // transmitted child inherits this.
        // The transmitted child starts AT the collector, having already used
        // up hit.t of its range. Handing it the full range again would let a
        // chain of partial mirrors walk near-field light across the bench.
        if (collectorRule(r.captureMode)) {
          // The collector may still be several optics away. Until the ray
          // gets there it carries what is left of its range, so a partial
          // mirror reached through a filter limits its leak exactly as one
          // reached directly does.
          r.sourceRange = { evanLen: EVAN_LEN, captureLen: CAPTURE, captureMode: r.captureMode };
        } else if (r.captureMode === 'all') {
          // Caught here, at hit.t. A lens, a mirror or a fiber tip collects
          // the light; anything else -- a filter, a splitter, a prism, glass
          // -- acts on it and hands on light that is still the source's
          // diverging emission, so every branch leaving it keeps only the
          // range that is left and fades again unless caught within it. A
          // partial mirror's leak keeps that range too, as in the other mode.
          // The fresh fade is never longer than the range left, so whatever
          // the drawn glow touches can still catch it.
          const captureLeft = Math.max(0, CAPTURE - hit.t);
          const left = { evanLen: Math.min(EVAN_LEN, captureLeft), captureLen: captureLeft, captureMode: 'all' };
          if (!collectsPointSource(hit.surface)) r.rangeLeft = left;
          else if (['mirror', 'cmirror'].includes(hit.surface.kind)) r.carriedEvan = left;
        } else {
          r.carriedEvan = {
            evanLen: Math.max(0, EVAN_LEN - hit.t),
            captureLen: Math.max(0, CAPTURE - hit.t),
          };
        }
        if (!coherent?.dryRun) recordDetectorNearMisses(r, integrationSurfaces, hit?.t ?? MAXLEN);
      }
      if (r.sourceRange && hit) {
        // Collected point-source light arriving at a surface. Only a mirror
        // passes light on uncollected: its transmitted branch keeps fading
        // with the range that is left. A lens has gathered what it transmits,
        // and any other optic hands the remaining range on to what leaves it.
        const left = {
          evanLen: Math.max(0, r.sourceRange.evanLen - hit.t),
          captureLen: Math.max(0, r.sourceRange.captureLen - hit.t),
          captureMode: r.sourceRange.captureMode,
        };
        r.carriedEvan = ['mirror', 'cmirror'].includes(hit.surface.kind) ? left : null;
        r.sourceRange = collectsPointSource(hit.surface, left.captureMode) ? null : left;
      }
      // Counted only now: everything above judged the pickoffs on the way by
      // the passes the ray had made when it set out.
      for (const pickoff of pickoffsPassed) r.pickoffPasses = pickoffPass(r, pickoff).passes;
      if (!hit) {
        appendPoint(r, { x: r.x + r.dx * MAXLEN, y: r.y + r.dy * MAXLEN }, MAXLEN);
        break;
      }
      appendPoint(r, { x: hit.p.x, y: hit.p.y }, hit.t);
      if (r.beamSeed) {
        if (!beamVertexOwnersOf.has(r)) beamVertexOwnersOf.set(r, []);
        beamVertexOwnersOf.get(r)[r.pts.length - 1] = surfaceOwnerId(hit.surface);
        if (!beamVertexSurfacesOf.has(r)) beamVertexSurfacesOf.set(r, []);
        beamVertexSurfacesOf.get(r)[r.pts.length - 1] = hit.surface;
      }
      const interactionKey = surfaceInteractionKey(hit.surface);
      r.segmentEvents[r.segmentEvents.length - 1] = interactionKey;
      if (hit.ambiguous && hit.surface.kind === 'refract') break;
      r.sig += `/${interactionKey}`;
      r.met = `${r.met || ''}/${metAt(hit)}`;
      const checkpoint = {
        prev: r.loopTrail, key: interactionKey, x: hit.p.x, y: hit.p.y, dx: r.dx, dy: r.dy,
        power: r.power, opl: r.opl, via: r.loopVia, viaPassive: r.loopViaPassive, state: loopState(r),
      };
      if (r.loopTail) {
        // The summing pass: a ray still following the loop stops where it
        // closes it again, its remaining power already counted. One that took
        // another branch has left the loop, carrying its share of the sum.
        const expected = r.loopTail.pass[r.loopTail.step];
        if (samePlace(checkpoint, expected) && checkpoint.via === expected.via) {
          r.loopTail = { ...r.loopTail, step: r.loopTail.step + 1 };
          if (r.loopTail.step === r.loopTail.pass.length) break;
        } else r.loopTail = null;
      } else {
        const loop = closedLoop(checkpoint, r);
        if (loop) {
          r.power /= 1 - loop.g;
          r.loopSum = (r.loopSum || 1) / (1 - loop.g);
          r.loopTail = { pass: loop.pass, step: 0 };
          if (!specimenProbe && !coherent?.dryRun) {
            loopClosures.push({ sourceId: r.originId || null, g: loop.g, interactions: loop.pass.length });
          }
        }
      }
      r.loopTrail = checkpoint;
      const phaseIssue = r.phaseValid ? carrierPhaseIssue(hit.surface) : null;
      if (phaseIssue) {
        r.phaseValid = false;
        r.phaseIssue = phaseIssue;
      }
      if (!coherent?.dryRun && hit.surface.el?.type === 'objective' && hit.surface.el?.id) {
        const objectives = Array.isArray(r.objectives) ? r.objectives : [];
        if (!objectives.some(objective => objective.id === hit.surface.el.id)) {
          r.objectives = [...objectives, {
            id: hit.surface.el.id,
            na: Number.isFinite(hit.surface.data.objectiveNA) ? hit.surface.data.objectiveNA : null,
          }];
        }
        // Every segment across the barrel face — the open pupil and the metal
        // either side of it — reports where it was struck, so the widest hit
        // is the radius of the beam that actually arrived.
        const span = hit.surface.data.pupilSpan;
        if (Array.isArray(span) && Number.isFinite(hit.u)) {
          recordObjectivePupil(
            hit.surface.el.id,
            Math.abs(span[0] + hit.u * (span[1] - span[0])),
            hit.surface.data.pupilRadius,
          );
        }
      }
      // Both specimen holders report where the beam lands, so the plain
      // sample can draw its excitation spot too; only the piezo stage writes
      // 2PP voxel marks, which its own writeVoxel flag already gates.
      const holder = hit.surface.el?.type;
      if ((holder === 'stage' || holder === 'sample') && r.writeReference) {
        if (writeHits && hit.surface.data.writeVoxel && r.pulse && !r.incoherent && !r.pulse.interferenceUnknown) {
          writeHits.push({
            stageId: hit.surface.el.id,
            x: hit.p.x,
            y: hit.p.y,
            opl: r.opl,
            pulse: { ...r.pulse },
            intensity: Math.min(1, Math.max(0, r.intensity || 0)),
          });
        }
        if (signalHits && hit.surface.data.reportHit) {
          // The generated-signal wavelength, when this surface actually
          // converts light (fluorescence emission, or SHG/THG/CARS forward
          // conversion) — used to color the excitation-spot indicator by
          // the real signal color rather than a fixed per-material color.
          let signalWl;
          if (hit.surface.kind === 'specimen') {
            // A multimodal specimen has several signal colours at once; the
            // spot shows the first channel that produces light for this ray.
            for (const c of hit.surface.data.channels || []) {
              const wl = c.kind === 'fluor' ? c.wl : specimenSignalWl(c, r.wl, hit.surface.data.incidentWls);
              if (wl > 0) { signalWl = wl; break; }
            }
          } else if (hit.surface.kind === 'fluor') {
            signalWl = hit.surface.data.wl;
          } else if (hit.surface.kind === 'transmit' && hit.surface.data.convert) {
            const conv = hit.surface.data.convert;
            signalWl = conv === 'shg' ? r.wl / 2
              : conv === 'thg' ? r.wl / 3
                : (conv === 'cars' || conv === 'custom') ? hit.surface.data.outWl
                  : undefined;
          }
          // A volume specimen marks the focus when one lies inside it.
          const inner = hit.surface.data.volume ? beamRecordFor(r, hit.surface.data.incidentBeams)?.focus : null;
          const spot = inner?.ok && inner.inside ? inner.point : hit.p;
          signalHits.push({
            stageId: hit.surface.el.id,
            x: spot.x,
            y: spot.y,
            wl: signalWl,
            sourceId: r.pulse?.sourceId,
            gddFs2: Number.isFinite(r.gdd) ? r.gdd : 0,
            pulseWidthFs: r.pulse?.pulseWidthFs,
            stretchedPulseWidthFs: pulseDurationAfterDispersion(
              r.pulse, r.gdd, r.groupDelayDifferenceFs)?.durationFs ?? null,
            wavelengthNm: r.wl,
            objectiveNA: r.objectives?.length === 1 && Number.isFinite(r.objectives[0].na)
              ? r.objectives[0].na
              : undefined,
          });
        }
      }
      if (!coherent?.dryRun && (hit.surface.kind === 'detector' || hit.surface.kind === 'retina')) {
        recordDetectorHit(r, hit);
        if (r.beamSeed || r.beamIssue) {
          if (!beamDetectorHitsOf.has(r)) beamDetectorHitsOf.set(r, []);
          beamDetectorHitsOf.get(r).push({ surface: hit.surface, p: { x: hit.p.x, y: hit.p.y }, vertex: r.pts.length - 1, power: r.power });
        }
      }
      if (hit.surface.kind === 'phaseplate') {
        // Same bookkeeping as the delay line, except the added path depends on
        // where this particular ray crossed the aperture -- which is what turns
        // a uniform port into a fringe pattern once the arms recombine.
        const peak = Math.min(20000, Math.max(0, Number(hit.surface.data.opdUm) || 0)) * 1e-3;
        if (!coherent?.dryRun) recordPhasePlateSpan(hit.surface.el?.id, hit.u);
        const extraOpl = peak * phasePlateOpdFraction(hit.surface.data.profile, hit.u);
        if (extraOpl > 0) {
          r.segmentIntensities.push(r.intensity);
          r.segmentPowers.push(r.power);
          r.segmentHistories.push(r.sig);
          r.segmentMets.push(r.met || '');
          r.segmentEvents.push(interactionKey);
          r.pts.push({ x: hit.p.x, y: hit.p.y });
          r.opl += extraOpl;
          r.opls.push(r.opl);
          addPathPhaseOpl(r, extraOpl);
          addExtraPath(r, extraOpl);
        }
      }
      if (hit.surface.kind === 'phasemod') {
        // Uniform across the aperture, unlike the phase object: every ray
        // takes the same added path, so on its own the beam is unchanged and
        // only a reference arm can reveal it.
        const extraOpl = Number(hit.surface.data.opdMm) || 0;
        if (Math.abs(extraOpl) > 0) {
          r.segmentIntensities.push(r.intensity);
          r.segmentPowers.push(r.power);
          r.segmentHistories.push(r.sig);
          r.segmentMets.push(r.met || '');
          r.segmentEvents.push(interactionKey);
          r.pts.push({ x: hit.p.x, y: hit.p.y });
          // A negative drive shortens the path; keep the total non-negative so
          // downstream arrival-time bookkeeping stays sane.
          const before = r.opl;
          r.opl = Math.max(0, r.opl + extraOpl);
          r.opls.push(r.opl);
          addPathPhaseOpl(r, r.opl - before);
          addExtraPath(r, r.opl - before);
        }
      }
      if (hit.surface.kind === 'delay') {
        const extraOpl = Math.min(100000, Math.max(0, hit.surface.data.delayMm || 0));
        if (extraOpl > 0) {
          r.segmentIntensities.push(r.intensity);
          r.segmentPowers.push(r.power);
          r.segmentHistories.push(r.sig);
          r.segmentMets.push(r.met || '');
          r.segmentEvents.push(interactionKey);
          r.pts.push({ x: hit.p.x, y: hit.p.y });
          r.opl += extraOpl;
          r.opls.push(r.opl);
          addPathPhaseOpl(r, extraOpl);
          addExtraPath(r, extraOpl);
        }
      }
      if (hit.surface.kind === 'fiberin') {
        // Step P3: the fiber's input is an element the beams of a split meet
        // at, before the connector takes the light.
        if (r.crystalBranches) recordCrystalArrival(r, hit.surface, hit.p);
        const fb = hit.surface.data.beam;
        const intoFiber = fiberEndDirection(fb.pts, hit.surface.data.end);
        const inputNA = Math.min(0.95, Math.max(0.01, fb.inputNA ?? 0.22));
        const accepted = intoFiber && dot({ x: r.dx, y: r.dy }, intoFiber) >= Math.cos(Math.asin(inputNA));
        if (couplings && fb.propagate && accepted) {
          couplings.push({
            beam: fb, end: hit.surface.data.end, wl: r.wl, bw: r.bw, spec: r.spec,
            intensity: r.intensity, power: r.power, pol: r.pol, stokes: cloneStokes(r.stokes),
            pulse: r.pulse, incoherent: r.incoherent === true, speckle: Boolean(r.speckle), sample: r.sample ?? null, opl: r.opl, gdd: r.gdd,
            crossing: { met: r.met, at: { x: hit.p.x, y: hit.p.y }, d: { x: r.dx, y: r.dy }, index: r.ior },
            groupDelayDifferenceFs: r.groupDelayDifferenceFs,
            phasePathMm: r.phasePathMm, groupPathMm: r.groupPathMm, pathWl: r.pathWl,
            pathFrom: r.pathFrom || null, pathNotes: inheritedPathNotes(r.pathNotes),
            // The route this light took to the fiber, so a probe past it can
            // still find the probe before it (step T2).
            pathRoute: `${r.routePrefix || ''}${r.branch || ''}`, routeAmbiguous: Boolean(r.routeAmbiguous),
            approximation: r.approximation || null,
            // Step P3: which beam of a crystal's split this light is, kept
            // through the fiber.
            crystalBranches: r.crystalBranches || null,
            // and the elements it met on the way, which the readings past
            // the fiber still need.
            pulseBorrowed: r.pulseBorrowed === true,
            crystalHistory: r.crystalBranches ? `${r.crystalHistory || ''}/${r.sig}` : '',
            sourceId: r.sourceId || null,
            originId: r.originId || null, paidBy: r.paidBy || null,
            coherenceLengthMm: r.coherenceLengthMm || 0,
            parametricPath: unionPath(r.parametricPath),
            bandSample: isSample(r), cuts: r.cuts || null,
            // Which two beams mixed light was made of, so that a crystal past the
            // fiber still knows it as one light.
            photons: pairOf(r) ? r.photons : null, from: [...raysOf({ ...r, photons: null })].map(([stage, those]) => [stage, [...those]]), held: ownBand(r) || (pairOf(r) ? null : [r.wl, r.wl]),
            // A summed loop's factor rides through the fiber with its power.
            loopSum: r.loopSum || 1,
            fiberHops: r.fiberHops || null,
            beamCarried: Boolean(collectingBeamSteps(r)),
          });
        }
        break; // the connector absorbs the incoming beam either way
      }
      // The collection marker applies to THIS interaction and no other: it
      // exists to tell the transmitted branch of a partial collector that it
      // was never actually gathered. Left on the ray, it would re-evanesce the
      // transmitted child of every later splitter the collected light happens
      // to meet -- a dichroic, an etalon, another partial mirror -- and that
      // light would die for no reason. The one-child fast path reuses `r`, so
      // clearing it here covers that route too.
      const carriedEvan = r.carriedEvan;
      r.carriedEvan = null;
      // Likewise the range a point-source ray keeps after an optic that caught
      // it without collecting it: it applies to what leaves this interaction.
      const rangeLeft = r.rangeLeft;
      r.rangeLeft = null;
      // A ray carrying a beam parameter keeps what the companions need to
      // follow it through this interaction (step G1).
      const beamSteps = collectingBeamSteps(r);
      const beamStep = beamSteps ? { surface: hit.surface, hit, ray: { ...r }, din: { x: r.dx, y: r.dy } } : null;
      if (r.crystalBranches) recordCrystalArrival(r, hit.surface, hit.p);
      interactionRay = r; interactionReshapesPulse = false; interactionPorts = null; interactionNormal = null;
      const children = interact(r, hit);
      reflectPolarization(r, children, interactionNormal);
      const hitNormal = interactionNormal;
      interactionNormal = null;
      const ports = interactionPorts;
      interactionPorts = null;
      const passive = passiveInteraction(hit.surface, children);
      // What a wavelength-selective element passes is the band the user chose,
      // often a thin slice of a broad source -- 1 nm of a 500 nm continuum is
      // 0.2 % of it -- so, like an AOTF line, it is held to the weak-ray floor
      // instead of being culled at the next optic.
      if (BAND_SELECTING_SURFACES.has(hit.surface.kind) && !(hit.surface.kind === 'filter' && hit.surface.data.ftype === 'nd')) {
        for (const child of children) if (!('keepWeak' in child)) child.keepWeak = true;
      }
      const reshaped = interactionReshapesPulse;
      interactionRay = null; interactionReshapesPulse = false;
      if (children.length === 0) break;
      recordCoherentArrival(r, hit, children, coherent?.arrivals);
      for (const child of children) {
        // A ray demoted to power-only (below MIN_COHERENT_INT) no longer takes
        // part in any recombination, even if an earlier planning pass, where it
        // was still coherent, left a plan entry under the same key.
        const override = r.phaseValid ? coherent?.plan?.get(coherentChildKey(r, hit.surface, child)) : null;
        if (!override) continue;
        child.intensity = override.intensity;
        child.power = override.power;
        child.phaseOffset = override.phaseOffset;
        child.fieldGroupCount = override.fieldGroupCount;
        child.retainZeroField = override.retainZeroField;
        child.coherentlySuppressed = override.coherentlySuppressed;
        if (override.spec) child.spec = override.spec;
        if (override.spectralField) {
          child.spectralField = override.spectralField;
          if (r.pulse) child.pulse = { ...r.pulse, durationUnknown: true,
            field: null, fieldIssue: RECOMBINED_PULSE_UNAVAILABLE, interferenceUnknown: true };
        }
        if (override.phaseValid === false) {
          child.phaseValid = false;
          child.phaseIssue = override.phaseIssue;
          child.approximation = override.phaseIssue;
        }
        if (override.polarizationNote && !child.approximation) child.approximation = override.polarizationNote;
      }
      // A filter, dichroic or grating order that changes the shape of a
      // pulse's spectrum changes its duration by itself, and leaves the
      // dispersion accumulated so far describing wavelengths it has removed.
      // Mark the pulse so the duration model declines downstream. Light an
      // element generated brings a pulse of its own and is left alone.
      // Light an element generated brings a pulse of its own.
      const ownPulse = new Set(children.filter(child => 'pulse' in child));
      if (reshaped && r.pulse) {
        for (const child of children) {
          if ('pulse' in child) continue;
          // The piece that survived goes with the record, so the duration can
          // be worked out from it downstream.
          const piece = pulseSpectrumPiece({ ...r, ...child }, r.pulse);
          child.pulse = { ...r.pulse, spectrumReshaped: true, filteredPieces: piece ? [piece] : null };
        }
      }
      // An AOTF channel reshapes the light it selects: inside a fanned-out
      // sample's slice, or as a spectrum of its own. The pulse's record is
      // brought up to date with the piece that leaves, on its own terms as
      // the etalon's mark is: a pulse an earlier filter reshaped is not
      // re-detected as reshaping above, and would keep the earlier filter's
      // piece for the packets drawn downstream.
      if (hit.surface.kind === 'aotf' && r.pulse && (sampleCell(r) || r.pulse.spectrumReshaped)) {
        for (const child of children) {
          const selected = 'sliceSpec' in child || ('spec' in child && child.spec && child.spec !== r.spec);
          if (!selected) continue;
          if ('pulse' in child && child.pulse !== r.pulse && !child.pulse?.spectrumReshaped) continue;
          const piece = pulseSpectrumPiece({ ...r, ...child }, r.pulse);
          child.pulse = { ...(child.pulse || r.pulse), spectrumReshaped: true, filteredPieces: piece ? [piece] : null };
        }
      }
      // The record describes the pulse train, and a ray is only one part of
      // it where the train travels as several: the wavelength samples of a
      // fanned-out band, the two sides a notch leaves, the pieces of an
      // AOTF's depleted beam. Recorded from the ray alone, each packet drawn
      // on such a part showed its own piece of the spectrum, and a pulse an
      // earlier filter had reshaped kept that filter's record. For those
      // parts the DRAWN spectrum (`trainPieces`, read by the on-beam label
      // and the packets only) is what the port's transmission leaves of the
      // whole recorded spectrum, the same for every part of the train -- and so it
      // is for any pulse an earlier element has already reshaped, which is
      // not re-detected as reshaping above. A ray that is the whole train,
      // meeting the first element to reshape it, keeps the record taken from
      // it above.
      if (ports && r.pulse) {
        const sharing = new Map();
        for (const child of children) {
          if (ownPulse.has(child)) continue;
          const key = ports.keyFor(child);
          sharing.set(key, (sharing.get(key) || 0) + 1);
        }
        // Only for light the record describes: a harmonic a crystal
        // generated still carries the pump's record, and the pump's spectrum
        // through this port says nothing about it. The ray has to be known
        // to be described by its record; the band test is a second line.
        const region = pulseBandRegion(r.pulse);
        for (const child of children) {
          if (ownPulse.has(child)) continue;
          const merged = { ...r, ...child };
          // A lone ray with its own spectrum, at the first element to reshape
          // the pulse, is the whole train: the record taken from it stands.
          if (!sampleCell(merged) && sharing.get(ports.keyFor(child)) < 2 && !r.pulse.spectrumReshaped) continue;
          if (r.pulseDescribed !== true || !region || !rayWithinPulseBand(merged, region)) continue;
          const shape = ports.shapeFor(child);
          // From the whole-train spectrum the ray already carries, if any:
          // the record itself may hold only an earlier filter's piece.
          const pieces = shape ? reshapedPulsePieces(drawnPulse(r), shape, ports.edges) : null;
          if (!pieces || !pieces.length) continue;
          // Kept beside the record, for drawing alone. The record stays as it
          // is: the OPA times its pump from it and generated light inherits
          // it, and changing it there changes what they compute.
          child.trainPieces = pieces;
        }
      }
      // An etalon's output keeps its power but not its comb (and not the
      // etalon's own transfer phase), so it is not timed from it. This is
      // marked on its own terms: a pulse an earlier filter already reshaped is
      // not re-detected as reshaping here, and must not slip past the mark.
      if (hit.surface.kind === 'etalon' && r.pulse && (reshaped || r.pulse.spectrumReshaped)) {
        for (const child of children) {
          if ('pulse' in child && child.pulse !== r.pulse && !child.pulse?.spectrumReshaped) continue;
          child.pulse = { ...(child.pulse || r.pulse), spectrumReshaped: true, etalonComb: true };
        }
      }
      // A sampled field describes one spectrum. Once an element changes the
      // spectrum or wavelength a ray carries, the field no longer applies.
      if (r.pulse?.field) {
        for (const child of children) {
          if (('spec' in child && child.spec !== r.spec) || ('wl' in child && child.wl !== r.wl)) {
            child.pulse = { ...(child.pulse || r.pulse), field: null,
              fieldIssue: 'Spectrum changed after envelope propagation; temporal field is unavailable.' };
          }
        }
      }
      const c0 = children[0];
      const nextPhase = r.pathPhase || c0.pathFamily ? nextPathPhase(r, c0, hit.surface, hit.p) : null;
      const single = children.length === 1 && !c0.tag
        && (c0.wl === undefined || c0.wl === r.wl)
        && (c0.bw === undefined || c0.bw === r.bw)
        && (c0.spec === undefined || c0.spec === r.spec)
        && !(c0.speckle && !r.speckle)
        && !(c0.chopped && !r.chopped)
        // A prism face's Fresnel polarization change continues the ray; the
        // segment it starts on is recorded so a probe reads each segment's
        // own state (segmentPolarization). Any other change splits it.
        && (c0.faceStokes || !('pol' in c0 && c0.pol !== r.pol))
        && (c0.faceStokes || !('stokes' in c0))
        && !('polMod' in c0)
        && !('spectralField' in c0)
        && !('approximation' in c0)
        && !('pulse' in c0) // state changes split so probes read each segment
        && !('trainPieces' in c0) // and so does a change to what is drawn
        // Light that fades again from here starts a new ray: a fading glow is
        // drawn from its ray's last point, and must not take the caught leg
        // behind it along.
        && !rangeLeft
        // Generated light starts a path of its own, also where it lands on the
        // wavelength that made it: what a path is holds for all of it, and a
        // probe ahead of the element still reads the light that arrives there.
        && childPhotons(r, c0, hit.surface) === r.photons
        && childPulseBorrowed(r, c0, hit.surface) === (r.pulseBorrowed === true);
      if (single) {
        // The ray carries on as itself: whether its pulse's record still
        // describes it is asked here too.
        r.pulseDescribed = childPulseDescribed(r, c0, hit.surface.kind);
        r.pulseRoute = nextPulseRoute(r, c0, hit.surface, hitNormal);
        if (!r.pulseDescribed) r.trainPieces = null;
        r.cuts = cutsThrough(r, hit.surface.kind, ports, c0);
        if (c0.incoherent === true) r.incoherent = true;
        if (c0.intensity !== undefined && r.intensity > 0 && Number.isFinite(r.power)) {
          r.power *= c0.intensity / r.intensity;
        }
        const wasApart = coloursApart(r, r.pts.length - 1);
        r.sampleTurnRadPerNm = nextSampleTurn(r, c0, hit.surface, hit.p);
        if (r.pathPhase || c0.pathFamily) {
          r.pathPhase = nextPhase;
        }
        // The segments from here on carry colours turned apart; a probe on an
        // earlier one still reads them as the one beam they were there.
        if (!wasApart && coloursApart(r, Infinity)) r.fannedFromSegment = r.pts.length - 1;
        r.x = hit.p.x; r.y = hit.p.y;
        r.dx = c0.d.x; r.dy = c0.d.y;
        if (c0.intensity !== undefined) r.intensity = c0.intensity;
        if (c0.faceStokes) {
          r.polHistory ||= [{ from: 0, pol: r.pol, stokes: cloneStokes(r.stokes) }];
          r.polHistory.push({ from: r.pts.length - 1, pol: 'pol' in c0 ? c0.pol : r.pol, stokes: cloneStokes(c0.stokes) });
        }
        if ('pol' in c0) r.pol = c0.pol;
        if ('stokes' in c0) r.stokes = cloneStokes(c0.stokes);
        if ('medium' in c0) r.medium = c0.medium;
        if ('mediumMaterial' in c0) r.mediumMaterial = c0.mediumMaterial;
        if ('ior' in c0) r.ior = c0.ior;
        // Step P3: the wave a ray is inside a crystal, and the split record.
        if ('crystalWave' in c0) r.crystalWave = c0.crystalWave;
        if ('crystalBranches' in c0) r.crystalBranches = c0.crystalBranches;
        if (Number.isFinite(c0.phaseOffset)) r.phaseOffset = c0.phaseOffset;
        else if (Number.isFinite(c0.phaseShift)) r.phaseOffset = (r.phaseOffset || 0) + c0.phaseShift;
        if (Number.isInteger(c0.fieldGroupCount)) r.fieldGroupCount = c0.fieldGroupCount;
        if ('pickoffPasses' in c0) r.pickoffPasses = c0.pickoffPasses;
        if ('retainZeroField' in c0) r.retainZeroField = Boolean(c0.retainZeroField);
        // Step P2: a glass face can leave its wavelengths' states further
        // apart than the Faraday element did (stateSpread).
        if ('polarizationSpread' in c0) r.polarizationSpread = c0.polarizationSpread;
        if ('stateSpread' in c0) r.stateSpread = c0.stateSpread;
        if (c0.phaseValid === false) {
          r.phaseValid = false;
          r.phaseIssue = c0.phaseIssue || r.phaseIssue || 'carrier phase became unavailable';
        }
        if ('gdd' in c0) {
          if (r.gddTrace && c0.gdd !== r.gdd) {
            r.gddTrace.push({ opl: r.opl, gdd: c0.gdd, linear: false });
          }
          r.gdd = c0.gdd;
        }
        if ('groupDelayDifferenceFs' in c0) {
          if (r.groupDelayDifferenceTrace && c0.groupDelayDifferenceFs !== r.groupDelayDifferenceFs) {
            r.groupDelayDifferenceTrace.push({
              opl: r.opl, value: c0.groupDelayDifferenceFs, linear: false,
            });
          }
          r.groupDelayDifferenceFs = c0.groupDelayDifferenceFs;
        }
        if (beamStep) continueBeam(r, r, beamSteps, beamStep, c0, 0, r.pts.length - 1, hit.p);
        r.loopVia = '0'; r.loopViaPassive = passive;
        r.last = hit.surface; r.depth++;
        continue;
      }
      for (const [ci, c] of children.entries()) {
        const childIntensity = c.intensity !== undefined ? c.intensity : r.intensity;
        const childRetainsWeak = r.retainWeak || Boolean(c.retainWeak);
        const childPower = c.power !== undefined ? c.power : Number.isFinite(r.power)
          ? r.power * (c.intensity !== undefined && r.intensity > 0 ? c.intensity / r.intensity : 1)
          : undefined;
        // Light mixed from two sources says what each of them gave.
        const childPaidBy = 'paidBy' in c ? c.paidBy : r.paidBy || null;
        // Only a genuine branch is charged. A lone child continues the ray it
        // came from rather than widening the tree -- a polarizer takes this
        // path because its output carries a tag, not because it split -- so
        // charging it would spend the budget on work that never grew. It bit
        // a sized beam through a long polarizer stack: every sample charged
        // once per stage, the 256 slots ran out, and later samples were
        // dropped, reporting 92% of the expected signal after 16 elements and
        // 68% after 20. Depth and length still bound a continuation chain.
        // What the budget cannot follow is recorded rather than silently lost.
        if (childIntensity < MIN_INT && children.length > 1) {
          if (weakBranches >= weakBranchBudget) {
            noteWeakLightShortfall({ originId: r.originId, paidBy: childPaidBy, pulse: 'pulse' in c ? c.pulse : r.pulse }, childPower, coherent);
            continue;
          }
          weakBranches++;
        }
        const ox = c.origin ? c.origin.x : hit.p.x, oy = c.origin ? c.origin.y : hit.p.y;
        // A child launched away from the hit (`origin`) says how much optical
        // path lies between the hit and its start.
        const childOpl = r.opl + (c.origin && Number.isFinite(c.oplShift) ? c.oplShift : 0);
        const childGdd = 'gdd' in c ? c.gdd : r.gdd;
        const childDelayDifference = 'groupDelayDifferenceFs' in c
          ? c.groupDelayDifferenceFs : r.groupDelayDifferenceFs;
        const inheritedRange = rangeLeft && !c.evan && !('sourceId' in c) ? rangeLeft
          : c.tag === 'T' ? carriedEvan : null;
        // Light an element generates is not the sample that made it, also at
        // the same wavelength.
        const photons = childPhotons(r, c, hit.surface);
        const sameLight = (c.wl === undefined || c.wl === r.wl) && photons === r.photons;
        // A sample of a slice has a slice of its own (`held`), also the middle one, whose
        // wavelength is that of the slice it was taken from.
        const keepsSlice = sameLight && !c.held;
        const childRay = ({
          x: ox, y: oy, dx: c.d.x, dy: c.d.y,
          // Anything that reaches here starts a new branch string: a real
          // split, and also a lone child that changes the light's state (a new
          // wavelength, spectrum, polarization or pulse). The `single` fast
          // path above is narrower than "one child" and is the only case that
          // keeps the parent's branch. Either way every sampling ray of one
          // beam takes the same route and lands on the same string, which is
          // what the grouping needs.
          branch: `${r.branch || ''}>${hit.surface.el?.id || ''}:${c.tag ?? ci}`,
          wl: c.wl !== undefined ? c.wl : r.wl,
          bw: c.bw !== undefined ? c.bw : r.bw,
          spec: 'spec' in c ? c.spec : r.spec,
          spectralContinuum: 'spectralContinuum' in c ? c.spectralContinuum
            : (sameLight
                ? r.spectralContinuum
                : Boolean(('spec' in c ? c.spec : r.spec) || (c.bw !== undefined ? c.bw : r.bw) > 0)),
          spectralWidthNm: Number.isFinite(c.spectralWidthNm) ? c.spectralWidthNm
            : keepsSlice ? r.spectralWidthNm : null,
          spectralLo: Number.isFinite(c.spectralLo) ? c.spectralLo
            : keepsSlice ? r.spectralLo : null,
          fanLo: Number.isFinite(c.fanLo) ? c.fanLo : keepsSlice ? r.fanLo : null,
          fanHi: Number.isFinite(c.fanHi) ? c.fanHi : keepsSlice ? r.fanHi : null,
          // The profile a slice was cut from stays with the slice, and goes
          // when the light gets a spectrum of its own or a new wavelength.
          sliceSpec: 'sliceSpec' in c ? (c.sliceSpec || null)
            : sameLight && !('spec' in c && c.spec) ? (r.sliceSpec || null) : null,
          spectralHi: Number.isFinite(c.spectralHi) ? c.spectralHi
            : keepsSlice ? r.spectralHi : null,
          // Incoherent light (fluorescence, Raman) does not speckle, even
          // behind a diffuser or driven by a speckled beam.
          speckle: r.incoherent || c.incoherent ? false : c.speckle || r.speckle || false,
          // Once a dispersive optic has taken a beam apart, the pieces stay
          // apart: the flag rides along so their colour keeps being derived
          // from the wavelength each piece actually carries. Light a specimen
          // generates is new light rather than the pump taken apart, though --
          // it arrives with its own sourceId and its own tint -- so it starts
          // undispersed however the pump reached it.
          dispersed: 'sourceId' in c ? Boolean(c.dispersed) : (c.dispersed || r.dispersed || false),
          // A pattern the optic cut here starts here; one inherited from
          // upstream continues from where the parent's pattern had reached.
          chopped: c.chopped || continuedChop(r.chopped, polylineLength(r.pts)),
          // A branch that merely passed THROUGH a collector was never
          // collected, so it stays evanescent with the range it had; so does
          // every branch of an optic that caught point-source light without
          // collecting it. Light generated here is a new emitter with rules
          // of its own.
          evan: c.evan || Boolean(inheritedRange),
          evanLen: c.evanLen ?? inheritedRange?.evanLen,
          captureLen: c.captureLen ?? inheritedRange?.captureLen,
          captureMode: c.captureMode ?? inheritedRange?.captureMode,
          // The range belongs to the collected light and what continues it.
          // Light generated here -- fluorescence, with a range of its own --
          // is a new emitter and must not inherit the pump's.
          sourceRange: r.sourceRange && !c.evan ? { ...r.sourceRange } : undefined,
          pol: 'pol' in c ? c.pol : r.pol,
          stokes: 'stokes' in c ? cloneStokes(c.stokes) : cloneStokes(r.stokes),
          polMod: 'polMod' in c ? c.polMod : r.polMod,
          // An explicit per-ray drawing color, set when a specimen generates
          // a signal. It overrides the source's own fixed color, because a
          // signal at a new wavelength is not the source's light any more.
          color: 'color' in c ? c.color : r.color,
          sourceId: 'sourceId' in c ? c.sourceId : r.sourceId,
          coherenceId: r.coherenceId || null,
          spectralSource: r.spectralSource || null,
          spectralField: c.spectralField === undefined ? r.spectralField : c.spectralField,
          phaseValid: r.phaseValid === true && c.phaseValid !== false,
          phaseIssue: c.phaseIssue || r.phaseIssue || null,
          phaseOffset: Number.isFinite(c.phaseOffset) ? c.phaseOffset
            : (Number.isFinite(r.phaseOffset) ? r.phaseOffset : 0)
              + (Number.isFinite(c.phaseShift) ? c.phaseShift : 0),
          fieldGroupCount: Number.isInteger(c.fieldGroupCount)
            ? c.fieldGroupCount : (Number.isInteger(r.fieldGroupCount) ? r.fieldGroupCount : 1),
          retainZeroField: Boolean(c.retainZeroField),
          coherentlySuppressed: Boolean(c.coherentlySuppressed),
          // Deliberately not overridable by the child: a specimen's
          // fluorescence is new light with a new sourceId, but its power is
          // still a fraction of the laser that drove it.
          originId: r.originId || null,
          paidBy: childPaidBy,
          // Likewise a property of the emitting source, carried unchanged so
          // it is still known wherever the arms are eventually recombined.
          coherenceLengthMm: r.coherenceLengthMm || 0,
          medium: 'medium' in c ? c.medium : r.medium,
          mediumMaterial: 'mediumMaterial' in c ? c.mediumMaterial : r.mediumMaterial,
          spectralCount: 'spectralCount' in c ? c.spectralCount : r.spectralCount,
          keepWeak: 'keepWeak' in c ? c.keepWeak : r.keepWeak,
          ior: 'ior' in c ? c.ior : (r.ior || 1),
          // Step P3: the wave inside a beam displacer, and which beam of
          // which split this light is. The record is kept through every
          // later element, a split, a recombination and a conversion alike.
          crystalWave: 'crystalWave' in c ? c.crystalWave : (r.crystalWave || null),
          crystalBranches: 'crystalBranches' in c ? c.crystalBranches : (r.crystalBranches || null),
          crystalHistory: r.crystalHistory || '',
          // An optic that sends a band on as several samples numbers them in their tags.
          from: r.from || null, numberedBy: r.numberedBy || null,
          held: c.held || (r.held && (sameLight ? r.held : photons !== r.photons && !pairOf({ photons }) ? r.held.map(wl => wl * c.wl / r.wl) : null)),
          bandSample: c.bandSample || r.bandSample || /w\d/.test(c.tag || '') || (hit.surface.kind === 'aotf' && isSample(r)),
          cuts: cutsThrough(r, hit.surface.kind, ports, c),
          gdd: childGdd,
          pathPhase: c.newBeam ? null : nextPathPhase(r, c, hit.surface, hit.p),
          pulseRoute: nextPulseRoute(r, c, hit.surface, hitNormal),
          sampleTurnRadPerNm: nextSampleTurn(r, c, hit.surface, hit.p),
          fannedFromSegment: 0,
          // A child with a pulse of its own (light an OPO generated) carries
          // its own dispersion trace; without one it continues its parent's.
          gddTrace: ('pulse' in c ? Boolean(c.pulse) : r.gddTrace)
            ? [{ opl: childOpl, gdd: childGdd, linear: false }] : null,
          groupDelayDifferenceFs: childDelayDifference,
          groupDelayDifferenceTrace: ('pulse' in c ? Boolean(c.pulse) : r.groupDelayDifferenceTrace)
            ? [{ opl: childOpl, value: childDelayDifference, linear: false }] : null,
          pulse: 'pulse' in c ? c.pulse : r.pulse,
          // Spontaneous emission (fluorescence, Raman) is incoherent light. It
          // keeps the pump's record, which still times it for detectors, but
          // it is not drawn as a train of laser pulses, here or downstream.
          incoherent: r.incoherent === true || c.incoherent === true,
          pulseDescribed: childPulseDescribed(r, c, hit.surface.kind),
          pulseBorrowed: childPulseBorrowed(r, c, hit.surface),
          // The whole-train spectrum for drawing travels with light the
          // record describes, and with nothing else. It belongs to the record
          // it was derived from: a child that brings a record of another
          // identity (an OPO's signal, a continuum) starts without one, while
          // a copy of the same record (an AOM's, a chopper's) keeps it.
          trainPieces: !childPulseDescribed(r, c, hit.surface.kind) ? null
            : 'trainPieces' in c ? c.trainPieces
            : 'pulse' in c && pulseIdentity(c.pulse) !== pulseIdentity(r.pulse) ? null
            : (r.trainPieces || null),
          // A caveat is never cleared downstream: no later element computes
          // what the linear-only continuation left out.
          // (A caveat that says more about the same light replaces the one it
          // supersedes: a second Faraday element finding its state unknown.)
          approximation: c.replacesApproximation ? c.approximation : (r.approximation || c.approximation || null),
          // Step P2: whether a Faraday element turned this light's
          // wavelengths differently, so that its state and spectrum since are
          // averages. A polarizer does not undo it: it leaves one state, but
          // passes each wavelength by its own share, which the average
          // spectrum does not carry.
          polarizationSpread: 'polarizationSpread' in c ? c.polarizationSpread : (r.polarizationSpread || false),
          // How far its wavelengths' states lie from that average (a
          // polarizer, which leaves them all in one, sets it to zero).
          stateSpread: 'stateSpread' in c ? c.stateSpread : (r.stateSpread || 0),
          parametricPath: 'parametricPath' in c ? c.parametricPath : r.parametricPath,
          photons,
          pickoffPasses: 'pickoffPasses' in c ? c.pickoffPasses : (r.pickoffPasses || null),
          intensity: childIntensity,
          power: childPower,
          // A child can start a sampled beam of its own (an OPO spreading a
          // single-ray pump over its output diameter).
          sample: 'sample' in c ? c.sample : r.sample,
          sampleCount: 'sampleCount' in c ? c.sampleCount : r.sampleCount,
          sampleGrid: 'sampleGrid' in c ? c.sampleGrid : r.sampleGrid,
          writeReference: r.writeReference,
          objectives: Array.isArray(r.objectives) ? r.objectives.map(objective => ({ ...objective })) : [],
          hidden: r.hidden || Boolean(c.hidden),
          retainWeak: childRetainsWeak,
          pts: [{ x: ox, y: oy }],
          opl: childOpl,
          opls: [childOpl],
          ...childPathFields(r, c, c.origin && Number.isFinite(c.oplShift) ? c.oplShift : 0, hit.surface),
          segmentIntensities: [],
          segmentPowers: [],
          segmentHistories: [],
          segmentMets: [],
          segmentEvents: [],
          sig: r.sig + '/' + (c.tag || 'w'), met: `${r.met || ''}:${c.tag || 'w'}`,
          depth: r.depth + 1, last: hit.surface,
          loopTrail: r.loopTrail, loopVia: String(c.tag ?? ci), loopViaPassive: passive,
          loopTail: r.loopTail ? { ...r.loopTail } : null,
          loopSum: r.loopSum || 1,
        });
        // The beam parameter rides with each branch (step G1): the child
        // starts where this interaction leaves it.
        if (beamStep) {
          childRay.beamSeed = r.beamSeed;
          childRay.beamSeedNow = r.beamSeedNow;
          beamVertexSurfacesOf.set(childRay, [hit.surface]);
          continueBeam(childRay, r, beamSteps, beamStep, c, ci, 0, { x: ox, y: oy });
        } else if (r.beamIssue) {
          // Declined upstream: the branch carries the reason from its start.
          childRay.beamSeed = r.beamSeed;
          childRay.beamIssue = { ...r.beamIssue, atVertex: 0 };
          // ...and the wavelength of the light it carries: the one in force
          // where it was declined, or the new one a later conversion (or a
          // part of the spectrum) gives this branch.
          const held = r.beamIssueSeed || r.beamSeedNow || r.beamSeed;
          childRay.beamIssueSeed = held && c.wl > 0 && c.wl !== held.wavelengthNm ? { ...held, wavelengthNm: c.wl } : held;
        }
        branchParentOf.set(childRay, r);
        stack.push(childRay);
      }
      break;
    }
    done.push(r);
  }
  return done;
}

// What colour a ray is drawn in. One rule, because the static stroke and the
// pulse packet travelling along it are the same light and must never disagree
// -- they were resolved separately once, and drifted.
//
// A signal generated in a specimen carries its own colour and is no longer the
// source's light, so it outranks the source's fixed colour: otherwise a
// custom-coloured IR pump would paint its own green SHG red. A custom source
// colour in turn describes the user's beam. Dispersion outranks both, because
// light a dispersive optic has separated is no longer that beam, nor an
// emission band, but either of them taken apart -- and a band is a band, so a
// grating spreads it into separate colours rather than repeating one tint
// across the fan. Without that, a supercontinuum (whose default colour is the
// pale mix) fans out white where a prism fans out a rainbow.
//
// Everything here is derived from what the ray carries now, never stamped on
// it earlier, so a filter that narrows it downstream is reflected.
function rayColor(r, fixedColor) {
  if (r.color && !r.dispersed) return r.color;
  if (fixedColor && !r.dispersed) return fixedColor;
  // Undispersed broadband light is co-propagating mixed light, not a rainbow
  // painted across the beam aperture.
  if (r.bw >= 200) return MIXED_LIGHT_COLOR;
  return wavelengthToColor(r.wl);
}

// turn traced polylines into drawables (strokes / envelope strips / speckle
// grains / rainbow ribbons / chopped chunks)
// The opacity of a beam's fill between two of its sampling rays, from the
// light the segment carries; the beam envelope (step G2) uses the same.
function beamFillOpacity(ra, intensity = ra.intensity) {
  // A broadband ray split into N spectral samples is still one beam
  // where those samples coincide. Flooring every sample at the
  // single-ray minimum made eight translucent colours stack to full
  // coverage of a red-plus-violet blend, so a white supercontinuum
  // turned purple the moment it crossed any dispersive glass. Sharing
  // the floor keeps the overlap near the composite and still lets the
  // colours show where they genuinely separate.
  // 1/sqrt(N) rather than 1/N: where the samples coincide (a lens) the
  // stack is thin enough to read as the mixed light it physically is,
  // and where they separate (a prism) each colour is still drawn boldly
  // enough to be a rainbow rather than a wash.
  const siblings = Math.max(1, ra.spectralCount || 1);
  // The floor keeps a dim-but-real beam visible instead of fading it to
  // nothing. It was sized for the 2%-100% band, because MIN_INT used to
  // terminate anything weaker before it could be drawn at all. Coherent
  // cancellation now produces genuine sub-percent ports, and holding
  // those at 40% brightness draws a nearly extinguished arm as if it
  // were live -- the contradiction between figure and readout that this
  // work exists to remove. Fade the floor away below the old threshold:
  // at and above MIN_INT every previously drawable beam is untouched.
  // Weak light is drawn, though, not lost: however faint, a traced
  // beam keeps at least a tenth of a full-strength beam's opacity, or
  // an ND-attenuated beam that is part of the setup could not be seen.
  // Only a port whose power is an interference sum keeps fading, so a
  // nearly dark fringe never looks live: its faintness is the result,
  // not an attenuation the user put in.
  const fadingFloor = (0.4 / Math.sqrt(siblings))
    * Math.min(1, Math.max(0, intensity) / MIN_INT);
  const interferenceResult = ra.coherentlySuppressed || ra.fieldGroupCount > 1;
  const visibilityFloor = interferenceResult ? fadingFloor
    : Math.max(fadingFloor, MIN_VISIBLE_FRACTION / Math.sqrt(siblings));
  return 0.28 * Math.max(visibilityFloor, intensity);
}

function assembleDrawables(paths, opts, drawables) {
  const { K, isBeam, fixedColor, emission } = opts;
  // The route a piece of the rays' fill belongs to, which the beam envelope
  // may draw in its place (drawBeamEnvelopes).
  const routeOf = r => (emission === undefined ? undefined : `${emission}|${r.renderHistory}|${r.renderEvent ?? null}`);
  const colorOf = r => rayColor(r, fixedColor);
  const opOf = r => Math.max(0.25, Math.min(0.95, 0.35 + 0.6 * r.intensity));
  // Whether a ray is chunked is decided where the chunking is asked for -- by
  // the element's own flag -- and not from whether pulse packets happen to be
  // on screen. Packet drawing is live playback state: the overlay is dropped
  // in mechanics mode and whenever the time scale sits far from the pulse
  // rate, neither of which the tracer can see. Conditioning on it here made
  // the chunks vanish in exactly the case they exist for, a pulsed beam being
  // drawn as a steady line.
  const drawChopped = r => Boolean(r.chopped);
  const dashOf = r => (drawChopped(r)
    ? `${(r.chopped.period * r.chopped.duty).toFixed(1)} ${(r.chopped.period * (1 - r.chopped.duty)).toFixed(1)}`
    : undefined);
  // A dash pattern starts at the path origin, so sliding the on-window along
  // the beam is a negative offset: with the pattern shifted back by P - start,
  // the first dash lands at `start` instead of at zero.
  // `startMm` is unwrapped (see continuedChop), so fold it into one period.
  const dashOffsetOf = r => {
    if (!drawChopped(r)) return undefined;
    const P = r.chopped.period;
    const start = (((r.chopped.startMm || 0) % P) + P) % P;
    return start > 1e-9 ? Number((P - start).toFixed(3)) : undefined;
  };

  const pushRay = (r, w, opacity, thin) => {
    if (r.pts.length < 2) return;
    if (r.evanFade) {
      // evanescent glow: uncollected isotropic emission decays like 1/r²
      // and visually dies out by the end of its evanescent range
      const a = r.pts[r.pts.length - 2], b = r.pts[r.pts.length - 1];
      const col = colorOf(r), S = 6;
      // Emission is launched at a fixed drawing strength (EMISSION_DRAW_INT);
      // a weaker spot -- a volume specimen's path away from its focus --
      // glows in proportion rather than as brightly as the focus.
      const strength = Math.min(1, Math.max(0, (Number(r.intensity) || 0) / EMISSION_DRAW_INT));
      if (!(strength > 0)) return;
      for (let i = 0; i < S; i++) {
        const t0 = i / S, t1 = (i + 1) / S;
        const tm = (t0 + t1) / 2;
        // inverse-square profile, softened at r→0 so the origin stays finite:
        // full brightness at the source, ~1/20 of it at the fade boundary
        const opacity = Math.max(0.02, 0.55 / ((1 + 3.5 * tm) ** 2)) * strength;
        drawables.push({
          type: 'path', color: col, w: 1.8, opacity,
          pts: [
            { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 },
            { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 },
          ],
        });
      }
      return;
    }
    if (r.speckle) {
      if (thin && r.sample != null && r.sample % 2 === 1) return; // thin out beam speckle
      const seed = (Math.round(Math.abs(r.pts[0].x * 13 + r.pts[0].y * 29)) + (r.sample == null ? r.sig.length * 7 : r.sample) * 101) | 0;
      drawables.push({ type: 'dots', color: colorOf(r), dots: speckleDots(r.pts, thin ? 3 : 4, seed, thin ? 130 : 220) });
      return;
    }
    if (r.bw >= 200 && r.sample == null) {
      // Coincident spectral halo: spectrum is visible without implying spatial
      // separation before a prism or grating.
      drawables.push({ type: 'path', pts: r.pts, color: '#7c3aed', w: 5, opacity: 0.24, dash: dashOf(r), dashOffset: dashOffsetOf(r) });
      drawables.push({ type: 'path', pts: r.pts, color: '#f97316', w: 3.2, opacity: 0.28, dash: dashOf(r), dashOffset: dashOffsetOf(r) });
      drawables.push({ type: 'path', pts: r.pts, color: '#dbe7f5', w: 1.8, opacity: 0.95, dash: dashOf(r), dashOffset: dashOffsetOf(r) });
      return;
    }
    drawables.push({ type: 'path', pts: r.pts, color: colorOf(r), w, opacity, dash: dashOf(r), dashOffset: dashOffsetOf(r) });
  };

  if (!isBeam) {
    for (const r of paths) pushRay(r, 2, opOf(r), false);
    return;
  }
  // Beam mode is reconstructed one propagation segment at a time. Two nearby
  // samples can share an upstream route and then differ when only one clips a
  // finite optic. Pairing complete paths would erase their valid common strip;
  // segment histories let that strip continue exactly to the first differing
  // interaction without inventing a connection beyond it.
  // A chopped ray's fill is cut one segment at a time, while its dashed
  // outline runs along the whole polyline; each segment therefore carries the
  // pattern forward by the distance before it, or the fill would restart at
  // every bend the outline passes straight through.
  // A specimen's angular fan is independent of the pump's transverse grid.
  for (const r of paths) {
    if (r.sample == null) pushRay(r, 2, opOf(r), false);
  }
  const bySample = new Map();
  for (const r of paths) {
    if (r.sample === null || r.sample === undefined || r.pts.length < 2) continue;
    if (!bySample.has(r.sample)) bySample.set(r.sample, []);
    let travelled = 0;
    for (let j = 0; j < r.pts.length - 1; j++) {
      const segmentLength = Math.hypot(r.pts[j + 1].x - r.pts[j].x, r.pts[j + 1].y - r.pts[j].y);
      const intensity = r.segmentIntensities?.[j] ?? r.intensity;
      if (intensity > 1e-12) {
        bySample.get(r.sample).push({
          ...r,
          pts: [r.pts[j], r.pts[j + 1]],
          intensity,
          renderHistory: r.segmentHistories?.[j] ?? r.sig,
          renderEvent: r.segmentEvents?.[j] ?? null,
          chopped: continuedChop(r.chopped, travelled),
        });
      }
      travelled += segmentLength;
    }
  }
  const clippedPair = (ra, rb) => {
    const [a0, a1] = ra.pts, [b0, b1] = rb.pts;
    const la = Math.hypot(a1.x - a0.x, a1.y - a0.y);
    const lb = Math.hypot(b1.x - b0.x, b1.y - b0.y);
    const shared = Math.min(la, lb);
    const atLength = (a, b, length, total) => total <= 1e-9 ? a : {
      x: a.x + (b.x - a.x) * Math.min(1, length / total),
      y: a.y + (b.y - a.y) * Math.min(1, length / total),
    };
    return [[a0, atLength(a0, a1, shared, la)], [b0, atLength(b0, b1, shared, lb)]];
  };
  for (let i = 0; i < K - 1; i++) {
    const nextByHistory = new Map((bySample.get(i + 1) || []).map(r => [r.renderHistory, r]));
    for (const ra of bySample.get(i) || []) {
      if (ra.evanFade) { pushRay(ra, 0, 0, false); continue; } // fading glow, no fill
      if (ra.speckle) { pushRay(ra, 0, 0, true); continue; } // grains, no fill
      const rb = nextByHistory.get(ra.renderHistory);
      if (rb && !rb.speckle) {
        const op = beamFillOpacity(ra);
        const route = routeOf(ra);
        const [A, B] = ra.renderEvent === rb.renderEvent
          ? [ra.pts, rb.pts]
          : clippedPair(ra, rb);
        if (drawChopped(ra)) {
          const startA = ra.chopped.startMm || 0;
          const startB = rb.chopped ? rb.chopped.startMm || 0 : startA;
          for (const q of chopStrip(A, B, ra.chopped.period, ra.chopped.duty, startA, startB)) {
            drawables.push({ type: 'poly', pts: q, color: colorOf(ra), opacity: op, beamRoute: route });
          }
        } else {
          drawables.push({ type: 'poly', pts: A.concat([...B].reverse()), color: colorOf(ra), opacity: op, beamRoute: route });
        }
      }
    }
  }
  // last sample's speckle (loop above covers samples 0..K-2)
  for (const r of bySample.get(K - 1) || []) {
    if (r.speckle) pushRay(r, 0, 0, true);
  }
  // outline strokes on the outer edges of the beam only
  for (const i of [0, K - 1]) {
    for (const r of bySample.get(i) || []) {
      if (!r.speckle && !r.evanFade) drawables.push({ type: 'path', pts: r.pts, color: colorOf(r), w: 1.2, opacity: 0.7, dash: dashOf(r), dashOffset: dashOffsetOf(r), beamRoute: routeOf(r) });
    }
  }
}

function collectPulseTracks(paths, K, fixedColor, pulseTracks) {
  const centreSample = Math.floor((Math.max(1, K) - 1) / 2);
  for (const r of paths) {
    if (!r.pulse || r.pulse.interferenceUnknown || r.pts.length < 2 || r.opls?.length !== r.pts.length) continue;
    // Only laser light travels as drawn pulses: a specimen's fluorescence or
    // Raman scatter is drawn as a steady beam wherever it goes.
    if (r.incoherent) continue;
    if (r.sample !== null && r.sample !== undefined && r.sample !== centreSample) continue;
    // The beam fill skips any SEGMENT carrying no light, and the packets have
    // to agree or a train draws along a path with no beam under it. Judging
    // the whole path by its final intensity is too blunt, though: a beam
    // extinguished part way along -- by a shutter, or an AOM sending
    // everything into its other order -- is still lit up to that point, and
    // its packets belong on the lit stretch. So the track is cut where the
    // light stops rather than dropped.
    let lit = 0;
    while (lit < r.pts.length - 1
      && (r.segmentIntensities?.[lit] ?? r.intensity) > MIN_DRAWN_INTENSITY) lit++;
    if (lit < 1) continue;
    pulseTracks.push({
      pts: r.pts.slice(0, lit + 1).map(p => ({ x: p.x, y: p.y })),
      opls: r.opls.slice(0, lit + 1),
      ...(r.gddTrace ? { gddTrace: r.gddTrace.map(event => ({ ...event })) } : {}),
      ...(r.groupDelayDifferenceTrace ? {
        groupDelayDifferenceTrace: r.groupDelayDifferenceTrace.map(event => ({ ...event })),
      } : {}),
      pulse: { ...drawnPulse(r) },
      bw: r.bw || 0,
      color: rayColor(r, fixedColor),
      // The intensity of the stretch kept, not the path's final one.
      intensity: r.segmentIntensities?.[lit - 1] ?? r.intensity,
    });
  }
}

function traceWithCoherentGrouping(rays0, surfaces, couplings, writeHits, signalHits) {
  if (!rays0.some(ray => ray.phaseValid && ray.coherenceId)) {
    return traceRays(rays0, surfaces, couplings, writeHits, signalHits);
  }
  let plan = new Map();
  let converged = false;
  const broadband = rays0.some(ray => ray.spectralSource);
  for (let pass = 0; pass < MAX_COHERENT_GROUP_PASSES; pass++) {
    const arrivals = [];
    const savedProbe = specimenProbe, savedArrivals = opoArrivals;
    try {
      if (savedProbe) specimenProbe = new Map();
      opoArrivals = null;
      traceRays(rays0, surfaces, null, [], [], { plan, arrivals, dryRun: true });
    } finally { specimenProbe = savedProbe; opoArrivals = savedArrivals; }
    const next = extendCoherentPlan(arrivals, plan);
    if (coherentPlansEqual(plan, next)) { converged = true; break; }
    plan = next;
  }
  if (broadband && (!converged || rays0.some(ray => incompleteCoherenceIds.has(ray.coherenceId)))) {
    const note = 'Broadband interference unavailable: incomplete or nonconverged path trace; powers added without interference';
    return traceRays(rays0.map(ray => ({ ...ray, phaseValid: false, phaseIssue: note, approximation: note })),
      surfaces, couplings, writeHits, signalHits);
  }
  return traceRays(rays0, surfaces, couplings, writeHits, signalHits, { plan });
}

// Each beam's focus at a volume specimen, found from where all of its
// sampling rays crossed it, and whether it lies inside the specimen. Speckle
// has no focus to find. The inspector reads every beam's.
function settleFocus(surface, beams) {
  for (const beam of beams) {
    const found = beam.speckle ? { ok: false, reason: 'speckle' } : bundleFocus(beam.focusRays, beam.wl);
    beam.focus = found.ok ? { ...found, ...focusPlacement(surface, found) } : found;
    delete beam.focusRays;
  }
  if (surface.el) specimenFocusReadings.set(surface.el.id, beams.map(b => ({ wl: b.wl, ...b.focus })));
}

// Where a focus sits relative to a volume specimen: inside its rectangle or
// not, and how deep below the face the beam enters by.
function focusPlacement(surface, focus) {
  const halfThickness = Number(surface.data.halfThickness) || 0;
  const halfWidth = Number(surface.data.halfWidth) || 0;
  const { along, mid } = activeRect(surface);
  let normal = perp(along);
  if (dot(normal, focus.axis) < 0) normal = mul(normal, -1);
  const rel = sub(focus.point, mid);
  const across = dot(rel, normal), lateral = dot(rel, along);
  const inside = Math.abs(across) <= halfThickness + 1e-9 && Math.abs(lateral) <= halfWidth + 1e-9;
  return { inside, depthMm: across + halfThickness };
}

// One ray's path through a specimen's active layer: where it enters and
// leaves the layer's rectangle (no refraction is modelled, so it is straight),
// the emission spots for a signal of a given order along it, the share of the
// signal of that order this crossing generates (sectioning.js: with a focus,
// the share of the whole focal signal inside the layer, nothing when the
// layer is away from the focus; without one, all of it), and where forward
// and backward coherent signals leave from -- the point on the path nearest
// the focus, or, without a focus, the face they leave by.
// The active layer's mid-line in world space: its direction and centre. A
// side edge carries the mid-line it belongs to.
function activeRect(surface) {
  const m = surface.data?.midLine;
  const a = m && surface.el ? toWorld(surface.el, m.x1, m.y1) : surface.a;
  const b = m && surface.el ? toWorld(surface.el, m.x2, m.y2) : surface.b;
  return { along: norm(sub(b, a)), mid: mul(add(a, b), 0.5) };
}

function volumeCrossing(s, ray, hit, d, record) {
  const halfThickness = Number(s.data.halfThickness) || 0;
  const halfWidth = Number(s.data.halfWidth) || 0;
  const { along, mid } = activeRect(s);
  const normal = perp(along);
  const across = dot(d, normal), sideways = dot(d, along);
  // Where the hit is in the rectangle: on the mid-line, or on a side edge.
  const x0 = dot(sub(hit.p, mid), along), y0 = dot(sub(hit.p, mid), normal);
  // Parameter range along d (from the hit) that stays inside the rectangle.
  let lo = -Infinity, hi = Infinity;
  if (Math.abs(across) > 1e-9) {
    const a = (-halfThickness - y0) / across, b = (halfThickness - y0) / across;
    lo = Math.min(a, b); hi = Math.max(a, b);
  }
  if (Math.abs(sideways) > 1e-9) {
    const a = (-halfWidth - x0) / sideways, b = (halfWidth - x0) / sideways;
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo)) { lo = 0; hi = 0; }
  const entry = add(hit.p, mul(d, lo)), exit = add(hit.p, mul(d, hi));
  const lengthMm = hi - lo;
  const focus = record?.focus?.ok ? record.focus : null;
  const axial = point => (focus ? dot(sub(point, focus.point), focus.axis) : 0);
  const at = f => add(entry, mul(d, f * lengthMm));
  // Spots along the path: one for a path no longer than SPOT_SPACING_MM,
  // otherwise aimed at that spacing, but never more than MAX_SPOTS (so a long
  // path has them further apart).
  const parts = lengthMm <= SPOT_SPACING_MM ? 1 : Math.min(MAX_SPOTS, Math.ceil(lengthMm / SPOT_SPACING_MM) + 1);
  const spots = order => (lengthMm > 1e-9
    ? volumeEmissionPoints(order, axial(entry), axial(exit), focus, parts)
    : [{ at: 0.5, share: 1, level: 1 }]);
  // The light emitted away from the hit has travelled to (or not yet
  // reached) that point: its optical path is the hit's, shifted along the
  // ray by the distance in the specimen's medium.
  const index = Number.isFinite(ray.ior) && ray.ior > 0 ? ray.ior : 1;
  const shiftTo = point => dot(sub(point, hit.p), d) * index;
  const points = order => spots(order).map(p => {
    const origin = at(p.at);
    return { origin, oplShift: shiftTo(origin), share: p.share, level: p.level };
  });
  const share = order => (order > 1 && focus ? spots(order).reduce((sum, p) => sum + p.share, 0) : 1);
  let forward = exit, epi = entry;
  if (focus && lengthMm > 1e-9) {
    const start = axial(entry), end = axial(exit);
    const f = end > start ? Math.min(1, Math.max(0, -start / (end - start))) : 0.5;
    forward = epi = at(f);
  }
  return {
    lengthMm, points, share,
    origins: { forward, epi, forwardShift: shiftTo(forward), epiShift: shiftTo(epi) },
  };
}

// Trace everything. The static drawables remain export-safe while pulseTracks
// carry absolute optical path lengths for the canvas-only animation layer.
// One probed beam as it arrives: its train, the mean dispersion of the rays
// that drew it, and its watts. What an OPA port plans from; a crystal and a specimen
// ask pulseHere.
function arrivalRecord(beam) {
  const watts = wattsPerPower(beam);
  const mean = sum => (beam.oplWeight > 0 && Number.isFinite(sum) ? sum / beam.oplWeight : 0);
  return {
    key: beam.key, wl: beam.wl, bw: beam.bw || 0, spec: beam.spec || null, opl: beam.opl,
    pulse: beam.arrivingPulse || beam.pulse, power: beam.power, originId: beam.originId,
    gddFs2: mean(beam.gddSum), groupDelayDifferenceFs: mean(beam.spreadSum), gddRange: beam.gddRange || null,
    parametricPath: beam.parametricPath || [],
    powerW: Number.isFinite(watts) ? watts * beam.power : null,
  };
}

// Each OPA's plan, from the beams its two ports recorded in one planning
// pass. Returns a fingerprint of the plans, so traceScene can tell when a
// further pass (which lets planned OPAs emit, revealing the next stage of a
// cascade) no longer changes anything.
function planOpaElements(surfaces) {
  const plans = new Map();
  const ports = new Map();
  for (const s of surfaces) {
    if ((s.kind !== 'opapump' && s.kind !== 'opaseed') || !s.el) continue;
    const entry = ports.get(s.el.id) || { el: s.el, pumps: [], seeds: [] };
    const beams = settleProbeBeams(specimenProbe.get(s.id));
    (s.kind === 'opapump' ? entry.pumps : entry.seeds).push(...beams);
    ports.set(s.el.id, entry);
  }
  for (const [id, { el, pumps, seeds }] of ports) {
    const pumpRecords = pumps.map(arrivalRecord), seedRecords = seeds.map(arrivalRecord);
    // The element joins its two inputs itself, port on port. How each beam stands in
    // its port, and at which angle, is what is left to miss the other by.
    const inputs = ['pumpIn', 'seedIn'].map(role => opaPortLocal(role, el.params)), shift = rotPt(inputs[0].x - inputs[1].x, inputs[0].y - inputs[1].y, el.rot || 0);
    // The seed is timed where it meets the pump, as in a crystal.
    if (pumps.length === 1) seeds.forEach((seed, i) => {
      const space = spaceBetween(pumps[0], seed, { shift });
      seedRecords[i].space = space;
      if (space.lagMm && Number.isFinite(seedRecords[i].opl)) seedRecords[i].opl += space.lagMm;
    });
    const plan = planOpa(el.params, {
      pump: pumpRecords.length === 1 ? pumpRecords[0] : null, pumps: pumpRecords, seeds: seedRecords,
    });
    plan.pumpRecord = pumpRecords.length === 1 ? pumpRecords[0] : null;
    // Every beam the probe pass saw at each port, whether or not it could be
    // amplified: what the real pass checks its arrivals against.
    plan.seen = { pump: pumps, seed: seeds };
    for (const seed of plan.seeds) seed.record = seedRecords.find(r => r.key === seed.key) || null;
    plans.set(id, plan);
  }
  opaStates = plans;
  const round = x => (Number.isFinite(x) ? Number(x.toPrecision(10)) : x);
  return JSON.stringify([...plans].map(([id, plan]) => [id, plan.state, round(plan.pumpInW), round(plan.pumpOutW),
    plan.seeds.map(seed => [seed.key, seed.state, round(seed.seedW), round(seed.gainW), round(seed.idlerW)])]));
}


// `options.weakBranchBudget` overrides the per-trace budget for weak
// branches; it exists for tests of the boundary.
let traceRevision = 0;
export function getTraceRevision() { return traceRevision; }

export function traceScene(elements, beams = [], options = {}) {
  traceRevision++;
  let surfaces = buildSurfaces(elements, beams);
  // An OPO's pump is planned by tracing the scene without a plan, then again
  // with the plan found, until what reaches each OPO no longer changes it: the
  // light an earlier OPO leaves depends on its own plan. A plan that does not
  // settle is dropped. These traces are this function's own, so everything
  // below starts afresh after them.
  if (!options.opoPlanning) {
    opoPumps = new Map();
    if (surfaces.some(isOpoSurface) && elements.some(el => LASER_TYPES.has(el.type) && el.params?.temporalMode === 'pulsed')) {
      const written = () => JSON.stringify([...opoPumps].filter(([, plan]) => plan.size).map(([id, plan]) => [id, [...plan]]));
      let settled = false;
      for (let left = surfaces.filter(isOpoSurface).length + 2; left > 0 && !settled; left--) {
        const before = written();
        traceScene(elements, beams, { ...options, opoPlanning: true });
        settled = written() === before;
      }
      if (!settled) opoPumps = new Map();
      surfaces = buildSurfaces(elements, beams);
    }
  }
  const drawables = [];
  const pulseTracks = [];
  const writeHits = [];
  const signalHits = [];
  lastSignalHits = [];
  const couplings = [];
  lastPaths = [];
  lastPowerPaths = [];
  weakProbeSegments = [];
  weakLightShortfall = new Map();
  loopClosures = [];
  weakBranchBudget = Number.isInteger(options.weakBranchBudget) && options.weakBranchBudget >= 0
    ? options.weakBranchBudget : WEAK_BRANCH_BUDGET;
  hollowReadings.clear();
  detectorHits = new Map();
  pathFamilySeq = 0;
  detectorMisses = new Map();
  incompleteCoherenceIds = new Map();
  objectivePupilHits = new Map();
  phasePlateSpans = new Map();
  compressorGdd = new Map();
  metalensHits = new Map();
  if (gateTransmissionCache.size > GATE_CACHE_SIZE) gateTransmissionCache.clear();
  pulseBandRegionCache = new Map();
  coarsePortCache = new Map();
  cellSpectrumCache = new Map();
  specimenIncident = new Map();
  specimenEmissionSamples = new WeakMap();
  opoStates = new Map();
  mixSameCrossing = new Set();
  mixLeftOut = new Map();
  opaStates = new Map();
  sourceWattsById = new Map(elements
    .filter(e => registry[e.type]?.source && Number.isFinite(Number(e.params?.avgPowerW)))
    .map(e => [e.id, Math.max(0, Number(e.params.avgPowerW))]));
  supercontinuumStates = new Map();
  mixStates = new Map();
  specimenPairs = new Map();
  specimenSrsNotes = new Map();
  specimenFocusReadings = new Map();
  faradayCrossings = new Map();
  displacerCrossings = new Map();
  matchingCrossings = new Map();
  matchedSpectra = new Map();
  crystalArrivals = new Map();
  isolatorCurves = new Map();
  isolatorSpectra = new Map();
  lastBeamTracks = [];
  beamReadings = new Map();
  companionStep = options.companionStep || COMPANION_STEP;
  beamStepLists = new WeakMap();
  beamDetectorHitsOf = new WeakMap();
  beamTrackOf = new WeakMap();
  beamVertexOwnersOf = new WeakMap();
  beamVertexSurfacesOf = new WeakMap();
  envelopeSegmentsOf = new WeakMap();
  branchParentOf = new WeakMap();
  stretchesOf = new WeakMap();
  emissionOfPath = new WeakMap();
  emissionCount = 0;

  // Sources are emitted twice when a specimen needs two-colour mixing: once
  // as a cheap probe that only records which wavelengths reach each specimen
  // (the `specimenProbe` branch in interact()), then for real with that
  // knowledge attached. The tracer only ever sees one ray at a time, so
  // without the probe a CARS or SFG channel has no way to know whether a
  // second beam is present at the same spot.
  const emitSources = collect => {
  for (const el of elements) {
    const def = registry[el.type];
    if (!def || !def.source) continue;
    const p = el.params;
    const baseColor = p.autoColor === false && p.color ? p.color : wavelengthToColor(p.wavelength);
    // The scene's surfaces let a source aim at the optics in front of it (an
    // Object's "fill the first optic" fan); every other source ignores them.
    const local = def.source(el, { surfaces });
    // A ray's (wl, bw) stay the centroid/FWHM summary every part of the
    // tracer already reads; `spec` is the true shape — Gaussian for a
    // broadband laser line, flat for a supercontinuum — that wavelength-
    // selective elements and the spectrometer display integrate against.
    // Each source type's own rule for arriving at the three lives in
    // resolveSourceSpectrum(), so nothing here branches on element type.
    const { wl: srcWl, bw: srcBw, spec: srcSpec } = resolveSourceSpectrum(el.type, p);
    const support = spectrumSupport(srcSpec);
    const K = local.length;
    // A pulsed laser's emitted duration, transform limit and signed chirp
    // come from the one accessor its readouts use too.
    const timing = el.type === 'pulsedlaser' ? authoredPulseTiming(p) : null;
    const pulse = p.temporalMode === 'pulsed' ? {
      sourceId: el.id,
      avgPowerW: Number.isFinite(p.avgPowerW) ? Math.max(0, p.avgPowerW) : 0,
      repRateMHz: Math.min(1000000, Math.max(0.001, p.repRateMHz || 80)),
      // A laser's record carries exactly the duration its readout shows; the
      // accessor already bounds a transform-limited duration to its field.
      pulseWidthFs: timing && Number.isFinite(timing.durationFs) && timing.durationFs > 0 ? timing.durationFs
        : Math.min(1000000000, Math.max(1, p.pulseWidthFs || 100)),
      phaseNs: Math.min(1000000, Math.max(-1000000, p.pulsePhaseNs || 0)),
      centerWavelengthNm: srcWl,
      bandwidthNm: srcBw,
      spectrumKind: srcSpec?.kind || null,
      spectrumLoNm: support?.[0] ?? null,
      spectrumHiNm: support?.[1] ?? null,
      transformLimitFs: el.type === 'sclaser'
        ? supercontinuumTransformLimitFs(p.scMin ?? 300, p.scMax ?? 700, p.pulseShape)
        : timing?.transformLimitFs ?? null,
      pulseShape: p.pulseShape || 'gauss',
      transformLimited: timing ? timing.transformLimited : p.transformLimited === true,
      // The source's own quadratic phase, stated once here and added to the
      // path's GDD by the duration model; it is never also put on the ray.
      ...(timing && !timing.transformLimited ? {
        inputGddFs2: timing.inputGddFs2,
        inputChirp: timing.inputGddFs2 < 0 ? 'negative' : 'positive',
      } : {}),
    } : null;
    // Step G1: the beam parameter the laser starts, carried by its central
    // ray (the one that also writes voxels).
    const beamSource = sourceBeamParameter(el.type, p);
    const rays0 = local.map(r => {
      const o = toWorld(el, r.x, r.y);
      const d = rotPt(r.dx, r.dy, el.rot || 0);
      const containing = elements.filter(body => {
        const bodyDef = registry[body.type];
        return bodyDef?.containsLocal?.(body, toLocal(body, o.x, o.y));
      });
      const initialBody = containing.length === 1 ? containing[0] : null;
      const initialIor = initialBody
        ? registry[initialBody.type].refractiveIndex?.(initialBody, srcWl) || 1
        : 1;
      // Sized laser samples reconstruct one spatial mode. Broadband sources
      // opt into same-source spectral interference; legacy saved sources and
      // point rays retain power addition. Generated sources stay power-only.
      const broadbandCoherence = ['pulsedlaser', 'sclaser'].includes(el.type) && p.interference === true && srcSpec && K > 1;
      const coherenceId = K > 1 && ((el.type === 'cwlaser' && srcBw === 0 && !pulse) || broadbandCoherence) ? el.id : null;
      const initialMaterial = initialBody
        ? [initialBody.params?.glass, initialBody.params?.material].find(isDispersiveGlass) || null
        : null;
      return {
        x: o.x, y: o.y, dx: d.x, dy: d.y, wl: srcWl, bw: srcBw, spec: srcSpec, speckle: false,
        // Which optical path this light is on. Every sampling ray of one beam
        // shares it; a beamsplitter's two arms do not, so two arms of one
        // source can be told apart even when they carry the same colour.
        branch: el.id,
        spectralContinuum: Boolean(srcSpec || srcBw > 0),
        spectralWidthNm: null, spectralLo: null, spectralHi: null,
        pol: typeof p.pol === 'number' ? p.pol : undefined,
        stokes: typeof p.pol === 'number' ? linearStokes(p.pol) : null,
        pulse,
        // A source's own light is what its pulse record describes.
        pulseDescribed: Boolean(pulse),
        // One laser's pulse, on a route followed from here (nextPulseRoute).
        pulseRoute: pulse && LASER_TYPES.has(el.type) ? { order: 1, path: '' } : null,
        objectives: [],
        // A source can draw some of its rays in a colour of their own (an
        // Object's base fan); the light itself is unchanged.
        ...(r.color ? { color: r.color } : {}),
        evan: r.evan || false, evanLen: r.evanLen,
        captureLen: r.captureLen, captureMode: r.captureMode,
        medium: initialBody?.id || null, mediumMaterial: initialMaterial, ior: initialIor,
        groupDelayDifferenceFs: 0,
        intensity: 1, power: 1 / Math.max(1, K), sample: r.sample !== undefined ? r.sample : null,
        sampleCount: K,
        sampleGrid: r.sampleGrid === 'edges' ? 'edges' : null,
        coherenceId,
        spectralSource: broadbandCoherence ? srcSpec : null,
        spectralField: null,
        // Temporal coherence travels with the light: the envelope depends on
        // the path difference at the point where the arms are recombined,
        // which is only known there.
        coherenceLengthMm: Math.max(0, Number(p.coherenceLengthMm) || 0),
        phaseValid: coherenceId !== null,
        phaseIssue: coherenceId === null ? 'source does not define an enabled, reconstructable coherent field' : null,
        phaseOffset: 0,
        fieldGroupCount: 1,
        // Which source this light started from, so the spectrometer can
        // normalize each source's own contribution independently. A specimen
        // relabels sourceId when it emits a signal of its own, so `originId`
        // additionally records the element that actually put the energy into
        // the scene, and is never rewritten downstream -- that is the only id
        // a watt figure can be attributed to.
        sourceId: el.id,
        originId: el.id,
        writeReference: r.sample === undefined || r.sample === Math.floor((K - 1) / 2),
        ...(beamSource && !r.evan && (r.sample === undefined || r.sample === Math.floor((K - 1) / 2)) ? {
          beamSeed: {
            ...beamSource, q: initialIor === 1 ? beamSource.q : qFromWaist({ ...beamSource, index: initialIor }),
            p: { x: o.x, y: o.y }, d: { x: d.x, y: d.y }, n: initialIor,
            sourceId: el.id, elementId: el.id, elementName: el.label || registry[el.type]?.label || el.type,
          },
        } : {}),
      };
    });
    const allPaths = collect
      ? traceWithCoherentGrouping(rays0, surfaces, couplings, writeHits, signalHits)
      : traceWithCoherentGrouping(rays0, surfaces, couplings, [], []);
    if (!collect) continue;
    // Rays tagged hidden (a partial mirror's transmitted leak with its
    // "Display transmitted beam" toggle off) are retained by the bounded
    // weak-power trace above for correct detector/power-budget physics, but
    // stay out of every
    // visual surface: drawables, pulse animation, and the beam probe.
    const paths = allPaths.filter(r => !r.hidden);
    lastPaths.push(...paths);
    lastPowerPaths.push(...allPaths);
    const drawableStart = drawables.length;
    const emission = ++emissionCount;
    for (const r of allPaths) emissionOfPath.set(r, emission);
    assembleDrawables(paths, {
      K, isBeam: p.beamMode === 'beam', emission,
      fixedColor: p.autoColor === false && p.color ? baseColor : null,
    }, drawables);
    if (options.pointSourceCanvas && el.type === 'pointsource' && K >= POINT_SOURCE_CANVAS_THRESHOLD) {
      for (let i = drawableStart; i < drawables.length; i++) drawables[i].pointSourceCanvas = true;
    }
    // "Show pulse dynamics" is a rendering choice only: the pulse train above
    // is still traced and still gates temporal overlap downstream — skipping
    // the tracks just leaves the steady CW beam graphic in place of packets.
    if (p.showPulse !== false) {
      collectPulseTracks(paths, K, p.autoColor === false && p.color ? baseColor : null, pulseTracks);
    }
  }
  };

  // Probe whenever a signal-bearing specimen is on the table: its channels
  // may need to know the other colours present, and even a specimen with no
  // channels yet reports what illuminates it so the inspector can offer live
  // emission defaults. SHG/THG-only benches still skip it.
  const needsProbe = surfaces.some(s =>
    (s.kind === 'specimen' && (s.data.volume || (s.data.channels || []).some(channelNeedsExcitationProbe)))
    || (s.kind === 'transmit' && MIX_CONVERTS.has(s.data.convert))
    || s.kind === 'opapump' || s.kind === 'opaseed'
    || (s.kind === 'attenuate' && s.data.specimen && s.el
        && ['linear', 'nonlinear', 'resin'].includes(specimenTypeOf(s.el.params))));
  // An OPA cascade is planned stage by stage: in each pass, OPAs planned in
  // the pass before emit their outputs, so the next stage sees its seed (or
  // its pump) and is planned in turn. Passes stop when the plans no longer
  // change; a bench still changing after MAX_OPA_STAGES stages is flagged.
  const opaCount = new Set(surfaces.filter(s => s.kind === 'opapump' || s.kind === 'opaseed').map(s => s.el?.id)).size;
  const planningPasses = opaCount ? Math.min(MAX_OPA_STAGES, opaCount) + 1 : 1;
  let previousPlans = null;
  for (let pass = 0; needsProbe && pass < planningPasses; pass++) {
    specimenProbe = new Map();
    let converged = false;
    try {
      emitSources(false);
      emitFibers(false);
      for (const s of surfaces) {
        if (s.kind !== 'specimen' && !(s.kind === 'transmit' && MIX_CONVERTS.has(s.data.convert))
            && !(s.kind === 'attenuate' && s.data.specimen)) continue;
        const beams = settleProbeBeams(specimenProbe.get(probeKeyOf(s)));
        if (s.kind === 'specimen' && s.data.volume && !s.data.edge) settleFocus(s, beams);
        setIncidentBeams(s, beams);
      }
      const fingerprint = planOpaElements(surfaces);
      converged = !opaCount || fingerprint === previousPlans;
      if (!converged && pass === planningPasses - 1) {
        for (const plan of opaStates.values()) plan.cascadeUnresolved = true;
      }
      previousPlans = fingerprint;
    } finally {
      endPlanningPass();
    }
    if (converged) break;
  }
  planMixing();
  // Specimens and mixing crystals generate nothing above, where they are still
  // finding out what reaches them. Now that they know, they emit, and the
  // crystals that mix are planned again until nothing changes: both beams of a
  // pair must know of each other, or one gives power the other never lost.
  function planMixing() {
    const mixers = surfaces.filter(s => s.kind === 'transmit' && MIX_CONVERTS.has(s.data.convert));
    const count = new Set(mixers.map(s => s.el?.id)).size;
    // A crystal that mixes alone has nothing to learn here, unless what it
    // passes on comes back to it with the power it has left.
    const returning = mixers.some(s => (s.data.incidentBeams || []).some(b => b.crossing > 0));
    const crossed = generatedCrossings();
    if (!crossed.length && (!count || !(count > 1 || returning || surfaces.some(s => s.kind === 'specimen')))) return;
    const specimens = surfaces.filter(s => s.kind === 'specimen'), sourced = new Map(specimens.map(s => [s, s.data.incidentBeams || []]));
    // A beam is the same as before where its power, its arrival and its rays are: light
    // made of it can move across it while the first two stay.
    const print = beams => JSON.stringify((beams || []).map(b => {
      const rays = beamPlaces.get(b)?.rays || [], sums = [ray => ray.p.x, ray => ray.p.y, ray => ray.d.x, ray => ray.d.y, ray => ray.p.x ** 2 + ray.p.y ** 2, ray => ray.w].map(of => rays.reduce((sum, ray) => sum + of(ray), 0));
      return [b.key, rays.length, ...[b.power, b.opl, ...sums].map(x => Number((x || 0).toPrecision(10)))];
    }));
    const fingerprints = () => mixers.map(s => print(s.data.incidentBeams)), crossings = () => specimens.map(s => print(s.data.incidentBeams) + print(s.data.generatedBeams)).join();
    // Planning settles, or comes back to a state it has been in and would go
    // round for ever: a line that exists only while it does not. The crystals
    // that keep changing then pair less, or mix nothing, and planning goes on.
    // Each round does so to at least one crystal, so it ends.
    const passLimit = 4 * count + 2 * specimens.length + 4;
    let work = 0, previous = fingerprints(), before = crossings(), seen = new Map([[previous.join(), 0]]), moved = [];
    for (;;) {
      specimenProbe = new Map();
      planningEmission = true;
      try {
        emitSources(false);
        emitFibers(false);
        for (const s of mixers) setIncidentBeams(s, settleProbeBeams(specimenProbe.get(probeKeyOf(s))));
        for (const s of specimens) {
          // The beams of the sources with the power the crystals left them, without those
          // that were used up, and beside them the light made on the way.
          const arrived = settleProbeBeams(specimenProbe.get(probeKeyOf(s))), left = new Set(arrived);
          setIncidentBeams(s, sourced.get(s).filter(beam => {
            // A stimulated Raman channel on the way adds a gate to its beam's name.
            const now = arrived.find(({ key }) => key === beam.key) || arrived.find(other => left.has(other) && ungatedKey(other) === ungatedKey(beam));
            if (!now) return false;
            left.delete(now);
            Object.assign(beam, { power: now.power, intensity: now.intensity });
            beamPlaces.set(beam, beamPlaces.get(now));
            return true;
          }));
          s.data.generatedBeams = arrivedTogether([...left]);
        }
      } finally {
        endPlanningPass();
      }
      const now = fingerprints(), moving = mixers.filter((s, i) => now[i] !== previous[i]).map(s => s.el?.id);
      const crossing = crossings(), settled = crossing === before;
      previous = now;
      before = crossing;
      if (!moving.length && settled) return;
      // Light that keeps coming back through several crystals can multiply into
      // thousands of beams. Beyond MIX_PLANNING_PAIRS that has no answer in
      // reasonable time, so the crystal with the most of them mixes nothing.
      const paired = mixers.filter(s => !mixLeftOut.has(s.el?.id));
      work += paired.reduce((sum, s) => sum + s.data.incidentBeams.length ** 2 * (s.data.incidentBeams.some(b => b.gates?.length) ? GATED_PAIR_WORK : 1), 0);
      if (work > (options.mixPlanningPairs ?? MIX_PLANNING_PAIRS) && paired.length) {
        mixLeftOut.set(paired.reduce((a, b) => (b.data.incidentBeams.length > a.data.incidentBeams.length ? b : a)).el?.id, 'tooMany');
        work = 0;
        seen = new Map([[now.join(), 0]]);
        moved = [];
        continue;
      }
      moved.push(moving);
      const state = [...now, crossing].join(), known = seen.get(state);
      if (known === undefined && moved.length < passLimit) { seen.set(state, moved.length); continue; }
      // Those that changed in the cycle, or lately where none closed.
      const stuck = moved.slice(known ?? Math.floor(moved.length / 2)).flat().filter(id => !mixLeftOut.has(id));
      if (!stuck.length) return;
      const recrossed = stuck.filter(id => !mixSameCrossing.has(id) && mixers.some(s => s.el?.id === id && s.data.incidentBeams.some(b => b.crossing > 0)));
      for (const id of recrossed) mixSameCrossing.add(id);
      if (!recrossed.length) for (const id of stuck) mixLeftOut.set(id, 'unsettled');
      seen = new Map([[state, 0]]);
      moved = [];
    }
  }
  // Where light that a specimen or a crystal made crosses a specimen that needs two
  // beams. What that specimen makes of it depends on where it runs, as the crystals'
  // shares do on what reaches them, so planning settles the two together.
  function generatedCrossings() {
    const pairing = surfaces.filter(s => s.kind === 'specimen' && (s.data.channels || []).some(c => c.kind === 'shg' || c.kind === 'srs' || MIXING_KINDS.has(c.kind)));
    const makers = new Set(surfaces.filter(s => (s.kind === 'specimen' && s.data.channels?.length) || (s.kind === 'transmit' && MIX_CONVERTS.has(s.data.convert))).map(s => s.el?.id));
    return makers.size > 1 || pairing.some(s => (s.data.incidentBeams || []).some(b => /\|pass\d+$/.test(b.key))) ? pairing : [];
  }
  function setIncidentBeams(s, beams) {
    s.data.incidentBeams = arrivedTogether(beams);
    s.data.incidentWls = [...new Set(beams.map(b => b.wl))];
    if (s.el) specimenIncident.set(s.el.id, beams);
  }
  function arrivedTogether(beams) {
    for (const beam of beams) beamLists.set(beam, beams);
    return beams;
  }
  // What a planning pass recorded on the way is not a reading.
  function endPlanningPass() {
    specimenProbe = null;
    planningEmission = false;
    couplings.length = 0;
    hollowReadings.clear();
    detectorHits = new Map();
    detectorMisses = new Map();
    incompleteCoherenceIds = new Map();
    objectivePupilHits = new Map();
    phasePlateSpans = new Map();
    compressorGdd = new Map();
    metalensHits = new Map();
    mixStates = new Map();
    specimenPairs = new Map();
    specimenSrsNotes = new Map();
  }
  if (options.opoPlanning) {
    opoArrivals = new Map();
    try {
      emitSources(false);
      emitFibers(false);
      opoPumps = planOpoPumps();
    } finally { opoArrivals = null; }
    return null;
  }
  emitSources(true);

  // Planning and final tracing use the same fiber transport, including
  // coupling, loss, dispersion, spectrum changes, and parametric history.
  function emitFibers(collect) {
    // Follow chained fibers within a bounded emission budget. A feedback loop
    // must terminate, but a computational stop must never look like absorption.
    let fiberBudget = Number.isInteger(options.fiberEmissionBudget) && options.fiberEmissionBudget >= 0
      ? Math.min(options.fiberEmissionBudget, FIBER_EMISSION_BUDGET) : FIBER_EMISSION_BUDGET;
    for (let pass = 0; couplings.length; pass++) {
      let batch = withOneOffset(couplings.splice(0, couplings.length));
      // One arm of a pulse can come through more fibers than another, and so
      // some hops later. A capillary waits for it, for a few hops only: a loop
      // of fibers would keep it waiting for ever.
      const waiting = batch.filter(c => c.beam.fiberModel === 'argon');
      if (pass < CAPILLARY_WAIT_HOPS && waiting.length && waiting.length < batch.length) {
        batch = batch.filter(c => c.beam.fiberModel !== 'argon');
        couplings.push(...waiting);
      }
      // An argon capillary sees one pulse, not K ray samples: gather what
      // arrives at the same end from the same source before deriving its pulse
      // energy, so the ray count changes neither the nonlinear strength nor the
      // transmitted power. Ordinary fibers keep their per-coupling path.
      // Two arms of a pulse are two pulses there, of which the capillary shows
      // the energy together.
      const argon = new Map(), ordinary = [], { armOf, oplOf, partOf, mayBeApart } = pulseArms(batch);
      for (const coupling of batch) {
        // A capillary still sees when each ray itself arrived (`rayOpl`).
        const c = { ...coupling, opl: oplOf(coupling), rayOpl: coupling.opl, arrival: partOf(coupling) };
        if (mayBeApart(coupling)) c.pulse = { ...c.pulse, arrivalsApart: true };
        if (c.beam.fiberModel !== 'argon') { ordinary.push(c); continue; }
        const key = c.beam.id + ':' + c.end + ':' + (c.sourceId || 'cw') + armOf(c) + c.arrival;
        const prev = argon.get(key);
        if (!prev) { argon.set(key, { ...c }); continue; }
        mergeCoupling(prev, c);
      }
      // Two sources into one capillary end form no single envelope.
      const argonGroups = [...argon.values()];
      for (const c of argonGroups) {
        const beside = argonGroups.filter(other => other !== c && other.beam.id === c.beam.id && other.end === c.end);
        c.incompatibleEnvelope ||= beside.length > 0;
        const arms = beside.filter(other => other.sourceId === c.sourceId);
        if (arms.length) c.capillaryPower = [c, ...arms].reduce((sum, arm) => sum + arm.power, 0);
      }
      // Couplings merged into one emission below keep every history among them.
      // Only couplings of the same light share an emission: independent sources
      // (two CW lasers carry no pulse id to tell them apart) are keyed by the
      // source that emitted them, so one can never displace the other, and
      // light in a different state is kept apart (couplingStateKey), as are the
      // bands of one pulse: two channels of an AOTF can hold one wavelength. Of the light
      // of a fan the angles make one emission, but not the arrivals that excited it.
      const emissionKey = c => c.beam.id + ':' + c.end + ':' + Math.round(c.wl || 0) + ':' + (c.pulse?.sourceId || 'cw') + ':' + Math.round(c.opl || 0)
        + ':' + (c.originId || '') + (c.incoherent ? arrivalMarks(c.pathRoute) : '') + ':' + couplingStateKey(c) + ':' + (c.cuts ? cutsName(c.cuts) : '')
        + ':' + (c.photons ? JSON.stringify([photonKey(c), c.photons.pair?.train, c.photons.pair?.bands, c.photons.pair?.route]) : '');
      // One emission carries all the light merged into it: a beam-mode source
      // couples its 25 samples one by one, and relaunching only the first
      // delivered 1/25 of its power. Merged couplings agree on their state (the
      // key says so), so the first coupling's spectrum, polarization and
      // dispersion describe all of them.
      const emissions = new Map();
      for (const c of [...ordinary, ...argonGroups]) {
        const key = emissionKey(c) + armOf(c) + c.arrival;
        const prev = emissions.get(key);
        if (!prev) emissions.set(key, { ...c });
        else mergeCoupling(prev, c);
      }
      for (const c of emissions.values()) {
        // The fibers this light has been through, not the passes made here: a
        // capillary may have waited for light of another path. Of merged arms,
        // the one that has been through too many ends here, the other goes on.
        const within = fiberHopsOf(c).filter(([count]) => count < MAX_FIBER_HOPS);
        const share = within.length === fiberHopsOf(c).length ? 1 : within.reduce((sum, [, part]) => sum + part, 0);
        if (fiberBudget === 0 || !(share > 0)) {
          noteWeakLightShortfall(c, c.power);
          continue;
        }
        if (share < 1) {
          noteWeakLightShortfall(c, c.power * (1 - share));
          c.capillaryPower ??= c.power;
          c.power *= share;
          c.fiberHops = within.map(([count, part]) => [count, part / share]);
        }
        fiberBudget--;
        const rays0 = fiberEmissionRays(c);
        if (!rays0) continue;
        const traced = traceRays(rays0, surfaces, couplings, collect ? writeHits : [], collect ? signalHits : []);
        if (!collect) continue;
        lastPowerPaths.push(...traced);
        const paths = traced.filter(r => !r.hidden);
        lastPaths.push(...paths);
        const emission = ++emissionCount;
        for (const r of traced) emissionOfPath.set(r, emission);
        assembleDrawables(paths, { K: rays0.length, isBeam: true, fixedColor: null, emission }, drawables);
        collectPulseTracks(paths, rays0.length, null, pulseTracks);
      }
    }
  }
  emitFibers(true);
  lastBeamTracks = propagateBeams(lastPowerPaths, surfaces);
  drawBeamEnvelopes(classifyBeamStretches(lastBeamTracks), elements, drawables);
  // image formation for Object elements: locate the image of the object's
  // base and tip by tracing each through every lens on its axis using real
  // per-surface thin-lens physics (two rays per point, then intersect the
  // outgoing lines). This is correct even when the object sits off the
  // shared lens axis (tilted object planes / Scheimpflug) or exactly at a
  // focal plane, unlike a single local-axis paraxial chain.
  objectImageStates = new Map();
  for (const el of elements) {
    const def = registry[el.type];
    if (!def || !def.imaging) continue;
    const pp = el.params;
    const principal = pp.raysMode === 'fan' && pp.raysFrom === 'principal';
    if (!pp.showImage && !principal) continue;
    const u = rotPt(1, 0, el.rot || 0);       // object's forward axis
    const v = rotPt(0, -1, el.rot || 0);      // object's "up" direction
    const p0 = { x: el.x, y: el.y };
    const h0 = pp.height;
    const tip0 = add(p0, mul(v, h0));

    // Every lens on the object's own axis, in order: ideal lens planes and
    // real optics through their principal planes (object-imaging.js).
    const steps = objectImagingSteps(el, surfaces, { registry, thinFocal: s => objectThinFocal(s, pp.wavelength), wavelength: pp.wavelength });
    if (!steps || !steps.length) continue;
    const { tipY, baseY } = objectEnds(pp);

    // The three textbook rays from the tip, lens by lens: drawn, not traced.
    if (principal) {
      const color = pp.autoColor === false && pp.color ? pp.color : wavelengthToColor(pp.wavelength);
      const drawing = principalRays(steps, add(p0, mul(v, -tipY)), u, v, { maxLen: MAXLEN });
      for (const plane of drawing.planes) {
        drawables.push({ type: 'path', pts: plane.pts, color: PRINCIPAL_PLANE_COLOR, w: 1, opacity: 0.7, dash: '3 3' });
      }
      for (const ray of drawing.rays) {
        drawables.push(ray.dashed
          ? { type: 'path', pts: ray.pts, color, w: 1.4, opacity: 0.6, dash: '5 4' }
          : { type: 'path', pts: ray.pts, color, w: 1.8, opacity: 0.9 });
      }
    }
    if (!pp.showImage) continue;

    // The images of the object's base and tip after the first k lenses.
    const endImages = k => [imageOfPoint(add(p0, mul(v, -baseY)), steps, u, v, k), imageOfPoint(add(p0, mul(v, -tipY)), steps, u, v, k)];

    // What the inspector reads: each intermediate image and the final one.
    // A plate or telescope (an afocal step) inside the chain only moves the
    // image the next lens makes, so it has no line of its own.
    const stages = steps.flatMap((step, i) => (step.matrix && i < steps.length - 1 ? [] : [[step, i]])).map(([step, i]) => {
      const [b, t] = endImages(i + 1);
      const lens = step.el ? (step.el.label || registry[step.el.type]?.label || 'lens') : 'lens';
      if (!b || !t) return { lens, atInfinity: true };
      const distance = dot(sub(b, step.exit), u);
      const rise = dot(sub(t, b), v);
      return { lens, distance, real: distance > 0, upright: rise > 0, m: rise / h0 };
    });
    objectImageStates.set(el.id, { stages });

    const imgBase = imageOfPoint(p0, steps, u, v);
    const imgTip = imageOfPoint(tip0, steps, u, v);
    if (!imgBase || !imgTip) continue;
    if (Math.hypot(imgBase.x - p0.x, imgBase.y - p0.y) > MAXLEN) continue;

    const m = dot(sub(imgTip, imgBase), v) / h0;
    if (!Number.isFinite(m) || Math.abs(m) < 1e-6) continue;
    const color = pp.autoColor === false && pp.color ? pp.color : wavelengthToColor(pp.wavelength);
    // redraw the object's shape at the image plane, scaled by |m| and
    // vertically flipped when m < 0
    const sh = OBJ_SHAPES[pp.shape] || OBJ_SHAPES.arrow;
    let toWorldPt = (sx, sy) => add(add(imgBase, mul(u, sx * h0 * Math.abs(m))), mul(v, -sy * h0 * m));
    // An Object that sends its fan from the tip or the base places the shape
    // between the exact images of its two ends, so
    // the drawn tip is where the tip's rays meet even when a lens is tilted
    // against the Object (its image then leans, and the tip's image moves
    // along the axis too, not only across it). Untilted, this is the same
    // drawing as above. An Object with the fan from its middle keeps the
    // drawing it was saved with.
    if (pp.raysFrom && pp.raysFrom !== 'axis') {
      const [imgB, imgT] = endImages(steps.length);
      if (!imgB || !imgT) continue;
      toWorldPt = (sx, sy) => add(add(imgB, mul(sub(imgT, imgB), 0.5 - sy)), mul(u, sx * h0 * Math.abs(m)));
    }
    for (const ln of sh.lines) {
      drawables.push({ type: 'path', pts: ln.map(q => toWorldPt(q[0], q[1])), color, w: 2.2, opacity: 0.85, dash: true });
    }
    for (const pg of sh.polys) {
      drawables.push({ type: 'poly', pts: pg.map(q => toWorldPt(q[0], q[1])), color, opacity: 0.85 });
    }
  }

  invalidateIncompleteCameraFields();
  lastSignalHits = signalHits;
  // `paths` is the traced rays the drawables were made from, for a zoom
  // that finds where they focus.
  return { drawables, pulseTracks, writeHits, signalHits, paths: lastPaths };
}

export function traceAll(elements, beams = []) {
  return traceScene(elements, beams).drawables;
}
