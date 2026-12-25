// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Right-hand inspector: edit properties of the selected element or manual beam.

import { statedScopes } from './readout-scope.js';
import { state, changed, pushUndo, findSelected } from './state.js';
import { emissionRayCount, emissionRayCountAfterKindChange, EMISSION_RAY_LIMITS } from './emission.js';
import { MAX_AOTF_CHANNELS, newAotfChannel, normalizeAotfChannels } from './aotf.js';
import {
  registry, cameraProfileSVG, cameraReadingState, newShaperLayer, MAX_SHAPER_LAYERS, getElementMeta, getDirectManipulation, resolveDisplaySensor,
  newSampleChannel, MAX_SAMPLE_CHANNELS, MIXING_KINDS, EPI_CAPABLE_KINDS, sampleChannels, sampleChannelIndices,
  signalKindsFor, specimenTypeOf, channelWarning, defaultEmissionWl, drivingExcitationWl,
  EMISSION_ORDER, ISOTROPIC_KINDS, RAMAN_MATERIALS, MODIFIER_KINDS, TWO_BEAM_KINDS,
  FLUOROPHORES, fluorophoreSpec, normalizeSupercontinuumParams,
  isVolumeSpecimen, isRotatable, estimateText, drawnRaysText, bandCentreText,
} from './elements.js';
import { detectorReading, fiberReading, specimenIncidentWls, specimenIncidentBeams, signalHitsFromLastTrace, weakLightShortfallFromLastTrace, mixingLeftOutFromLastTrace, MIXING_LEFT_OUT_NOTE, mixingSameCrossingFromLastTrace, MIXING_SAME_CROSSING_NOTE } from './raytrace.js';
import { envelopeAutocorrelation } from './pulse-field.js';
import { NONLINEAR_ORDER } from './sectioning.js';
import { normalizeZoomParams } from './zoom.js';
import { pulseTransmissionAt } from './pulses.js';
import {
  FIBER_PROPAGATION_FIELDS, normalizeFiberDispersion, HOLLOW_CORE_FIELDS, normalizeHollowCore,
  CAPILLARY_LOSS_MODELS, EXTRA_LOSS_FIELD,
} from './fiber.js';
import {
  autocorrelationReading, crossCorrelationReading, crossCorrelationPair, crossScopeHalfSpanFs,
  bestScopeSpanPs, DEFAULT_SCOPE_SPAN_PS, AUTO_SCOPE_SPAN, sampledAutocorrelationReading,
} from './glass.js';
import { enhancedReading, pmtVerdict } from './detector-measurements.js';
import { formatPowerMw } from './probe.js';
import { transformLimitedBandwidthNm } from './spectrum.js';
import { buildTwoPhotonHandoffUrl, twoPhotonHandoffCandidates } from './two-photon-handoff.js';
import {
  OBJECTIVE_MEDIA, normalizeObjectiveParams, objectiveMediumKey, objectiveWorkingDistance,
} from './objective.js';
import { immersionCouplingStatus } from './immersion.js';
import { esc, formatSignal } from './util.js';
import { poincarePoint, poincareSphereSVG } from './poincare.js';
import { WIKI_TYPES } from './wiki-types.js';
import { GLASS_OPTIONS } from './glass.js';
import {
  AIR, MAX_SURFACE_ROWS, ROW_RADIUS_MAX, ROW_THICKNESS_MAX, ROW_THICKNESS_MIN,
  ROW_STOP_DIAMETER_MIN, normalizeSurfaceTable, nullSurfaceTableAxialColour, surfaceRowsOf,
} from './lensgroup.js';

let panel;
let undoArmed = false; // push one undo snapshot per editing session
let controlSerial = 0;
const sectionState = new Map();

// Round a computed transform-limited value to a sane display precision —
// the raw TBP formulas return long floats that read as noise in a text field.
function roundSig(value, sig = 4) {
  if (!Number.isFinite(value) || value === 0) return value;
  const magnitude = Math.pow(10, sig - Math.ceil(Math.log10(Math.abs(value))));
  return Math.round(value * magnitude) / magnitude;
}

export function initInspector(el) { panel = el; }

// Committing one of these keys changes which controls belong on the panel, so
// the inspector is rebuilt rather than left describing the previous mode. Most
// of them gate a param's show() predicate; a few (sensorId, specimenType,
// preset, mode, sync, temporalMode) swap the param list itself.
//
// An element whose params include a readout or derived value already rebuilds
// on every commit (see the end of applyInput), so it can never go stale. This
// list is what covers the rest — and test/inspector-conditional-params.test.js
// audits the registry against it, so a new conditional param on an element
// without a readout fails the suite instead of silently hiding its controls
// until the user reselects the element.
export const REBUILD_ON_COMMIT_KEYS = [
  'dtype', 'ftype', 'surfaceModel', 'beamMode', 'autoColor', 'convert', 'bwMode', 'temporalMode',
  'raysMode', 'zeroOrder', 'modulate', 'modShape', 'mode', 'scanMode', 'moveMode',
  'transmitExc', 'specimenType', 'resinFluorescence', 'voxelPreview', 'pzMode', 'showSignalSpot',
  'sensorId', 'refl', 'transformLimited', 'rangeMode', 'driveMode', 'switchMode',
  'extension', 'immersion', 'preset', 'material', 'showDepleted', 'modMode',
  'measurementMode', 'prop', 'sync', 'sourceKind', 'shape', 'scaleBar', 'connectors',
  'scaleBarDirection', 'aim', 'showImage', 'raysFrom',
];

// A param is presentation when it says so, or -- for one that is physical in
// some modes only, such as a specimen's thickness -- when it says so for these
// params.
const isAppearance = (p, sel) => (typeof p.appearance === 'function' ? p.appearance(sel.params) : Boolean(p.appearance));

// <option>s for [value, label, disabled, group] entries. An entry with a
// group goes into an <optgroup> of that name, consecutive entries sharing
// it; an entry without one stays at the top level, in its place.
function groupedOptionsHtml(options, selected) {
  let html = '', open = null;
  for (const [ov, ol, disabled, group] of options) {
    if ((group ?? null) !== open) {
      if (open !== null) html += '</optgroup>';
      if (group) html += `<optgroup label="${esc(group)}">`;
      open = group ?? null;
    }
    html += `<option value="${esc(ov)}" ${ov === selected ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${esc(ol)}</option>`;
  }
  return open !== null ? `${html}</optgroup>` : html;
}

function field(labelText, inputHTML, className = '') {
  return `<label class="field${className ? ` ${className}` : ''}"><span>${esc(labelText)}</span>${inputHTML}</label>`;
}

function splitFieldLabel(labelText) {
  const match = String(labelText).match(/^(.*?)\s*\(([^()]*)\)$/);
  return match ? { label: match[1], unit: match[2] } : { label: labelText, unit: '' };
}

export function shouldUseSlider(param = {}) {
  if (param.slider === false) return false;
  const min = Number(param.min), max = Number(param.max), step = Number(param.step);
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step) || max <= min || step <= 0) return false;
  if (param.slider === 'log') return min > 0;
  if (param.slider === true) return true;
  return (max - min) / step <= 200;
}

function sliderProgress(value, min, max) {
  return Math.max(0, Math.min(100, (Number(value) - min) / (max - min) * 100));
}

// A logarithmic slider (`slider: 'log'`) for a span of several decades. Its
// positions are a fixed ladder of values on the param's step, each one step
// or LOG_SLIDER_RATIO above the last, whichever is more: small counts are all
// there, large ones go up by ratio. Every position is one value and reads
// back as itself, and each arrow key reaches the next value. The exact number
// field beside it keeps every value the param accepts.
const LOG_SLIDER_RATIO = 1.06;
const ladders = new Map();
export function logSliderLadder(min, max, step) {
  const key = `${min}:${max}:${step}`;
  let ladder = ladders.get(key);
  if (!ladder) {
    const snap = x => (step > 0 ? min + Math.round((x - min) / step) * step : x);
    ladder = [min];
    for (let v = min; v < max;) {
      v = Math.min(max, Math.max(v + (step > 0 ? step : v * (LOG_SLIDER_RATIO - 1)), snap(v * LOG_SLIDER_RATIO)));
      ladder.push(Number(v.toFixed(10)));
    }
    ladders.set(key, ladder);
  }
  return ladder;
}
// The ladder position nearest a value by ratio; any value maps somewhere.
export function logSliderPosition(value, min, max, step) {
  const ladder = logSliderLadder(min, max, step);
  const v = Math.min(max, Math.max(min, Number(value)));
  if (!Number.isFinite(v)) return 0;
  let best = 0;
  for (let i = 1; i < ladder.length; i++) {
    if (Math.abs(Math.log(ladder[i] / v)) < Math.abs(Math.log(ladder[best] / v))) best = i;
  }
  return best;
}
export function logSliderValue(position, min, max, step) {
  const ladder = logSliderLadder(min, max, step);
  const i = Math.round(Number(position));
  return ladder[Number.isFinite(i) ? Math.min(ladder.length - 1, Math.max(0, i)) : 0];
}

// What a number field shows. A param stored exactly (a ruler's dragged
// geometry) can ask to be shown to fewer places; the stored value changes
// only when the field itself is edited.
export function fieldDisplayValue(value, param = {}) {
  const magnitude = param.negative ? Math.abs(value) : value;
  return Number.isInteger(param.displayDecimals) && Number.isFinite(magnitude)
    ? Number(magnitude.toFixed(param.displayDecimals)) : magnitude;
}

function numberField(labelText, attrs, value, param = {}) {
  const min = Number(param.min), max = Number(param.max), step = Number(param.step);
  const negative = Boolean(param.negative);
  const displayValue = fieldDisplayValue(value, param);
  // htmlMin lets a field keep a model floor that is NOT on the step ladder:
  // the browser bases stepping on the min attribute, so a 0.15 mm floor with a
  // 0.5 mm step would walk 0.15, 0.65, 1.15. Basing the ladder at 0 gives
  // 0.15 -> 0.5 -> 1 -> 1.5, and the model floor still clamps on commit.
  const htmlMin = param.htmlMin ?? min;
  const limits = `min="${htmlMin}" max="${max}" step="${step}"`;
  const negAttr = negative ? ' data-neg="1"' : '';
  if (!shouldUseSlider(param)) {
    return field(labelText, `${negative ? '<span class="negsign">−</span>' : ''}<input type="number" ${attrs}${negAttr} ${limits} value="${displayValue}">`);
  }

  const id = `control-${controlSerial++}`;
  const parts = splitFieldLabel(labelText);
  const log = param.slider === 'log';
  const last = log ? logSliderLadder(min, max, step).length - 1 : 0;
  const position = log ? logSliderPosition(displayValue, min, max, step) : displayValue;
  const progress = (log ? 100 * position / last : sliderProgress(displayValue, min, max)).toFixed(2);
  const rangeLimits = log
    ? `min="0" max="${last}" step="1" data-scale="log" data-log-min="${min}" data-log-max="${max}" data-log-step="${step}"`
    : limits;
  return `<div class="field slider-field" role="group" aria-labelledby="${id}-label">
    <div class="field-heading"><span id="${id}-label">${esc(parts.label)}</span>${parts.unit ? `<span class="field-unit">${esc(parts.unit)}</span>` : ''}</div>
    <div class="slider-inputs">
      <input type="range" ${attrs}${negAttr} data-control-id="${id}" data-control-role="range" ${rangeLimits} value="${position}" aria-labelledby="${id}-label"${log ? ` aria-valuetext="${displayValue}"` : ''} style="--range-progress:${progress}%">
      <span class="number-wrap">${negative ? '<span class="negsign">−</span>' : ''}<input type="number" ${attrs}${negAttr} data-control-id="${id}" data-control-role="number" ${limits} value="${displayValue}" aria-label="${esc(labelText)} exact value"></span>
    </div>
  </div>`;
}

function resolvedParam(param, params) {
  const resolve = value => typeof value === 'function' ? value(params) : value;
  return { ...param, min: resolve(param.min), max: resolve(param.max), htmlMin: resolve(param.htmlMin) };
}

// Standard-optic size control: the common ½″/1″/2″ picks plus a custom box.
function optsizeField(p, v) {
  const STD = [[12.7, '\u00bd\u2033 (12.7 mm)'], [25.4, '1\u2033 (25.4 mm)'], [50.8, '2\u2033 (50.8 mm)']];
  const isStd = STD.some(([size]) => size === v);
  let out = field(p.label, `<select data-p="${p.key}" data-optsize="1">` +
    STD.map(([size, label]) => `<option value="${size}" ${v === size ? 'selected' : ''}>${label}</option>`).join('') +
    `<option value="custom" ${!isStd ? 'selected' : ''}>Custom\u2026</option></select>`);
  if (!isStd) out += field('\u21b3 size (mm)', `<input type="number" data-p="${p.key}" min="1" max="500" step="0.5" value="${v}">`);
  return out;
}

function inspectorSection(key, title, content, { open = true, meta = '' } = {}) {
  const isOpen = sectionState.has(key) ? sectionState.get(key) : open;
  return `<details class="insp-section" data-section="${key}" ${isOpen ? 'open' : ''}>
    <summary><span class="insp-section-title">${esc(title)}</span>${meta ? `<span class="insp-section-meta">${esc(meta)}</span>` : ''}</summary>
    <div class="insp-section-content">${content}</div>
  </details>`;
}

const LAYER_TYPES = [['lensarray', 'Lens array'], ['grating', 'Grating'], ['steer', 'Beam steer'], ['speckle', 'Speckle / diffuser']];

const positiveMod = (value, modulus) => ((value % modulus) + modulus) % modulus;

function shortTime(ns) {
  if (ns >= 1000) return `${(ns / 1000).toFixed(ns >= 10000 ? 0 : 2)} µs`;
  if (ns >= 1) return `${ns.toFixed(ns >= 100 ? 0 : 2)} ns`;
  return `${(ns * 1000).toFixed(2)} ps`;
}

// A detector timing plot derived from the actual trains. Horizontal position
// uses repetition rate, emission phase, and path delay; the pulse glyph widens
// with configured duration and multipath spread, with a visible minimum only
// when the physical width would be sub-pixel.
export function pulseTimelineHTML(pulse, color = '#2469e8') {
  if (!pulse || pulse.interferenceUnknown) return '';
  const fallback = Number.isFinite(pulse.repRateMHz) ? [{
    repRateMHz: pulse.repRateMHz,
    pulseWidthFs: pulse.pulseWidthFs,
    gateWidthFs: pulse.gateWidthFs,
    phaseNs: pulse.phaseNs,
    gates: pulse.gates,
  }] : [];
  const trains = (Array.isArray(pulse.trains) && pulse.trains.length ? pulse.trains : fallback)
    .filter(t => Number.isFinite(t.repRateMHz) && t.repRateMHz > 0)
    .slice(0, 3);
  if (!trains.length) return '';
  const periods = trains.map(t => 1000 / t.repRateMHz);
  const minPeriod = Math.min(...periods), maxPeriod = Math.max(...periods);
  const windowNs = Math.max(minPeriod, Math.min(3 * maxPeriod, 12 * minPeriod));
  const width = 240, rowHeight = 24, height = 6 + rowHeight * trains.length;
  const stroke = /^#[0-9a-f]{6}$/i.test(color) ? color : '#2469e8';
  const delayNs = Number.isFinite(pulse.earliestPathDelayNs) ? pulse.earliestPathDelayNs : 0;
  const spreadNs = Number.isFinite(pulse.arrivalSpreadPs) ? pulse.arrivalSpreadPs / 1000 : 0;
  let content = '';
  trains.forEach((train, row) => {
    const periodNs = periods[row];
    const base = 18 + row * rowHeight;
    const phaseNs = Number.isFinite(train.phaseNs) ? train.phaseNs : 0;
    const offsetNs = positiveMod(phaseNs + delayNs, periodNs);
    const physicalWidthNs = Math.max(0, (train.pulseWidthFs || 0) * 1e-6 + spreadNs);
    const halfWidth = Math.min(8, Math.max(1.2, physicalWidthNs / windowNs * width / 2));
    const firstK = Math.floor(-offsetNs / periodNs) - 1;
    const lastK = Math.ceil((windowNs - offsetNs) / periodNs) + 1;
    const stride = Math.max(1, Math.ceil((lastK - firstK + 1) / 60));
    let pulses = '';
    for (let k = firstK; k <= lastK; k += stride) {
      const timeNs = offsetNs + k * periodNs;
      if (timeNs < 0 || timeNs > windowNs) continue;
      const emissionTimeNs = timeNs - (Number.isFinite(train.pathDelayNs) ? train.pathDelayNs : delayNs);
      const transmission = pulseTransmissionAt(train, emissionTimeNs);
      if (transmission <= 0) continue;
      const x = timeNs / windowNs * width;
      const peak = base - 14 * transmission;
      pulses += `M ${(x - halfWidth).toFixed(2)},${base} Q ${x.toFixed(2)},${peak.toFixed(2)} ${(x + halfWidth).toFixed(2)},${base}`;
    }
    content += `<line x1="0" y1="${base}" x2="${width}" y2="${base}" stroke="#b8c6d8" stroke-width="1"/>` +
      `<path d="${pulses}" fill="none" stroke="${stroke}" stroke-width="2"/>`;
  });
  const extra = Array.isArray(pulse.trains) && pulse.trains.length > trains.length
    ? ` · first ${trains.length} of ${pulse.trains.length} trains` : '';
  return `<div class="pulse-timeline" aria-label="Detector pulse arrival timeline">
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${content}</svg>
    <span>${shortTime(windowNs)} arrival window · widths enlarged when sub-pixel${extra}</span>
  </div>`;
}

function inspectorHead(def, meta, element = null) {
  const noteClass = meta.tier === 'diagram' ? ' diagram' : '';
  const title = element && def.labelFor ? def.labelFor(element) : def.label;
  return `<div class="inspector-head">
    <div class="inspector-kicker">Selected element</div>
    <div class="inspector-title-row"><h3>${esc(title)}</h3><span class="cap-badge ${meta.tier}">${esc(meta.status)}</span></div>
    <div class="inspector-desc">${esc(meta.description)}</div>
    ${meta.note ? `<div class="inspector-note${noteClass}">${esc(meta.note)}</div>` : ''}
  </div>`;
}

// What the reading assumes about the direction out of the drawing plane
// (issue #313, A5), for the detailed readout. Empty where there is nothing to
// state (statedScopes): the row is then left out.
function readoutScopeHTML(rd) {
  return statedScopes(rd, 'detail').map(scope => esc(scope.label)).join('<br>');
}

function sensorName(el) {
  const name = el?.label || registry[el?.type]?.label || 'Sensor';
  return String(name).trim() || 'Sensor';
}

function cameraAxisHalfSpan(source) {
  const height = Number(source?.params?.ch);
  const half = (Number.isFinite(height) && height > 0 ? height : 30) / 2;
  return Number.isInteger(half) ? String(half) : half.toFixed(1);
}
// An autocorrelator never measures a duration directly: it measures the width
// of the intensity autocorrelation and you divide out a shape-dependent
// factor. Reporting the trace, the assumption, and the inferred number
// separately keeps that honest — and lets a wrong assumption show up as the
// error it would really be in a lab.
// Cross-correlation mode reports the mismatch rather than a duration: what you
// want on screen while hunting time zero is how far off you are and which way,
// not how long either pulse is.
// Switching measurement mode picks the timebase once, so the display is
// useful the instant the mode changes rather than showing a window that
// happens to suit the other mode. From then on the setting is the user's:
// re-ranging on every frame would rescale the axis under the pulses exactly
// as they approach, hiding the motion the scope exists to show.
function applyScopeSpanForMode(sel) {
  if ((sel.params.measurementMode || 'auto') !== 'cross') {
    sel.params.timeSpanPs = AUTO_SCOPE_SPAN;
    return;
  }
  const rd = detectorReading(sel.id);
  const { arms } = crossCorrelationPair(rd || {});
  const cc = arms ? crossCorrelationReading(arms[0], arms[1]) : null;
  // With one beam there is no separation to frame, so the narrowest window is
  // the honest starting point -- the screen says why it is empty.
  sel.params.timeSpanPs = cc && cc.synchronized
    ? bestScopeSpanPs(cc.traceFwhmFs, cc.offsetFs, Math.max(...cc.widths))
    : DEFAULT_SCOPE_SPAN_PS;
}

function crossCorrelatorRows(rd, source) {
  const { arms, reason } = crossCorrelationPair({ pulse: rd.pulse });
  if (!arms) return `
      <dt>Cross-correlation</dt><dd>${reason === 'NO PULSE' ? 'Continuous wave — no pulse to correlate'
    : reason === 'ONLY ONE BEAM PRESENT' ? 'Only one pulse train arrives — a cross-correlation needs two'
      : 'More than two trains arrive — a cross-correlation is between exactly two'}</dd>`;
  const cc = crossCorrelationReading(arms[0], arms[1]);
  if (!cc) return `
      <dt>Cross-correlation</dt><dd>—</dd>`;
  if (!cc.synchronized) return `
      <dt>Cross-correlation</dt><dd>Repetition rates differ — the trains drift and no stable trace forms</dd>`;
  const fs = v => `${Math.abs(v) < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()} fs`;
  const shapeName = k => (k === 'sech2' ? 'sech²' : 'Gaussian');
  const atZero = Math.abs(cc.offsetFs) < cc.traceFwhmFs * 0.02;
  const halfSpanFs = crossScopeHalfSpanFs(source?.params);
  const mm = Math.abs(cc.offsetFs) * 1e-15 * 299.792458 * 1e9;
  // The autocorrelation each arm would give on its own belongs here rather
  // than on the screen: the scope axis is arrival time, where what physically
  // sits at each peak is the pulse, not its autocorrelation.
  const soloAc = i => fs(cc.widths[i] * (cc.shapes[i] === 'sech2' ? 1.543 : Math.SQRT2));
  return `
      <dt>Timing mismatch</dt><dd>${atZero ? 'At time zero'
    : `${cc.offsetFs > 0 ? '+' : '−'}${fs(Math.abs(cc.offsetFs))} · ${mm < 0.01 ? `${(mm * 1000).toFixed(1)} µm` : `${mm.toFixed(3)} mm`} of path`}</dd>
      ${Math.abs(cc.offsetFs) / 2 > halfSpanFs ? `<dt>Off screen</dt><dd>The pulses sit beyond the ±${(halfSpanFs / 1000)} ps window — widen the time span to see them</dd>` : ''}
      <dt>Overlap</dt><dd>${(cc.overlap * 100).toFixed(1)}% of peak</dd>
      <dt>Cross-correlation FWHM</dt><dd>${fs(cc.traceFwhmFs)} · from ${fs(cc.widths[0])} and ${fs(cc.widths[1])}</dd>
      <dt>Each arm alone</dt><dd>${soloAc(0)} and ${soloAc(1)} — what an autocorrelation of each would read</dd>
      ${cc.sumFrequencyNm ? `<dt>Sum-frequency</dt><dd>${cc.sumFrequencyNm.toFixed(1)} nm — the signal only this pair can make</dd>` : ''}
      ${cc.shapeMismatch ? `<dt>Shape mismatch</dt><dd>${shapeName(cc.shapes[0])} against ${shapeName(cc.shapes[1])} — the trace width is approximate</dd>` : ''}
      ${cc.periodFs && Math.abs(cc.rawOffsetFs) > cc.periodFs / 2 ? `<dt>Note</dt><dd>Measured against the nearest pulse of the other train: arms can only be nulled modulo the ${fs(cc.periodFs)} period</dd>` : ''}`;
}

function autocorrelatorRows(rd, source) {
  if ((source?.params?.measurementMode || 'auto') === 'cross') return crossCorrelatorRows(rd, source);
  if (!rd.pulse) return `
      <dt>Autocorrelation</dt><dd>Continuous wave — no pulse to measure</dd>`;
  if (rd.pulse.mixed) return `
      <dt>Autocorrelation</dt><dd>Mixed pulse trains — one trace cannot separate them</dd>`;
  if (rd.pulse.pulseShape === 'sampled' && !rd.pulse.fieldIssue) {
    // The computed envelope's own intensity autocorrelation, read the way the
    // instrument reads any trace: FWHM over the assumed shape's factor. The
    // envelope's true FWHM is known here, so the assumption's error is shown.
    const envelope = rd.pulse.envelope;
    const trace = envelope ? envelopeAutocorrelation(envelope) : null;
    const assumedShape = source?.params?.assumedShape || 'gauss';
    const sampled = trace ? sampledAutocorrelationReading(trace, envelope.fwhmFs, assumedShape) : null;
    if (!sampled) return `
      <dt>Autocorrelation</dt><dd>Unavailable for this computed envelope</dd>`;
    const f = v => `${v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()} fs`;
    const off = (sampled.errorRatio - 1) * 100;
    return `
      <dt>Autocorrelation FWHM</dt><dd>${f(sampled.traceFwhmFs)} (numerical, from the computed field)</dd>
      <dt>Inferred duration</dt><dd>${f(sampled.inferredPulseWidthFs)} · assuming ${assumedShape === 'sech2' ? 'sech²' : 'Gaussian'} (÷${sampled.assumedFactor.toFixed(3)})</dd>
      <dt>Simulated intensity FWHM</dt><dd>${f(sampled.truePulseWidthFs)} (model knowledge, not measured) — the assumption reads ${Math.abs(off).toFixed(0)}% ${off >= 0 ? 'long' : 'short'}; this pulse's own ratio is ${sampled.trueFactor.toFixed(3)}</dd>`;
  }
  const assumed = source?.params?.assumedShape || 'gauss';
  const actual = rd.pulse.pulseShape || 'gauss';
  const derived = Number.isFinite(rd.pulse.stretchedPulseWidthFs)
    ? rd.pulse.stretchedPulseWidthFs : null;
  // When the duration model declines, a trace built on the configured width
  // would present the source's setting as what arrives. Say so instead.
  if (derived === null && rd.pulse.dispersionModel) return `
      <dt>Autocorrelation</dt><dd>Unavailable — ${esc(rd.pulse.dispersionModel)}</dd>
      <dt>Configured at source</dt><dd>${Number(rd.pulse.pulseWidthFs).toLocaleString()} fs (the setting, not a prediction here)</dd>`;
  const reading = autocorrelationReading(derived ?? rd.pulse.pulseWidthFs, assumed, actual);
  if (!reading) return `
      <dt>Autocorrelation</dt><dd>—</dd>`;
  const fs = v => `${v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()} fs`;
  const shapeName = k => (k === 'sech2' ? 'sech²' : 'Gaussian');
  const error = reading.inferredPulseWidthFs / reading.truePulseWidthFs;
  return `
      <dt>Autocorrelation FWHM</dt><dd>${fs(reading.traceFwhmFs)}</dd>
      <dt>Inferred duration</dt><dd>${fs(reading.inferredPulseWidthFs)} · assuming ${shapeName(assumed)} (÷${reading.assumedFactor.toFixed(3)})</dd>
      ${/^Filtered /.test(rd.pulse.dispersionModel || '') ? `<dt>Filtered pulse</dt><dd>The width is computed from the filtered spectrum; its shape is not carried, so this trace is the assumed ${shapeName(assumed)} at that width</dd>` : ''}
      ${reading.shapeMismatch ? `<dt>Shape mismatch</dt><dd>Source is ${shapeName(actual)}, so this reads ${Math.abs((error - 1) * 100).toFixed(0)}% ${error > 1 ? 'long' : 'short'} — ${fs(reading.truePulseWidthFs)} actual</dd>` : ''}`;
}

// How the colours a prism or grating split arrive here: parallel or at
// different angles, overlapping or side by side, across the traced band.
export function colourSpreadText(spread) {
  if (!spread) return '';
  const band = `${spread.loNm.toFixed(1)}–${spread.hiNm.toFixed(1)} nm`;
  const angle = rad => (rad < 1e-3 ? `${(rad * 1e6).toPrecision(3)} µrad` : `${(rad * 1e3).toPrecision(3)} mrad`);
  const width = mm => `${mm.toPrecision(3)} mm`;
  if (!spread.parallel) {
    return `At different angles: ${angle(spread.angleRad)} across ${band} (${angle(spread.radPerNm)}/nm), angular dispersion remains; `
      + (spread.overlapping ? 'overlapping at this face' : `side by side over ${width(spread.lateralMm)} at this face`);
  }
  return spread.overlapping ? `Parallel and overlapping across ${band}`
    : `Parallel, side by side over ${width(spread.lateralMm)} across ${band} (${width(spread.mmPerNm)}/nm, spatial chirp)`;
}

export function pulseEnvelopeHTML(envelope) {
  if (!envelope) return '';
  const { timeFs, intensity } = envelope;
  const active = intensity.map((v, i) => v > 0.002 ? i : -1).filter(i => i >= 0);
  if (!active.length) return '';
  const lo = Math.max(0, active[0] - 5), hi = Math.min(intensity.length - 1, active.at(-1) + 5);
  const points = [];
  for (let i = lo; i <= hi; i++) points.push(`${(12 + 236 * (i - lo) / (hi - lo)).toFixed(2)},${(88 - 72 * intensity[i]).toFixed(2)}`);
  return `<svg viewBox="0 0 260 114" role="img" aria-label="Computed pulse intensity versus time" style="width:100%;color:inherit">
    <path d="M12 16V88H248" fill="none" stroke="currentColor" opacity="0.3"/>
    <polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <text x="12" y="108" fill="currentColor" font-size="12">${timeFs[lo].toFixed(0)} fs</text>
    <text x="248" y="108" fill="currentColor" font-size="12" text-anchor="end">${timeFs[hi].toFixed(0)} fs</text></svg>`;
}

// What the capillary did on the last trace. Each state is named so a user can
// tell a computed field from linear propagation within the β₂ model (Kerr off), from a
// labelled linear-only continuation (the solver refused), from no argon data
// at this wavelength at all.
export function fiberMeasurementHTML(beam) {
  const rd = fiberReading(beam.id);
  const card = (title, body) => `<div class="measurement-card" data-measurements><strong>${title}</strong>${body}</div>`;
  if (!rd) return card('Argon capillary', '<p>Couple a pulsed laser into this fiber to calculate its output.</p>');
  const at = rd.energies ? ` at ${Math.round(rd.wavelengthNm)} nm` : '';
  const beta = (rd.coefficients ? `<dt>β₂${at}</dt><dd>${rd.coefficients.beta2Fs2PerM.toFixed(2)} fs²/m</dd>` : '')
    + (rd.loss ? `<dt>Loss${at}</dt><dd>${rd.loss.model === 'manual' ? `${Number(rd.loss.totalDbPerM).toFixed(3)} dB/m (manual)`
      : `${Number(rd.loss.totalDbPerM).toFixed(3)} dB/m (ideal capillary ${Number(rd.loss.idealDbPerM).toFixed(3)})`}</dd>` : '');
  const energy = Number.isFinite(rd.energyJ) ? `<dt>Coupled energy</dt><dd>${(rd.energyJ * 1e6).toFixed(2)} µJ</dd>` : '';
  // The pulses of several lasers have no one energy: each is given by itself.
  const each = rd.energies ? `<p>Coupled energy per pulse:</p><dl class="measurement-grid">${rd.energies.map(({ wavelengthsNm, energyJ }) =>
    `<dt>${wavelengthsNm.join(' + ')} nm ${wavelengthsNm.length > 1 ? 'lasers, mixed' : 'laser'}</dt><dd>${Number.isFinite(energyJ) ? `${(energyJ * 1e6).toFixed(2)} µJ` : 'not known'}</dd>`).join('')}</dl>` : '';
  switch (rd.state) {
    case 'field':
    case 'kerrOff':
      return card(rd.state === 'kerrOff' ? 'Argon capillary · Kerr off: linear propagation within the β₂ model' : 'Argon capillary · computed envelope',
        `<dl class="measurement-grid">${energy}${beta}
        <dt>Nonlinear phase</dt><dd>${rd.bIntegral.toFixed(2)} rad</dd>
        <dt>Output FWHM</dt><dd>${rd.metrics.fwhmFs.toFixed(1)} fs</dd>
        <dt>Spectrum RMS</dt><dd>${rd.spectralRmsTHz.toFixed(2)} THz</dd></dl>${pulseEnvelopeHTML(rd.metrics)}`);
    case 'linearOnly':
      return card('Argon capillary · linear-only approximation',
        `<p>${esc(rd.reason)}</p><p>The light continues with argon's linear dispersion only. Its spectrum, power and timing downstream are labelled “Linear-only approximation; nonlinear output unavailable”, and no duration is predicted.</p>${each}<dl class="measurement-grid">${energy}${beta}</dl>`);
    case 'outOfRange':
      return card('Argon capillary · no argon data at this wavelength', `<p>${esc(rd.reason)}</p>`);
    case 'noEnergy':
      return card('Argon capillary · dark', '<p>No coupled pulse energy, so no light leaves the fiber.</p>');
    case 'cw':
      return card('Argon capillary · continuous light', `<p>${esc(rd.reason)}</p><dl class="measurement-grid">${beta}</dl>`);
    default:
      return card('Argon capillary', `<p>${esc(rd.reason || '')}</p>`);
  }
}

// The propagated Gaussian beam at a detector (step G1), per source and
// branch, in the drawing plane; or why a beam parameter does not reach it,
// naming the element and the reason.
const beamLength = mm => (!Number.isFinite(mm) ? '∞'
  : Math.abs(mm) < 0.9995 ? `${Number((mm * 1000).toPrecision(3))} µm`
    : Math.abs(mm) < 999.5 ? `${Number(mm.toPrecision(3))} mm` : `${Number((mm / 1000).toPrecision(3))} m`);
// What each detector can tell of a Gaussian beam: the general detector (DET)
// reads everything; a camera images the beam's size on its face; a
// wavefront sensor sees its size and the curvature of its wavefront. A
// photodiode, PMT, power meter, spectrometer, autocorrelator, polarimeter or
// eye measures none of it, so their cards show none.
const BEAM_ROWS_BY_KIND = {
  general: ['radius', 'wavefront', 'waist', 'rayleigh', 'quality', 'gouy'],
  wavefront: ['radius', 'wavefront'],
  camera: ['radius'],
};
// The beams on a detector, one block each (several blocks are numbered and
// named by colour, and by source where two sources share one), or why there
// is none.
export function beamRowsHTML(beam, nameOf = () => '', kind = 'general') {
  const rows = BEAM_ROWS_BY_KIND[kind];
  if (!beam || !rows) return '';
  const all = [...beam.branches, ...beam.declined];
  if (!all.length) return '';
  const several = all.length > 1;
  const title = (item, i) => {
    const nm = Number.isFinite(item.wavelengthNm) ? `λ = ${Math.round(item.wavelengthNm)} nm` : '';
    const shared = all.filter(other => other !== item && Math.round(other.wavelengthNm) === Math.round(item.wavelengthNm) && other.sourceId !== item.sourceId).length;
    const who = shared && nameOf(item.sourceId) ? nameOf(item.sourceId) : '';
    const parts = item.spectralParts > 1 ? ` (strongest of ${item.spectralParts} spectral parts)` : '';
    return `Gaussian beam${several ? ` ${i + 1}` : ''}${[nm, who].filter(Boolean).length ? ` · ${esc([nm, who].filter(Boolean).join(', '))}` : ''}${parts}`;
  };
  let h = '';
  all.forEach((item, i) => {
    let body;
    if (beam.branches.includes(item)) {
      const b = item;
      const ahead = Math.abs(b.waistAheadMm) < 1e-3 * b.rayleighMm ? 'on this face'
        : `${beamLength(Math.abs(b.waistAheadMm))} ${b.waistAheadMm > 0 ? 'ahead' : 'behind'}`;
      const wavefront = !Number.isFinite(b.curvatureMm) ? 'flat (at the waist)'
        : `${b.curvatureMm < 0 ? 'converging' : 'diverging'}, radius of curvature R = ${beamLength(Math.abs(b.curvatureMm))}`;
      const m2 = Number(b.m2) || 1;
      const cells = {
        radius: `<dt>Beam radius</dt><dd data-beam-radius>w = ${beamLength(b.radiusUm / 1000)} (1/e²)</dd>`,
        wavefront: `<dt>Wavefront</dt><dd>${wavefront}</dd>`,
        waist: `<dt>Waist</dt><dd data-beam-waist>w₀ = ${beamLength(b.waistUm / 1000)}, ${ahead}</dd>`,
        rayleigh: `<dt>Rayleigh range</dt><dd>z<sub>R</sub> = ${beamLength(b.rayleighMm)}${b.index && Math.abs(b.index - 1) > 1e-6 ? ` (in n = ${b.index.toFixed(3)})` : ''}</dd>`,
        quality: `<dt>Beam quality</dt><dd>M² = ${Number(m2.toPrecision(3))}${m2 === 1 ? ' (ideal)' : ''}</dd>`,
        gouy: `<dt>Gouy phase</dt><dd>ψ = ${b.gouyDeg.toFixed(1)}° from the waist (assumes a circular beam)</dd>`,
      };
      // The notes say how to read the values: an estimate past a lens met
      // far from its axis, drawn rays that leave out a diffraction that
      // matters, a supercontinuum read at one wavelength.
      body = `<dl class="measurement-grid">${rows.map(key => cells[key]).join('')}</dl>`
        + (b.estimate ? `<div class="beam-block-note" data-beam-estimate>${esc(estimateText(b.estimate))}</div>` : '')
        + (b.drawnRays ? `<div class="beam-block-note" data-beam-drawn-rays>${esc(drawnRaysText(b.drawnRays))}</div>` : '')
        + (b.bandCentreNm ? `<div class="beam-block-aside" data-beam-band>${esc(bandCentreText(b.bandCentreNm))}</div>` : '');
    } else {
      const text = item.element === 'This detector' ? item.reason : `${item.element}: ${item.reason}`;
      body = `<div class="beam-block-note" data-beam-declined>None here. ${esc(text.replace(/^./, c => c.toUpperCase()))}</div>`;
    }
    h += `<div class="beam-block" data-beam-block><div class="beam-block-head">${title(item, i)}</div>${body}</div>`;
  });
  return h;
}

function measurementHTML(el) {
  const viaDisplay = el.type === 'display';
  const source = viaDisplay ? resolveDisplaySensor(el, state.elements) : el;
  if (viaDisplay && !source) {
    const missing = Boolean(el.params.sensorId);
    return `<div class="measurement-card no-signal" data-measurements>
      <div class="measurement-status"><span class="signal-light"></span>${missing ? 'Sensor link unavailable' : 'No sensor connected'}</div>
      <div class="measurement-foot">${missing ? 'The linked sensor is no longer in this sketch. Choose another sensor input below.' : 'Choose a photodetector, PMT, camera, or retina from the sensor input below.'}</div>
    </div>`;
  }
  const readoutKind = registry[source?.type]?.readoutKind;
  if (!readoutKind) return '';
  const rd = detectorReading(source.id);
  if (!rd) {
    return `<div class="measurement-card no-signal" data-measurements>
      <div class="measurement-status"><span class="signal-light"></span>${viaDisplay ? `${esc(sensorName(source))}: no signal` : 'No light on sensor'}</div>
      <div class="measurement-foot">Aim a traced beam at ${viaDisplay ? "the linked sensor's" : "the component's"} front face to see a qualitative reading.</div>
      ${weakLightShortfallFromLastTrace().length ? '<div class="measurement-foot">Some light in this sketch ran past the tracer’s weak-branch budget or depth limit and was not followed, so a little may still reach this sensor.</div>' : ''}
      ${mixingLeftOutFromLastTrace() ? `<div class="measurement-foot">${esc(MIXING_LEFT_OUT_NOTE)}.</div>` : ''}
      ${mixingSameCrossingFromLastTrace() ? `<div class="measurement-foot">${esc(MIXING_SAME_CROSSING_NOTE)}.</div>` : ''}
    </div>`;
  }
  const signal = `${formatSignal(rd.signal)} a.u.`;
  const spectral = Number.isFinite(rd.wavelength) && Number.isFinite(rd.bandMin) && Number.isFinite(rd.bandMax)
    ? (rd.bandMax - rd.bandMin > 2
      ? `${Math.round(rd.bandMin)}–${Math.round(rd.bandMax)} nm`
      : `${Math.round(rd.wavelength)} nm`)
    : '—';
  const spot = rd.samples > 1 ? `${rd.spotSpan.toFixed(1)} mm` : 'Point hit';
  const pulseTrain = rd.pulse?.interferenceUnknown ? 'Temporal field unavailable' : rd.pulse?.mixed
    ? `${rd.pulse.sources} source trains · mixed settings`
    : rd.pulse ? `${rd.pulse.sources > 1 ? `${rd.pulse.sources} sources · ` : ''}${rd.pulse.repRateMHz.toLocaleString()} MHz · ${rd.pulse.pulseWidthFs.toLocaleString()} fs` : '';
  const formatGdd = value => {
    const display = Math.abs(value) < 0.05 ? 0 : value;
    return `${Math.abs(display) < 10 ? display.toFixed(1) : Math.round(display).toLocaleString()} fs²`;
  };
  const gddRange = rd.pulse?.gddRangeFs2;
  const variedGdd = Array.isArray(gddRange) && gddRange.length === 2
    && Math.abs(gddRange[1] - gddRange[0]) > 0.5;
  const gddText = rd.pulse
    ? (variedGdd ? `${formatGdd(gddRange[0])} to ${formatGdd(gddRange[1])}` : formatGdd(rd.pulse.gddFs2 || 0))
      // Rounding in the traced paths leaves the GDD uncertain by this much.
      + (rd.pulse.gddUncertaintyFs2 ? ` ± ${formatGdd(rd.pulse.gddUncertaintyFs2)}` : '')
    : '';
  let stretchText = '';
  if (rd.pulse && !rd.pulse.mixed) {
    if (!Number.isFinite(rd.pulse.stretchedPulseWidthFs) && rd.pulse.dispersionModel) {
      stretchText = 'Unavailable';
    } else if (Number.isFinite(rd.pulse.stretchedPulseWidthFs)) {
      const factor = rd.pulse.stretchedPulseWidthFs / rd.pulse.pulseWidthFs;
      stretchText = factor < 0.99
        ? `${rd.pulse.stretchedPulseWidthFs.toFixed(rd.pulse.stretchedPulseWidthFs < 100 ? 1 : 0)} fs (${factor.toFixed(2)}× · compressed)`
        : !rd.pulse.envelope && factor <= 1.01
        ? 'Negligible at this pulse duration'
        : `${rd.pulse.stretchedPulseWidthFs.toFixed(rd.pulse.stretchedPulseWidthFs < 100 ? 1 : 0)} fs (${factor.toFixed(2)}×)`;
    }
  }
  const pulseRows = rd.pulse?.interferenceUnknown
    ? '<dt>Pulse train</dt><dd>Temporal field unavailable</dd>' : rd.pulse ? `
      <dt>Pulse train</dt><dd>${pulseTrain}</dd>
      ${rd.pulse.mixed || rd.pulse.interferenceUnknown ? '' : `<dt>Emission offset</dt><dd>${rd.pulse.phaseNs.toLocaleString()} ns</dd>`}
      <dt>Accumulated GDD</dt><dd>${gddText}</dd>
      ${stretchText ? `<dt>${rd.pulse.envelope ? 'Computed FWHM' : 'Dispersed duration'}</dt><dd>${stretchText}</dd>` : ''}
      ${!rd.pulse.mixed && rd.pulse.dispersionModel ? `<dt>Duration model</dt><dd>${esc(rd.pulse.dispersionModel)}</dd>` : ''}
      ${(rd.pulse.colourSpreads || []).map(spread => `<dt>Colours</dt><dd>${esc(colourSpreadText(spread))}</dd>`).join('')}
      <dt>Earliest path delay</dt><dd>${rd.pulse.earliestPathDelayNs.toFixed(3)} ns</dd>
      <dt>Path spread</dt><dd>${rd.pulse.arrivalSpreadPs < 0.001 ? '&lt;0.001' : rd.pulse.arrivalSpreadPs.toFixed(3)} ps</dd>` : '';
  const pulseTimeline = pulseTimelineHTML(rd.pulse, rd.color) + pulseEnvelopeHTML(rd.pulse?.envelope);
  const isCamera = readoutKind === 'camera';
  const cameraState = isCamera ? cameraReadingState(rd) : null;
  const cancelled = cameraState?.kind === 'cancellation';
  const verdict = pmtVerdict(rd);
  const detectorRows = readoutKind === 'pmt' ? `
      <dt>Electron gain</dt><dd>×${formatSignal(rd.gain)}</dd>
      <dt>Amplified output</dt><dd>${formatSignal(rd.outputSignal)} a.u.</dd>
      <dt>Dark floor out</dt><dd>${rd.darkOutput ? `${formatSignal(rd.darkOutput)} a.u.` : '—'}</dd>
      <dt>Signal / dark</dt><dd>${Number.isFinite(rd.snr) ? `${formatSignal(rd.snr)}×` : '—'}</dd>
      <dt>PMT state</dt><dd>${esc(verdict?.label || '—')}</dd>`
    : readoutKind === 'camera' ? `
      ${cancelled ? '' : `<dt>Centroid</dt><dd>${rd.centroid === null ? '—' : `${rd.centroid.toFixed(2)} mm`}</dd>`}
      <dt>Sensor pixels</dt><dd>${rd.profile?.length || 0}</dd>`
    : readoutKind === 'autocorrelator' ? autocorrelatorRows(rd, source)
    : readoutKind === 'retina' ? retinaPowerRow(source) : '';
  const poincare = readoutKind === 'polarimeter' ? poincareCardHTML(rd) : '';
  let cameraProfile = '';
  if (isCamera && rd.profile) {
    const halfSpan = cameraAxisHalfSpan(source);
    const stateClass = cameraState.warning ? ' warning' : cancelled ? ' cancelled' : '';
    const stateLabel = cameraState.label
      ? `<strong class="camera-profile-mode${stateClass}">${esc(cameraState.label)}</strong>`
      : '';
    const stateNote = cameraState.reason
      ? `<div class="camera-profile-note">${esc(cameraState.reason)}</div>`
      : '';
    const ariaState = cancelled ? ' with coherent cancellation'
      : cameraState.warning ? `; ${cameraState.label.toLowerCase()}`
        : cameraState.kind === 'coherent' ? ' with coherent interference' : '';
    cameraProfile = `<div class="camera-profile">
      <div class="camera-profile-head"><span>Intensity profile</span>${stateLabel}</div>
      <svg viewBox="0 0 240 38" preserveAspectRatio="none" role="img" aria-label="Camera intensity profile${esc(ariaState)}">${cameraProfileSVG(rd, { x: 0, width: 240, baseline: 34, height: 28 })}</svg>
      <div class="camera-profile-axis"><span>−${halfSpan} mm</span><span>0</span><span>+${halfSpan} mm</span></div>
      ${stateNote}
    </div>`;
  }
  const sampleRow = isCamera ? '' : `<dt>Ray samples</dt><dd>${rd.samples}</dd>`;
  const cameraOpticalRows = cancelled ? '' : `
      <dt>Spectrum</dt><dd>${spectral}</dd>
      <dt>Polarization</dt><dd>${esc(rd.polarization)}</dd>
      <dt>Spot span</dt><dd>${spot}</dd>`;
  const measurementFoot = cancelled
    ? 'Exact coherent cancellation leaves an empty sensor profile.'
    : isCamera ? (rd.profileScale === 'fit'
      ? 'Profile height is normalized to the brightest sensor pixel.'
      : 'Profile height follows the relative sensor intensity; attenuation lowers the profile.')
    : 'Relative ray weight from the qualitative tracer—not calibrated optical power.';
  const statusText = cancelled ? 'Coherent cancellation'
    : cameraState?.kind === 'phase-unavailable' ? 'Deposited intensity'
      : cameraState?.kind === 'partial' ? 'Partial coherent intensity'
        : viaDisplay ? `Displaying ${esc(sensorName(source))}` : 'Receiving light';
  const statusColor = cancelled ? '#94a3b8' : cameraState?.warning ? '#f59e0b' : rd.color;
  return `<div class="measurement-card" data-measurements>
    <div class="measurement-status"><span class="signal-light" style="background:${statusColor}"></span>${statusText}</div>
    <dl class="measurement-grid">
      ${rd.approximations?.length ? `<dt>Caveat</dt><dd style="color:#f59e0b">${rd.approximations.map(esc).join('<br>')}</dd>` : ''}
      ${readoutScopeHTML(rd) ? `<dt>Scope</dt><dd data-readout-scope>${readoutScopeHTML(rd)}</dd>` : ''}
      <dt>${isCamera ? 'Relative intensity' : 'Relative ray weight'}</dt><dd>${signal}</dd>
      ${isCamera ? cameraOpticalRows : `
      <dt>Spectrum</dt><dd>${spectral}</dd>
      <dt>Polarization</dt><dd>${esc(rd.polarization)}</dd>
      <dt>Spot span</dt><dd>${spot}</dd>`}
      ${sampleRow}
      ${detectorRows}
      ${pulseRows}
    </dl>
    ${beamRowsHTML(rd.beam, id => { const s = state.elements.find(e => e.id === id); return s ? sensorName(s) : ''; }, readoutKind)}
    ${cameraProfile}
    ${poincare}
    ${pulseTimeline}
    ${verdict ? `<div class="measurement-foot pmt-verdict ${esc(verdict.key)}">${esc(verdict.detail)}</div>` : ''}
    <div class="measurement-foot">${measurementFoot}</div>
  </div>`;
}

// The polarimeter's state on a Poincaré sphere, with the normalized Stokes
// vector it plots. Only a measured vector is plotted: without one the sphere
// stays empty and says why, rather than placing a point guessed from a label.
function poincareCardHTML(rd) {
  const point = poincarePoint(rd.normalizedStokes);
  const signed = value => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(2)}`;
  const values = point
    ? `<dl class="poincare-values"><dt>S₁/S₀</dt><dd>${signed(point.s1)}</dd><dt>S₂/S₀</dt><dd>${signed(point.s2)}</dd><dt>S₃/S₀</dt><dd>${signed(point.s3)}</dd><dt>DoP</dt><dd>${(100 * point.degree).toFixed(0)}%</dd></dl>`
    : '';
  const note = point
    ? 'Fully polarized light lies on the surface, partly polarized light inside at a radius equal to its degree of polarization. +S₁ is linear 0°, +S₂ linear 45°, +S₃ right circular (R, Born and Wolf) and −S₃ left circular (L).'
    : 'No Stokes vector was measured for this light, so no state is plotted.';
  return `<div class="poincare-card">
      <div class="camera-profile-head"><span>Poincaré sphere</span><strong class="camera-profile-mode">${esc(rd.polarization)}</strong></div>
      <div class="poincare-body">
        <svg viewBox="-34 -31 68 62" role="img" aria-label="Poincaré sphere: ${esc(rd.polarization)}">${poincareSphereSVG(rd.normalizedStokes || null, { r: 22, palette: 'css', meridians: true, labels: 'full', fontSize: 4.6 })}</svg>
        ${values}
      </div>
      <div class="measurement-foot poincare-note">${note}</div>
    </div>`;
}

// Every instrument that measures something can drive a detector screen, so
// each one offers to create and wire up its own. Shown only when this sensor
// has no screen yet: the common case is wanting one, and a second screen on
// the same sensor is still available from the screen's own sensor dropdown.
function screenLinkHTML(el) {
  if (!registry[el.type]?.readoutKind || state.embedMode) return '';
  const linked = state.elements.filter(candidate => candidate.type === 'display'
    && candidate.params.sensorId === el.id);
  if (linked.length) {
    return `<div class="hint" data-screen-link="connected">Showing on ${linked.length > 1
      ? `${linked.length} detector screens`
      : 'a detector screen'}. Select the screen to move, resize, or switch its input.</div>`;
  }
  return `<div class="btnrow screen-link"><button type="button" id="inspConnectScreen">Connect to a detector screen</button></div>`;
}

export function refreshMeasurements() {
  if (!panel) return;
  if (state.selection?.kind !== 'element') {
    const beam = findSelected();
    if (beam?.kind === 'fiber' && beam.fiberModel === 'argon') {
      const current = panel.querySelector('[data-measurements]');
      if (current) {
        const holder = document.createElement('div');
        holder.innerHTML = fiberMeasurementHTML(beam);
        current.replaceWith(holder.firstElementChild);
      }
    }
    return;
  }
  const sel = findSelected();
  // An element whose inspector readouts follow the animation clock -- a
  // tuning OPO -- or the last trace -- an Object's image -- refreshes those
  // fields in place, without a rebuild.
  if (sel && registry[sel.type]?.liveReadouts) { refreshReadouts(sel); return; }
  if (!sel || (!registry[sel.type]?.readoutKind && sel.type !== 'display')) return;
  const current = panel.querySelector('[data-measurements]');
  if (!current) return;
  const holder = document.createElement('div');
  holder.innerHTML = measurementHTML(sel);
  current.replaceWith(holder.firstElementChild);
}

function layersHTML(layers) {
  let h = `<div class="lsechead">Optical function — overlay up to ${MAX_SHAPER_LAYERS} structures</div>`;
  layers.forEach((ly, i) => {
    h += `<div class="layer"><div class="layerrow">
      <select data-li="${i}" data-lk="type" aria-label="Structure ${i + 1} type">` +
      LAYER_TYPES.map(([v, l]) => `<option value="${v}" ${v === ly.type ? 'selected' : ''}>${l}</option>`).join('') +
      `</select><button type="button" class="layerdel" data-ldel="${i}" title="Remove this structure" aria-label="Remove structure ${i + 1}">✕</button></div>`;
    if (ly.type === 'lensarray') {
      h += numberField('Nr. of lenses (1–8)', `data-li="${i}" data-lk="n"`, ly.n, { min: 1, max: 8, step: 1 });
      h += field('Focal length (mm)', `<input type="number" data-li="${i}" data-lk="f" min="-3000" max="3000" step="5" value="${ly.f}">`);
    } else if (ly.type === 'grating') {
      h += field('Lines / mm', `<input type="number" data-li="${i}" data-lk="lines" min="10" max="3600" step="10" value="${ly.lines}">`);
      h += field('Orders', `<input type="text" data-li="${i}" data-lk="orders" maxlength="200" value="${esc(ly.orders)}">`);
    } else if (ly.type === 'speckle') {
      h += numberField('Divergence (°)', `data-li="${i}" data-lk="div"`, ly.div ?? 8, { min: 0.5, max: 40, step: 0.5 });
    } else {
      h += field('Steer angle (°)', `<input type="number" data-li="${i}" data-lk="angle" min="-360" max="360" step="0.5" value="${ly.angle}">`);
    }
    h += `</div>`;
  });
  if (!layers.length) h += `<div class="hint">Flat surface (plain reflection). Add a structure to shape the wavefront.</div>`;
  if (layers.length < MAX_SHAPER_LAYERS) h += `<button type="button" id="layerAdd" class="layeradd">＋ Add structure</button>`;
  return h;
}

function aotfChannelsHTML(channels) {
  const list = normalizeAotfChannels(channels);
  let h = `<div class="lsechead">Selected lines — up to ${MAX_AOTF_CHANNELS} RF tones,`
    + ` each filtered through the shared passband above</div>`;
  list.forEach((c, i) => {
    h += `<div class="layer"><div class="layerrow">` +
      `<strong style="flex:1">Line ${i + 1}</strong>` +
      (list.length > 1
        ? `<button type="button" class="layerdel" data-acdel="${i}" title="Remove this line" aria-label="Remove line ${i + 1}">✕</button>`
        : '') +
      `</div>`;
    h += field('Wavelength (nm)', `<input type="number" data-aci="${i}" data-ack="wl" min="150" max="8000" step="1" value="${c.wl}">`);
    h += numberField('Efficiency (0–1)', `data-aci="${i}" data-ack="eff"`, c.eff, { min: 0, max: 1, step: 0.05 });
    h += `</div>`;
  });
  if (list.length < MAX_AOTF_CHANNELS) {
    h += `<button type="button" id="aotfChannelAdd" class="layeradd">＋ Add line</button>`;
  }
  return h;
}
function surfaceTableHTML(sel) {
  const rows = normalizeSurfaceTable(surfaceRowsOf(sel.params));
  const presetActive = sel.params.preset && sel.params.preset !== 'custom';
  let h = `<div class="surface-table-head"><div><strong>Surface prescription</strong>` +
    `<span>${rows.length} / ${MAX_SURFACE_ROWS} rows</span></div>` +
    `<p>R is positive when its centre of curvature lies toward local +x. Thickness is the axial distance to the next surface.</p>` +
    (presetActive ? `<p class="surface-preset-note">This preset is authoritative. The first row edit makes a custom copy.</p>` : '') +
    `</div><div class="surface-table" role="group" aria-label="Lens surface prescription">`;

  rows.forEach((row, i) => {
    const last = i === rows.length - 1;
    const canRemove = rows.length > 2;
    h += `<div class="surface-row" data-surface-row="${i}">` +
      `<div class="surface-row-head"><strong>Surface ${i + 1}</strong><div class="surface-row-actions">` +
      `<button type="button" data-smove="${i}" data-sdir="-1" ${i === 0 ? 'disabled' : ''} title="Move surface up" aria-label="Move surface ${i + 1} up">↑</button>` +
      `<button type="button" data-smove="${i}" data-sdir="1" ${last ? 'disabled' : ''} title="Move surface down" aria-label="Move surface ${i + 1} down">↓</button>` +
      `<button type="button" class="layerdel" data-sdel="${i}" ${canRemove ? '' : 'disabled'} title="Remove this surface" aria-label="Remove surface ${i + 1}">✕</button>` +
      `</div></div><div class="surface-fields">` +
      field('Radius R (mm)', `<input type="number" data-si="${i}" data-sk="r" min="${-ROW_RADIUS_MAX}" max="${ROW_RADIUS_MAX}" step="0.1" value="${row.r}">`) +
      field('To next (mm)', `<input type="number" data-si="${i}" data-sk="thickness" min="${ROW_THICKNESS_MIN}" max="${ROW_THICKNESS_MAX}" step="0.1" value="${row.thickness}" ${last ? 'disabled aria-disabled="true"' : ''}>`) +
      field('Medium after', `<select data-si="${i}" data-sk="glass" ${last ? 'disabled aria-disabled="true"' : ''}>` +
        groupedOptionsHtml([[AIR, 'Air'], ...GLASS_OPTIONS].map(([value, label, group]) => [value, label, false, group]), row.glass) +
        `</select>`) +
      `</div>` +
      `<label class="surface-stop-toggle"><span><input type="checkbox" data-si="${i}" data-sk="stop" ${row.stop ? 'checked' : ''} ${row.glass !== AIR ? 'disabled' : ''}> Aperture stop after this surface</span>` +
      (row.glass !== AIR ? `<small>Stops belong in an air space.</small>` : '') + `</label>` +
      (row.stop ? field('Stop clear Ø (mm)', `<input type="number" data-si="${i}" data-sk="stopDiameter" min="${ROW_STOP_DIAMETER_MIN}" max="${Math.max(ROW_STOP_DIAMETER_MIN, Number(sel.params.dia) || 25.4)}" step="0.5" value="${row.stopDiameter}">`) : '') +
      `<button type="button" class="surface-null" data-snull="${i}" title="Vary this radius while preserving a finite same-sign focal length">Null F–C colour with R${i + 1}</button>` +
      `</div>`;
  });
  h += `</div>`;
  if (rows.length < MAX_SURFACE_ROWS) h += `<button type="button" id="surfaceAdd" class="layeradd">＋ Add surface</button>`;
  h += `<div class="hint">The final row always exits into air; its thickness is unused. An aperture stop blocks outside its clear diameter but does not add refracting power.</div>`;
  return h;
}

// Specimen signal channels — the same stacked-overlay editor idea as the
// wavefront shapers' layers, but each row is one emission the specimen adds.
// The wavelengths actually reaching a specimen right now, read back from
// the live trace so emission defaults and warnings track the real bench.
function incidentWlsAt(sel) {
  return specimenIncidentWls(sel.id);
}

// The full incident records, so a warning can also judge arrival timing.
function incidentBeamsAt(sel) {
  return specimenIncidentBeams(sel.id);
}

// Specimen signal channels — the same stacked-overlay editor idea as the
// wavefront shapers' layers, but each row is one signal the specimen adds,
// and the menu offered depends on whether it is a linear or nonlinear
// specimen (a linear process and a nonlinear one are never alternatives for
// the same physical sample).
function signalsHTML(sel) {
  const channels = sampleChannels(sel.params);
  // Rows address channels by their stored position: a saved specimen can
  // keep dormant channels its type does not honor ahead of the shown ones.
  const stored = sampleChannelIndices(sel.params);
  const kinds = signalKindsFor(specimenTypeOf(sel.params));
  const incident = incidentWlsAt(sel);
  const excitation = drivingExcitationWl(incident);
  let h = `<div class="lsechead">Signals generated — stack up to ${MAX_SAMPLE_CHANNELS}</div>`;
  channels.forEach((c, row) => {
    const i = stored[row];
    h += `<div class="layer"><div class="layerrow">
      <select data-ci="${i}" data-ck="kind" aria-label="Signal ${row + 1} type">` +
      kinds.map(([v, l]) => `<option value="${v}" ${v === c.kind ? 'selected' : ''}>${l}</option>`).join('') +
      `</select><button type="button" class="layerdel" data-cdel="${i}" title="Remove this signal" aria-label="Remove signal ${row + 1}">✕</button></div>`;

    if (ISOTROPIC_KINDS.has(c.kind)) {
      h += numberField(c.kind === 'raman' ? 'Emission rays / line' : 'Emission rays',
        `data-ci="${i}" data-ck="nrays"`, emissionRayCount(c), EMISSION_RAY_LIMITS);
      h += '<div class="hint">Angular sampling over 360°. More rays resolve collection angles; total emitted power stays the same.</div>';
    }
    const order = EMISSION_ORDER[c.kind];
    if (order) {
      h += field('Fluorophore', `<select data-ci="${i}" data-ck="fluorophore">` +
        FLUOROPHORES.map(([id, label]) => `<option value="${id}" ${id === c.fluorophore ? 'selected' : ''}>${esc(label)}</option>`).join('') +
        `</select>`);
      const dye = fluorophoreSpec(c.fluorophore);
      if (dye) {
        h += `<div class="hint">Absorbs around ${dye.absPeak} nm${order > 1 ? ` (${order} photons of ${Math.round(dye.absPeak * order)} nm)` : ''}, emits a ${dye.emFwhm} nm band at ${dye.emPeak} nm.</div>`;
      }
    }
    if (order && !fluorophoreSpec(c.fluorophore)) {
      // Fluorescence and its multiphoton cousins emit one longer-wavelength
      // photon per absorbed group. The default tracks the bench; typing a
      // wavelength pins it and is checked against the photon-energy floor.
      const auto = defaultEmissionWl(c.kind, excitation);
      h += field('Emission λ', `<select data-ci="${i}" data-ck="autoWl">
        <option value="auto" ${c.autoWl !== false ? 'selected' : ''}>From the excitation${auto ? ` (${auto} nm)` : ''}</option>
        <option value="manual" ${c.autoWl === false ? 'selected' : ''}>Set manually</option>
      </select>`);
      if (c.autoWl === false) {
        h += field('Emission λ (nm)', `<input type="number" data-ci="${i}" data-ck="wl" min="200" max="1600" step="5" value="${c.wl}">`);
      }
    } else if (c.kind === 'raman') {
      h += field('Material', `<select data-ci="${i}" data-ck="material">` +
        RAMAN_MATERIALS.map(([id, label]) => `<option value="${id}" ${id === c.material ? 'selected' : ''}>${esc(label)}</option>`).join('') +
        `</select>`);
      h += `<div class="hint">Stokes-shifted lines from the material's own fingerprint — a spectrometer downstream reconstructs it.</div>`;
    } else if (c.kind === 'phase') {
      h += numberField('Retardance (°)', `data-ci="${i}" data-ck="retardance"`, c.retardance ?? 90, { min: 0, max: 360, step: 5 });
      h += numberField('Fast axis (°)', `data-ci="${i}" data-ck="axis"`, c.axis ?? 45, { min: 0, max: 180, step: 5 });
      h += `<div class="hint">Retards the transmitted excitation without adding light of its own — read it with a waveplate and analyzer.</div>`;
    } else if (c.kind === 'srs') {
      h += numberField('Modulation transfer (%)', `data-ci="${i}" data-ck="transferEff"`, Math.round((c.transferEff ?? 0.1) * 100), { min: 1, max: 50, step: 1 });
      h += `<div class="hint">Copies one beam's intensity modulation onto the other. No new wavelength — detect the receiving beam on a photodiode and read it on the screen.</div>`;
    } else if (MIXING_KINDS.has(c.kind)) {
      h += field('Wavelength', `<select data-ci="${i}" data-ck="autoWl">
        <option value="auto" ${c.autoWl !== false ? 'selected' : ''}>From the two beams present</option>
        ${c.kind === 'cars' ? `<option value="manual" ${c.autoWl === false ? 'selected' : ''}>Set manually</option>` : ''}
      </select>`);
      if (c.kind === 'cars' && c.autoWl === false) {
        h += field('CARS λ (nm)', `<input type="number" data-ci="${i}" data-ck="wl" min="200" max="1200" step="5" value="${c.wl}">`);
      }
    }

    // Phase contrast and SRS shape the beam that is already there rather
    // than emitting light of their own, so an emission efficiency would be
    // meaningless for them.
    if (!MODIFIER_KINDS.has(c.kind)) {
      // A volume specimen's fluorescence and Raman grow with the path, so
      // their efficiency is per millimetre of it.
      const perMm = isVolumeSpecimen(sel.params) && !NONLINEAR_ORDER[c.kind];
      h += numberField(perMm ? 'Efficiency per mm' : 'Efficiency', `data-ci="${i}" data-ck="eff"`, c.eff, { min: 0, max: 1, step: 0.05 });
      h += field('Color from λ', `<input type="checkbox" data-ci="${i}" data-ck="autoColor" ${c.autoColor !== false ? 'checked' : ''}>`);
      if (c.autoColor === false) {
        h += field('Signal color', `<input type="color" data-ci="${i}" data-ck="color" value="${esc(c.color || '#22c55e')}">`);
      }
    }
    if (TWO_BEAM_KINDS.has(c.kind) && !(c.kind === 'cars' && c.autoWl === false)) {
      h += field('Needs pulse overlap', `<input type="checkbox" data-ci="${i}" data-ck="requireOverlap" ${c.requireOverlap !== false ? 'checked' : ''}>`);
    }
    if (EPI_CAPABLE_KINDS.has(c.kind)) {
      h += field('Epi (backward) signal', `<input type="checkbox" data-ci="${i}" data-ck="epi" ${c.epi ? 'checked' : ''}>`);
      if (c.epi) h += numberField('Epi / forward ratio', `data-ci="${i}" data-ck="epiRatio"`, c.epiRatio ?? 0.15, { min: 0, max: 1, step: 0.05 });
    }
    const warning = channelWarning(c, incidentBeamsAt(sel));
    if (warning) h += `<div class="signal-warning" role="alert">⚠ ${esc(warning)}</div>`;
    h += `</div>`;
  });
  if (!channels.length) h += `<div class="hint">No signals yet — this specimen only attenuates the excitation. Add one to make it emit.</div>`;
  if (channels.length < MAX_SAMPLE_CHANNELS) h += `<button type="button" id="signalAdd" class="layeradd">＋ Add signal</button>`;
  return h;
}

// Renders one param's control. Used by both the section loop and the
// Label & appearance block, so a checkbox is a checkbox wherever it sits —
// the appearance block previously assumed everything routed to it was
// numeric and drew "Show excitation spot" as a number box.
function paramField(p, sel) {
  const v = sel.params[p.key];
  // A param may explain its current setting underneath its control.
  const noteText = typeof p.note === 'function' ? p.note(sel.params) : p.note;
  const note = noteText ? `<div class="hint param-note">${esc(noteText)}</div>` : '';
  if (p.type === 'number') return numberField(p.label, `data-p="${p.key}"`, v, resolvedParam(p, sel.params)) + note;
  if (p.type === 'optsize') return optsizeField(p, v);
  if (p.type === 'text') return field(p.label, `<input type="text" data-p="${p.key}" ${p.key === 'orders' ? 'maxlength="200"' : ''} value="${esc(v)}">`);
  if (p.type === 'checkbox') return field(p.label, `<input type="checkbox" data-p="${p.key}" ${v ? 'checked' : ''}>`);
  if (p.type === 'color') return field(p.label, `<input type="color" data-p="${p.key}" value="${v}">`);
  if (p.type === 'select') {
    const options = [
      ...(p.options || []).map(([ov, ol, group]) => [ov, ol, false, group]),
      ...(p.legacyOptions || []).filter(([ov]) => ov === v).map(([ov, ol]) => [ov, ol, true]),
    ];
    return field(p.label, `<select data-p="${p.key}">${groupedOptionsHtml(options, v)}</select>`) + note;
  }
  if (p.type === 'derived-select') {
    const selected = p.get(sel.params);
    const opt = ([ov, ol, disabled]) =>
      `<option value="${esc(ov)}" ${ov === selected ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${esc(ol)}</option>`;
    const options = [...(p.options || [])];
    // "Custom" leads: it is the state the element falls into the moment any
    // exact value is edited, so it reads as a starting point rather than a
    // failure to match one of the catalogue entries.
    let body = p.customOption ? opt([...p.customOption, true]) : '';
    if (p.groups?.length) {
      for (const group of p.groups) {
        const inGroup = options.filter(([, , , g]) => g === group);
        if (!inGroup.length) continue;
        body += `<optgroup label="${esc(group)}">${inGroup.map(opt).join('')}</optgroup>`;
      }
      body += options.filter(([, , , g]) => !p.groups.includes(g)).map(opt).join('');
    } else {
      body += options.map(opt).join('');
    }
    return `<label class="field preset-field"><span>${esc(p.label)}</span>`
      + `<select data-p="${p.key}" data-derived-select="1">${body}</select>`
      + `${p.note ? `<small>${esc(p.note)}</small>` : ''}</label>`;
  }
  if (p.type === 'sensor') {
    const sensors = state.elements.filter(candidate => candidate.id !== sel.id && registry[candidate.type]?.readoutKind);
    const hasCurrent = sensors.some(candidate => candidate.id === v);
    const options = [
      `<option value="" ${v ? '' : 'selected'}>Not connected</option>`,
      ...(!hasCurrent && v ? [`<option value="${esc(v)}" selected>Missing sensor</option>`] : []),
      ...sensors.map(sensor => {
        const name = sensorName(sensor);
        const position = `${Math.round(sensor.x)}, ${Math.round(sensor.y)} mm`;
        return `<option value="${esc(sensor.id)}" ${sensor.id === v ? 'selected' : ''}>${esc(`${name} · ${position}`)}</option>`;
      }),
    ];
    return field(p.label, `<select data-p="${p.key}">${options.join('')}</select>`)
      + (sensors.length ? '' : `<div class="hint">Add a detector, PMT, camera, or human eye, then return here to connect it.</div>`);
  }
  if (p.type === 'layers') return layersHTML(Array.isArray(v) ? v : []);
  if (p.type === 'aotfchannels') return aotfChannelsHTML(v);
  if (p.type === 'surfacetable') return surfaceTableHTML(sel);
  if (p.type === 'signals') return signalsHTML(sel);
  // A derived quantity, shown in the same box shape as an editable field so
  // it reads as part of the source's settings, but computed from the other
  // params on every render and never stored or saved.
  if (p.type === 'readout') {
    // `wide` gives the value the whole row instead of the 112px value column.
    // A readout that holds a sentence rather than a number wraps into a tall,
    // unreadable ribbon otherwise.
    const output = `<output class="readout" data-p="${p.key}">${esc(p.readout(sel.params, sel))}</output>`;
    if (!p.popup) return field(p.label, output, p.wide ? 'field-wide' : '');
    // A readout may explain its current value in a pop-up, opened from a
    // small button beside its label and shown only while there is something
    // to explain. Not a <label>: a click on the value must not open it.
    const popup = p.popup(sel.params, sel);
    const id = `readout-popup-${p.key}`;
    return `<div class="field${p.wide ? ' field-wide' : ''}"><span>${esc(p.label)}`
      + `<button type="button" class="readout-info" data-readout-info="${p.key}" popovertarget="${id}" aria-label="About this value"${popup ? '' : ' hidden'}>i</button></span>`
      + `${output}<div class="readout-popup" id="${id}" data-readout-popup="${p.key}" popover>${esc(popup || '')}</div></div>`;
  }
  // Editable, but backed by another param instead of its own storage:
  // displayed value comes from `get`, and a commit writes through `set`
  // rather than into sel.params[p.key] — see applyInput() below.
  if (p.type === 'derived') {
    return numberField(p.label, `data-p="${p.key}" data-derived="1"`, p.get(sel.params), resolvedParam(p, sel.params));
  }
  return '';
}

// Keep computed values causally live without rebuilding the inspector and
// stealing focus from the field being edited. A full rebuild still happens
// on committed structural changes (for example selecting Custom index), but
// NA/EFL/theta-style readouts can follow every input event in place.
function refreshReadouts(sel) {
  if (!panel?.querySelectorAll) return;
  const specs = registry[sel.type]?.params || [];
  const readouts = new Map(specs.filter(spec => spec.type === 'readout').map(spec => [spec.key, spec]));
  panel.querySelectorAll('output.readout[data-p]').forEach(output => {
    const spec = readouts.get(output.dataset.p);
    if (spec?.readout) output.textContent = String(spec.readout(sel.params, sel));
  });
  panel.querySelectorAll('[data-readout-popup]').forEach(popup => {
    const spec = readouts.get(popup.dataset.readoutPopup);
    if (!spec?.popup) return;
    const text = spec.popup(sel.params, sel) || '';
    popup.textContent = text;
    const button = panel.querySelector(`[data-readout-info="${popup.dataset.readoutPopup}"]`);
    if (button) button.hidden = !text;
    if (!text && popup.matches?.(':popover-open')) popup.hidePopover();
  });
}

// A preset selector is a view over several stored params. Exact-value edits
// can leave a preset on any input event, so keep that selector honest in
// place instead of rebuilding the inspector and stealing focus mid-entry.
function refreshDerivedSelects(sel) {
  if (!panel?.querySelectorAll) return;
  const specs = new Map((registry[sel.type]?.params || [])
    .filter(spec => spec.type === 'derived-select')
    .map(spec => [spec.key, spec]));
  panel.querySelectorAll('select[data-derived-select][data-p]').forEach(select => {
    const spec = specs.get(select.dataset.p);
    if (spec?.get) select.value = spec.get(sel.params);
  });
}

// The power reaching the retina, carried from each source's configured
// watts like a power meter's reading. It is the light that arrives, before
// any retinal reflection; no exposure limit is implied.
function retinaPowerRow(sensor) {
  const reading = enhancedReading(sensor, state.elements);
  if (!Number.isFinite(reading?.detectedPowerW)) return '';
  const floor = reading.powerCoversAllArrivals === false ? ' (+ unrated source)' : '';
  return `<dt>Power at retina</dt><dd>${formatPowerMw(reading.detectedPowerW)}${floor}</dd>`;
}

function objectiveCouplingHint(sel) {
  const medium = objectiveMediumKey(sel.params);
  if (medium === 'air') {
    return `<div class="hint" data-objective-coupling-status="dry">Dry / air objective: NA is capped at 0.85, the practical ceiling for real dry designs. No liquid meniscus is drawn.</div>`;
  }
  if (medium === 'legacy') {
    return `<div class="signal-warning" role="alert" data-objective-coupling-status="legacy">⚠ Choose the objective's designed front medium. This older high-NA sketch did not record one.</div>`;
  }

  const couplingStatus = immersionCouplingStatus(sel, state.elements, state.beams);
  if (couplingStatus.state === 'ambiguous') {
    return `<div class="signal-warning" role="status" data-objective-coupling-status="ambiguous">⚠ Two contacts are equally near this objective. Move one clear of the axis so the coupling target is unambiguous.</div>`;
  }
  const coupling = couplingStatus.coupling;
  if (!coupling) {
    return `<div class="signal-warning" role="status" data-objective-coupling-status="open">⚠ No compatible immersion contact is in front of the objective. The NA guide ends at its nominal ${objectiveWorkingDistance(sel.params).toFixed(1)} mm working-distance focus.</div>`;
  }

  const target = coupling.targetKind === 'element'
    ? (String(coupling.target?.label || '').trim() || registry[coupling.targetType]?.label || 'sample')
    : `${coupling.target?.bare ? 'Bare fiber' : 'Fiber'} end ${coupling.targetEnd === 0 ? 'A' : 'B'}`;
  const index = Number.isFinite(coupling.refractiveIndex) ? ` · n ${coupling.refractiveIndex.toFixed(3)}` : '';
  const workingDistance = objectiveWorkingDistance(sel.params);
  const focusError = coupling.distance - workingDistance;
  const focus = Math.abs(focusError) <= 0.1
    ? 'at the nominal focus'
    : `focus offset ${focusError > 0 ? '+' : '−'}${Math.abs(focusError).toFixed(1)} mm`;
  return `<div class="hint" data-objective-coupling-status="connected"><b>Immersion bridge:</b> ${esc(OBJECTIVE_MEDIA[medium].label)}${index} to ${esc(target)} · actual gap ${coupling.distance.toFixed(1)} mm · WD ${workingDistance.toFixed(1)} mm (${focus}). Medium changes n and θ, not WD. The meniscus remains schematic.</div>`;
}

export function renderInspector() {
  const sel = findSelected();
  undoArmed = false;
  controlSerial = 0;
  if (state.selection?.kind === 'multi') {
    const n = state.selection.els.length + state.selection.beams.length;
    panel.innerHTML = `<div class="inspector-head"><div class="inspector-kicker">Selection</div><div class="inspector-title-row"><h3>${n} objects selected</h3><span class="cap-badge simulated">Group</span></div>
      <div class="inspector-desc">Move, duplicate, or remove this selection as one unit.</div></div>
      <div class="hint">Drag any selected object to move the group.<br>
      Shift-click adds or removes objects.<br>⌫ deletes all · ⌘D duplicates all.</div>
      <div class="btnrow"><button type="button" id="inspDup">Duplicate</button><button type="button" id="inspDel" class="danger">Delete</button></div>`;
    panel.querySelector('#inspDel').addEventListener('click', () => document.dispatchEvent(new CustomEvent('optics:delete')));
    panel.querySelector('#inspDup').addEventListener('click', () => document.dispatchEvent(new CustomEvent('optics:duplicate')));
    return;
  }
  if (!sel) {
    panel.innerHTML = `<div class="empty-inspector">
      <div class="empty-kicker">Inspector</div><h3>Build a light path</h3>
      <p class="empty-intro">Select any object to adjust its setup with precise values and quick controls.</p>
      <ol class="quick-steps"><li>Choose a source from the library.</li><li>Place optics in the beam.</li><li>Add a detector and select it to read the signal.</li></ol>
      ${inspectorSection('quick-controls', 'Useful controls', '<div class="hint"><b>/</b> search components<br><b>R / ⇧R</b> rotate ±45°<br><b>⌘D</b> duplicate · <b>⌫</b> delete<br><b>Arrows</b> nudge · <b>Space-drag</b> pan<br><b>⌘/ctrl-scroll</b> zoom</div>', { open: false })}
      </div>`;
    return;
  }

  if (state.selection.kind === 'element') {
    const def = registry[sel.type];
    const meta = getElementMeta(sel.type, sel.params, { element: sel, elements: state.elements });
    let h = inspectorHead(def, meta, sel) + measurementHTML(sel) + screenLinkHTML(sel);
    const direct = getDirectManipulation(sel);
    if (direct || def.editPoints) {
      const actions = [direct?.resize ? 'blue handles resize the physical component' : '',
        def.editPoints ? (def.editPoints.hint || 'round blue points reshape the boundary') : '',
        direct?.tune ? `purple knob tunes ${direct.tune.short || direct.tune.param.label}` : ''].filter(Boolean).join(' · ');
      h += `<div class="direct-hint"><b>On-canvas controls</b><span>${esc(def.directHint || actions)}</span></div>`;
    }

    // Most element types render exactly one "Optical behavior" section (or
    // `def.paramsTitle`, e.g. the sensor display's "Signal connection").
    // The stage element instead splits its params into multiple titled
    // sections via `type: 'section'` markers (e.g. "Piezo movement" before
    // "Optical behavior") — each flush emits one collapsible section.
    {
      let sectionKey = 'optical';
      let sectionTitle = def.paramsTitle || 'Optical behavior';
      let sectionFields = '';
      let sectionCount = 0;
      let sectionOpen = true;
      let objectiveHintInserted = false;
      let voxelHintInserted = false;
      const insertVoxelHint = () => {
        if (voxelHintInserted) return;
        voxelHintInserted = true;
        if (sel.type !== 'stage' || specimenTypeOf(sel.params) !== 'resin') return;
        if (sel.params.voxelPreview) {
          sectionFields += `<div class="hint">Each visible pulsed arrival deposits a bounded square marker at the traced hit. The marker follows the moving sample and broadens/fades with X (depth) offset from focus; it is a 2D writing preview, not a dose, threshold, curing, or true 3D-volume calculation.</div>`;
          sectionFields += `<button type="button" id="inspClearVoxels">Clear voxel preview</button>`;
        }

        const candidates = twoPhotonHandoffCandidates(
          state.elements,
          signalHitsFromLastTrace(sel.id),
          sel.id,
        );
        sectionFields += `<div class="two-photon-handoff"><div class="lsechead">Continue the 2PP workflow</div>`;
        if (!candidates.length) {
          sectionFields += `<div class="hint">Aim a compatible ordinary pulsed Laser at this resin sample (500–1064 nm, up to 1 W source power, 10–100 MHz, 50–400 fs) to open the dedicated lithography lab with its settings.</div>`;
        } else {
          const multiple = candidates.length > 1;
          sectionFields += candidates.map(({ laser, numericalAperture, gddFs2, stretchedPulseWidthFs }, index) => {
            const configuredName = String(laser.label || '').trim();
            const name = configuredName || (multiple ? `Laser ${index + 1}` : 'this laser');
            const url = buildTwoPhotonHandoffUrl(laser, undefined, { numericalAperture });
            const gdd = `${Math.abs(gddFs2) < 10 ? gddFs2.toFixed(1) : Math.round(gddFs2).toLocaleString()} fs² GDD`;
            const duration = Number.isFinite(stretchedPulseWidthFs)
              ? `${stretchedPulseWidthFs.toFixed(stretchedPulseWidthFs < 100 ? 1 : 0)} fs at the sample`
              : 'dispersed duration unavailable for this pulse (the detector’s Duration model says why)';
            return `<a class="two-photon-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open Two-Photon Lab with ${esc(name)} <span aria-hidden="true">↗</span></a>` +
              `<div class="hint">Traced centre-wavelength path: ${esc(gdd)} · ${esc(duration)}. The handoff keeps the configured source duration; confirm and apply this qualitative broadening in the lab.</div>`;
          }).join('');
          sectionFields += `<div class="hint">Transfers wavelength, configured source power, repetition rate, configured pulse duration, and the traced objective NA when one compatible objective is unambiguous. Bandwidth, polarization, scan, material, and GDD settings keep that lab's defaults.</div>`;
        }
        sectionFields += `</div>`;
      };
      const flushSection = () => {
        if (!sectionFields) return;
        h += inspectorSection(sectionKey, sectionTitle, sectionFields, {
          open: sectionOpen,
          meta: `${sectionCount} ${sectionCount === 1 ? 'setting' : 'settings'}`,
        });
      };
      for (const p of def.params || []) {
        if (p.hidden) continue;
        // Text annotations own their body directly on the canvas. The
        // inspector retains precise style controls without duplicating an
        // editor in a competing surface.
        if (p.canvasEdit) continue;
        // Physical-size fields that read as presentation rather than physics
        // are rendered down in Label & appearance instead (see below).
        if (isAppearance(p, sel)) continue;
        if (p.show && !p.show(sel.params, sel)) continue;
        if (p.type === 'section') {
          if (sel.type === 'objective' && !objectiveHintInserted) {
            sectionFields += objectiveCouplingHint(sel);
            objectiveHintInserted = true;
          }
          flushSection();
          sectionKey = p.key; sectionTitle = p.label; sectionFields = ''; sectionCount = 0;
          sectionOpen = p.open !== false;
          continue;
        }
        sectionCount++;
        if (p.type === 'heading') { sectionFields += `<div class="lsechead">${esc(p.label)}</div>`; continue; }
        sectionFields += paramField(p, sel);
      }
      if (sel.type === 'objective' && !objectiveHintInserted) sectionFields += objectiveCouplingHint(sel);
      insertVoxelHint();
      flushSection();
    }

    if (!state.embedMode) {
      let positionFields = '';
      positionFields += field('X (mm)', `<input type="number" step="1" data-k="x" value="${Math.round(sel.x * 10) / 10}">`);
      positionFields += field('Y (mm)', `<input type="number" step="1" data-k="y" value="${Math.round(sel.y * 10) / 10}">`);
      if (isRotatable(sel)) {
        positionFields += numberField('Angle (°)', 'data-k="rot"', Math.round((sel.rot || 0) * 10) / 10, {
          min: 0, max: 359, step: 1, slider: true,
        });
      }
      h += inspectorSection('position', 'Position & rotation', positionFields, { open: false });
      if (!def.noLabel) {
        let appearanceFields = '';
        for (const p of def.params || []) {
          if (!isAppearance(p, sel) || p.hidden) continue;
          if (p.show && !p.show(sel.params, sel)) continue;
          appearanceFields += paramField(p, sel);
        }
        appearanceFields += field('Label', `<input type="text" data-k="label" value="${esc(sel.label || '')}">`);
        appearanceFields += field('Show label', `<input type="checkbox" data-k="showLabel" ${sel.showLabel ? 'checked' : ''}>`);
        if (sel.showLabel) {
          const lp = sel.labelPos || 'b';
          appearanceFields += field('Label position', `<select data-k="labelPos">` +
            [['b', 'Below'], ['t', 'Above'], ['l', 'Left'], ['r', 'Right']].map(([v, l]) => `<option value="${v}" ${v === lp ? 'selected' : ''}>${l}</option>`).join('') + `</select>`);
        }
        h += inspectorSection('appearance', 'Label & appearance', appearanceFields, { open: false });
      }
    }
    if (!state.embedMode) {
      h += `<div class="btnrow">${def.singleton ? '' : '<button type="button" id="inspDup">Duplicate</button>'}<button type="button" id="inspDel" class="danger">Delete</button></div>`;
      if (WIKI_TYPES.has(sel.type)) {
        h += `<a class="wiki-link" href="/wiki/${sel.type}/">Explore this element on the Wiki →</a>`;
      }
      // An element whose physics has a calculator page links to it too: the
      // same functions, with every formula, graph and reference.
      if (def.calculator) {
        h += `<a class="wiki-link" href="/calculators/${esc(def.calculator)}/" target="_blank" rel="noopener">Open the ${esc(def.label)} calculator →</a>`;
      }
    }
    panel.innerHTML = h;
  } else {
    const b = sel;
    const isFiber = b.kind === 'fiber';
    const tier = isFiber ? (b.propagate ? 'simulated' : 'configurable') : 'diagram';
    const status = isFiber ? (b.propagate ? 'Simulated' : 'Needs setup') : 'Diagram only';
    const description = isFiber
      ? (b.propagate ? 'Routes incoming light between its two configured ends.' : 'Enable propagation to route light through this fiber path.')
      : 'A visual beam path for explanatory diagrams; it does not affect traced rays.';
    let h = `<div class="inspector-head"><div class="inspector-kicker">Selected path</div>
      <div class="inspector-title-row"><h3>${isFiber ? (b.bare ? 'Bare fiber' : 'Optical fiber') : 'Manual beam'}</h3><span class="cap-badge ${tier}">${status}</span></div>
      <div class="inspector-desc">${description}</div></div>`;
    let appearanceFields = field('Color', `<input type="color" data-k="color" value="${b.color}">`);
    appearanceFields += numberField('Width (px)', 'data-k="width"', b.width, { min: 0.5, max: 20, step: 0.5 });
    if (!isFiber) {
      appearanceFields += field('Dashed', `<input type="checkbox" data-k="dash" ${b.dash ? 'checked' : ''}>`);
      appearanceFields += field('Arrowhead', `<input type="checkbox" data-k="arrow" ${b.arrow ? 'checked' : ''}>`);
      h += inspectorSection('path-appearance', 'Appearance', appearanceFields);
    } else {
      h += inspectorSection('path-appearance', 'Appearance', appearanceFields);
      const argon = b.fiberModel === 'argon';
      if (argon && b.propagate) h += fiberMeasurementHTML(b);
      let propagationFields = field('Beam propagates', `<input type="checkbox" data-k="propagate" ${b.propagate ? 'checked' : ''}>`);
      if (b.propagate) {
        propagationFields += field('Fiber model', `<select data-k="fiberModel"><option value="linear" ${!argon ? 'selected' : ''}>Linear dispersion</option><option value="argon" ${argon ? 'selected' : ''}>Hollow core · argon</option></select>`);
        propagationFields += numberField('Input NA', 'data-k="inputNA"', b.inputNA ?? 0.22, { min: 0.01, max: 0.95, step: 0.01 });
        if (!argon) propagationFields += field('Group index', `<input type="number" data-k="groupIndex" min="1" max="2.2" step="0.001" value="${b.groupIndex ?? 1.468}">`);
        // A step-index fiber's output starts a Gaussian beam (step G1) only
        // when its single-mode core is known: with the input NA it gives V,
        // and the best Gaussian of the LP01 mode at the end face.
        if (!argon) {
          propagationFields += numberField('Single-mode core Ø (µm, 0 = not set)', 'data-k="singleModeCoreUm"', b.singleModeCoreUm ?? 0, { min: 0, max: 100, step: 0.1 });
        }
        const hollowSettings = argon ? normalizeHollowCore(b) : null;
        if (argon) {
          propagationFields += field('Loss model', `<select data-k="lossModel">${CAPILLARY_LOSS_MODELS.map(([v, l]) => `<option value="${v}" ${hollowSettings.lossModel === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
        }
        if (!argon || hollowSettings.lossModel === 'manual') {
          propagationFields += field(argon ? 'Total loss (dB/m)' : 'Loss (dB/m)', `<input type="number" data-k="lossDbPerM" min="0" max="100" step="0.1" value="${b.lossDbPerM ?? 0.2}">`);
        } else {
          propagationFields += field(EXTRA_LOSS_FIELD.label, `<input type="number" data-k="${EXTRA_LOSS_FIELD.key}" min="${EXTRA_LOSS_FIELD.min}" max="${EXTRA_LOSS_FIELD.max}" step="${EXTRA_LOSS_FIELD.step}" value="${hollowSettings[EXTRA_LOSS_FIELD.key]}">`);
        }
        const dispersion = normalizeFiberDispersion(b);
        for (const spec of FIBER_PROPAGATION_FIELDS) {
          // A capillary's β₂ comes from its gas and core, not from a typed value.
          if (argon && spec.key === 'beta2Ps2PerKm') continue;
          propagationFields += field(spec.label, `<input type="number" data-k="${spec.key}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${dispersion[spec.key]}">`);
        }
        if (argon) {
          const hollow = normalizeHollowCore(b);
          for (const spec of HOLLOW_CORE_FIELDS) propagationFields += field(spec.label, `<input type="number" data-k="${spec.key}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${hollow[spec.key]}">`);
          propagationFields += field('Kerr nonlinearity', `<input type="checkbox" data-k="kerrEnabled" ${hollow.kerrEnabled ? 'checked' : ''}>`);
          propagationFields += `<div class="hint">Single-mode argon capillary at 20 °C. Pressure and core size set dispersion and nonlinearity; pulse energy comes from the laser's average power and repetition rate. β₂ + Kerr + loss only; no ionization, higher modes, resonances or self-steepening. Outside the solver's bounds the light continues with linear dispersion only and every readout downstream says so.</div>`;
        } else propagationFields += `<div class="hint">Physical length sets delay, loss and dispersion without changing the drawing. GDD = 1000 × β₂ × length in metres (fs²). Enter β₂ at your reference wavelength; it is applied as a constant across the band, and 0 adds no dispersion. Downstream durations follow the total GDD where the pulse's phase is known. No higher-order, modal or nonlinear propagation.</div>`;
        // one output spec per fiber end; migrate legacy single-spec fibers
        for (const end of [0, 1]) {
          if (!b['out' + end]) b['out' + end] = { mode: b.outMode || 'diverge', na: b.na ?? 0.12, focal: b.focal ?? 20, dia: b.outDia ?? 6 };
        }
        for (const end of [0, 1]) {
          const o = b['out' + end];
          propagationFields += `<div class="lsechead">Output at end ${end === 0 ? 'A' : 'B'}</div>`;
          propagationFields += field('Style', `<select data-fend="${end}" data-fk="mode">
            <option value="diverge" ${o.mode !== 'focus' ? 'selected' : ''}>Diverging (NA)</option>
            <option value="focus" ${o.mode === 'focus' ? 'selected' : ''}>Lensed (focus)</option></select>`);
          if (o.mode !== 'focus') {
            propagationFields += numberField('NA', `data-fend="${end}" data-fk="na"`, o.na ?? 0.12, { min: 0.01, max: 0.95, step: 0.01 });
          } else {
            propagationFields += field('Focal length (mm)', `<input type="number" data-fend="${end}" data-fk="focal" min="2" max="500" step="1" value="${o.focal ?? 20}">`);
            propagationFields += numberField('Output beam Ø (mm)', `data-fend="${end}" data-fk="dia"`, o.dia ?? 6, { min: 1, max: 30, step: 0.5 });
          }
        }
        propagationFields += `<div class="hint">Ends A and B are marked on the canvas while the fiber is selected. Light entering one end exits the other with that end's output spec.</div>`;
      } else {
        propagationFields += `<div class="hint">Connectors block incoming beams. Enable propagation to relaunch the beam from the other end.</div>`;
      }
      h += inspectorSection('fiber-propagation', 'Propagation', propagationFields);
    }
    h += `<div class="hint">Drag the round handles on the canvas to reshape ${isFiber ? 'the fiber' : 'the beam'}.</div>`;
    h += `<div class="btnrow"><button type="button" id="inspDup">Duplicate</button><button type="button" id="inspDel" class="danger">Delete</button></div>`;
    panel.innerHTML = h;
  }

  panel.querySelectorAll('input,select').forEach(inp => {
    inp.addEventListener('input', () => applyInput(inp));
    inp.addEventListener('change', () => applyInput(inp, true));
  });
  panel.querySelectorAll('[data-section]').forEach(section => {
    section.addEventListener('toggle', () => sectionState.set(section.dataset.section, section.open));
  });
  // A readout's pop-up opens under its button, kept inside the window: the
  // click runs before the popover is shown, so it never appears elsewhere.
  panel.querySelectorAll('[data-readout-info]').forEach(button => {
    button.addEventListener('click', () => {
      const popup = panel.querySelector(`[data-readout-popup="${button.dataset.readoutInfo}"]`);
      if (!popup) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 32);
      popup.style.left = `${Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16))}px`;
      popup.style.top = `${rect.bottom + 6}px`;
    });
  });
  // Too near the bottom of the window, it opens above its button instead.
  panel.querySelectorAll('[data-readout-popup]').forEach(popup => {
    popup.addEventListener('toggle', event => {
      if (event.newState !== 'open') return;
      const button = panel.querySelector(`[data-readout-info="${popup.dataset.readoutPopup}"]`);
      const box = popup.getBoundingClientRect();
      if (!button || box.bottom <= window.innerHeight - 16) return;
      popup.style.top = `${Math.max(16, button.getBoundingClientRect().top - 6 - box.height)}px`;
    });
  });
  const del = panel.querySelector('#inspDel');
  if (del) del.addEventListener('click', () => document.dispatchEvent(new CustomEvent('optics:delete')));
  const dup = panel.querySelector('#inspDup');
  if (dup) dup.addEventListener('click', () => document.dispatchEvent(new CustomEvent('optics:duplicate')));
  const connectScreen = panel.querySelector('#inspConnectScreen');
  if (connectScreen) connectScreen.addEventListener('click', () => {
    const s = findSelected();
    if (s) document.dispatchEvent(new CustomEvent('optics:connectscreen', { detail: { sensorId: s.id } }));
  });
  const clearVoxels = panel.querySelector('#inspClearVoxels');
  if (clearVoxels) clearVoxels.addEventListener('click', () => {
    const s = findSelected();
    if (s?.type === 'stage') document.dispatchEvent(new CustomEvent('optics:clearvoxels', { detail: { stageId: s.id } }));
  });
  // wavefront-shaper layer add/remove
  const addBtn = panel.querySelector('#layerAdd');
  if (addBtn) addBtn.addEventListener('click', () => {
    const s = findSelected();
    if (!s) return;
    pushUndo();
    if (!Array.isArray(s.params.layers)) s.params.layers = [];
    s.params.layers.push(newShaperLayer());
    changed();
    renderInspector();
  });
  const aotfAdd = panel.querySelector('#aotfChannelAdd');
  if (aotfAdd) aotfAdd.addEventListener('click', () => {
    const s = findSelected();
    if (!s) return;
    pushUndo();
    const list = normalizeAotfChannels(s.params.channels);
    if (list.length < MAX_AOTF_CHANNELS) list.push(newAotfChannel());
    s.params.channels = list;
    changed();
    renderInspector();
  });
  panel.querySelectorAll('[data-acdel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s) return;
      const list = normalizeAotfChannels(s.params.channels);
      if (list.length <= 1) return;   // an AOTF with no tone is just a window
      pushUndo();
      list.splice(+btn.dataset.acdel, 1);
      s.params.channels = list;
      changed();
      renderInspector();
    });
  });
  panel.querySelectorAll('[data-ldel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s) return;
      pushUndo();
      s.params.layers.splice(+btn.dataset.ldel, 1);
      changed();
      renderInspector();
    });
  });
  // lens-group surface-table structure changes. A preset is copied only at
  // the moment a row is actually changed, so selecting and inspecting a
  // preset never mutates saved state.
  const addSurface = panel.querySelector('#surfaceAdd');
  if (addSurface) addSurface.addEventListener('click', () => {
    const s = findSelected();
    if (!s || s.type !== 'lensgroup') return;
    const rows = normalizeSurfaceTable(surfaceRowsOf(s.params));
    if (rows.length >= MAX_SURFACE_ROWS) return;
    pushUndo();
    rows.splice(rows.length - 1, 0, {
      r: 0, thickness: 4, glass: 'nbk7', stop: false, stopDiameter: 12,
    });
    s.params.rows = normalizeSurfaceTable(rows);
    s.params.preset = 'custom';
    changed();
    renderInspector();
  });
  panel.querySelectorAll('[data-sdel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s || s.type !== 'lensgroup') return;
      const rows = normalizeSurfaceTable(surfaceRowsOf(s.params));
      if (rows.length <= 2) return;
      pushUndo();
      rows.splice(+btn.dataset.sdel, 1);
      s.params.rows = normalizeSurfaceTable(rows);
      s.params.preset = 'custom';
      changed();
      renderInspector();
    });
  });
  panel.querySelectorAll('[data-smove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s || s.type !== 'lensgroup') return;
      const rows = normalizeSurfaceTable(surfaceRowsOf(s.params));
      const from = +btn.dataset.smove, to = from + Number(btn.dataset.sdir);
      if (from < 0 || from >= rows.length || to < 0 || to >= rows.length) return;
      pushUndo();
      [rows[from], rows[to]] = [rows[to], rows[from]];
      s.params.rows = normalizeSurfaceTable(rows);
      s.params.preset = 'custom';
      changed();
      renderInspector();
    });
  });
  panel.querySelectorAll('[data-snull]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s || s.type !== 'lensgroup') return;
      const result = nullSurfaceTableAxialColour(surfaceRowsOf(s.params), +btn.dataset.snull, {
        diameter: s.params.dia,
      });
      const message = result.converged && result.improved
        ? `Axial colour nulled to ${Number(result.residual.toPrecision(3))} mm at R = ${Number(result.radius.toFixed(4))} mm.`
        : result.converged
          ? `Axial colour is already nulled (${Number(result.residual.toPrecision(3))} mm).`
          : 'No finite same-power axial-colour null was found with this radius.';
      if (result.converged && result.improved) {
        pushUndo();
        s.params.rows = result.rows;
        s.params.preset = 'custom';
        changed();
        renderInspector();
      }
      document.dispatchEvent(new CustomEvent('optics:toast', { detail: { message } }));
    });
  });
  // specimen signal-channel add/remove
  const addSignal = panel.querySelector('#signalAdd');
  if (addSignal) addSignal.addEventListener('click', () => {
    const s = findSelected();
    if (!s) return;
    pushUndo();
    materializeChannels(s);
    // Default to the first signal this specimen type actually offers.
    const kinds = signalKindsFor(specimenTypeOf(s.params));
    s.params.channels.push(seededChannel(kinds[0]?.[0] || 'fluor', s));
    changed();
    renderInspector();
  });
  panel.querySelectorAll('[data-cdel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = findSelected();
      if (!s) return;
      pushUndo();
      materializeChannels(s);
      s.params.channels.splice(+btn.dataset.cdel, 1);
      changed();
      renderInspector();
    });
  });
}

// A pre-channels sketch shows its legacy single `mode` as one derived row.
// The first edit writes that row into params.channels for real and retires
// the legacy field, so the two can never disagree afterwards.
// Surface an unphysical or under-specified channel as a toast the moment it
// is configured, on top of the inline warning the row already carries — a
// setting that silently emits nothing is worse than one that says why.
function warnAboutChannel(channel, sel) {
  const message = channelWarning(channel, incidentBeamsAt(sel));
  if (message) document.dispatchEvent(new CustomEvent('optics:toast', { detail: { message } }));
}

function materializeChannels(sel) {
  if (!Array.isArray(sel.params.channels) || !sel.params.channels.length) {
    sel.params.channels = sampleChannels(sel.params).map(c => ({ ...c }));
  }
  if (sel.params.mode !== undefined) sel.params.mode = 'none';
}

// Switching specimen type swaps in that type's own defaults. Channels are
// cleared because the two signal menus share no entries — a linear
// specimen's fluorescence is not a nonlinear specimen's 2PEF — and keeping
// stale rows would leave the list showing signals the type cannot produce.
function applySpecimenTypePreset(sel) {
  const p = sel.params;
  const type = specimenTypeOf(p);
  p.channels = [];
  if (type === 'absorbing') {
    Object.assign(p, { transmitExc: true, transmission: 0.8, voxelPreview: false });
  } else if (type === 'resin') {
    Object.assign(p, { transmitExc: true, transmission: 0.85, voxelPreview: true });
    if (p.resinFluorescence) p.channels = [seededChannel('tpef', sel)];
  } else if (type === 'linear') {
    Object.assign(p, { transmitExc: true, transmission: 0.8, voxelPreview: false });
    p.channels = [seededChannel('fluor', sel)];
  } else if (type === 'nonlinear') {
    Object.assign(p, { transmitExc: true, transmission: 0.8, voxelPreview: false });
    p.channels = [seededChannel('shg', sel)];
  }
  // The legacy per-material field is what pre-type sketches were read from;
  // once a type is chosen explicitly it must stop competing with it.
  if (p.sampleKind !== undefined) p.sampleKind = 'generic';
  p.mode = 'none';
}

// A new channel starts at whatever the bench currently implies, so adding
// fluorescence to a 900 nm bench offers 920 nm rather than a fixed 520 nm.
function seededChannel(kind, sel) {
  const c = newSampleChannel(kind);
  const seeded = defaultEmissionWl(kind, drivingExcitationWl(incidentWlsAt(sel)));
  if (seeded) c.wl = seeded;
  return c;
}

export function applyInput(inp, rebuild = false) {
  const sel = findSelected();
  if (!sel) return;
  const key = inp.dataset.k, pkey = inp.dataset.p;
  let val;
  if (inp.type === 'checkbox') val = inp.checked;
  else if (inp.type === 'range' && inp.dataset.scale === 'log') {
    // A ladder value: already on the param's step and within its limits.
    val = logSliderValue(parseFloat(inp.value), Number(inp.dataset.logMin), Number(inp.dataset.logMax), Number(inp.dataset.logStep));
    inp.setAttribute('aria-valuetext', String(val));
  }
  else if (inp.type === 'number' || inp.type === 'range') {
    val = parseFloat(inp.value);
    if (!Number.isFinite(val)) return;
    // Only clamp (and rewrite the visible text) on commit (blur/change), not
    // on every keystroke — otherwise clearing a field and typing a new
    // value gets overwritten mid-edit the moment a leading digit sequence
    // is momentarily below min (e.g. clearing "532" and typing "9" of a
    // new "920" snaps to the min wavelength, corrupting the rest of the typed text).
    if (rebuild) {
      const min = parseFloat(inp.min), max = parseFloat(inp.max);
      if (Number.isFinite(min)) val = Math.max(min, val);
      if (Number.isFinite(max)) val = Math.min(max, val);
      if (parseFloat(inp.value) !== val) inp.value = String(val);
    }
  }
  else val = inp.value;
  if (inp.dataset.controlId) {
    const logPosition = range => logSliderPosition(val, Number(range.dataset.logMin), Number(range.dataset.logMax), Number(range.dataset.logStep));
    panel.querySelectorAll('[data-control-id]').forEach(peer => {
      if (peer === inp || peer.dataset.controlId !== inp.dataset.controlId) return;
      if (peer.dataset.scale === 'log') {
        peer.value = String(logPosition(peer));
        peer.setAttribute('aria-valuetext', String(val));
      } else peer.value = String(val);
    });
    const range = inp.dataset.controlRole === 'range'
      ? inp
      : [...panel.querySelectorAll('[data-control-id]')].find(peer =>
        peer.dataset.controlId === inp.dataset.controlId && peer.dataset.controlRole === 'range');
    if (range) {
      // Dragged directly, the fill follows the thumb, not the quantized value.
      const progress = range.dataset.scale === 'log'
        ? 100 * (range === inp ? Number(range.value) : logPosition(range)) / Number(range.max)
        : sliderProgress(val, Number(range.min), Number(range.max));
      range.style.setProperty('--range-progress', `${progress}%`);
    }
  }
  if (inp.maxLength > 0 && typeof val === 'string' && val.length > inp.maxLength) {
    val = val.slice(0, inp.maxLength);
    inp.value = val;
  }
  if (inp.dataset.neg) val = -Math.abs(val); // − sign lives outside the box
  if (!undoArmed) { pushUndo(); undoArmed = true; }

  // A `derived` field has no storage of its own — commit through its
  // declared setter instead of the
  // generic sel.params[pkey] assignment below, so it stays impossible for
  // it to hold a value that disagrees with the param it derives from.
  if (inp.dataset.derived) {
    const spec = (registry[sel.type]?.params || []).find(p => p.key === pkey);
    if (spec?.set) spec.set(sel.params, val);
    changed();
    refreshReadouts(sel);
    refreshDerivedSelects(sel);
    if (rebuild) renderInspector();
    return;
  }

  if (inp.dataset.derivedSelect) {
    const spec = (registry[sel.type]?.params || []).find(p => p.key === pkey);
    if (spec?.set) spec.set(sel.params, val);
    changed();
    refreshReadouts(sel);
    if (rebuild) renderInspector();
    return;
  }

  // per-end fiber output fields
  if (inp.dataset.fend !== undefined) {
    const o = sel['out' + inp.dataset.fend];
    if (!o) return;
    o[inp.dataset.fk] = val;
    changed();
    if (rebuild && inp.dataset.fk === 'mode') renderInspector();
    return;
  }

  // standard optic size dropdown (½″ / 1″ / 2″ / custom)
  if (inp.dataset.optsize) {
    if (inp.value === 'custom') {
      // nudge off the standard value so the custom field appears
      const cur = sel.params[pkey];
      if (cur === 12.7 || cur === 25.4 || cur === 50.8) sel.params[pkey] = Math.round(cur);
    } else {
      sel.params[pkey] = parseFloat(inp.value);
    }
    changed();
    if (rebuild) renderInspector();
    return;
  }

  // specimen signal-channel fields
  if (inp.dataset.ci !== undefined) {
    materializeChannels(sel);
    const c = sel.params.channels[+inp.dataset.ci];
    if (!c) return;
    const ckey = inp.dataset.ck;
    if (ckey === 'autoWl') {
      // A two-option enum standing in for a boolean. Pinning the wavelength
      // seeds the box with whatever the bench currently implies, so the user
      // edits a sensible number instead of a stale one.
      c.autoWl = val === 'auto';
      if (!c.autoWl) {
        const seeded = defaultEmissionWl(c.kind, drivingExcitationWl(incidentWlsAt(sel)));
        if (seeded) c.wl = seeded;
      }
    } else if (ckey === 'kind') {
      if (ISOTROPIC_KINDS.has(val)) c.nrays = emissionRayCountAfterKindChange(c, val);
      c.kind = val;
    } else if (ckey === 'transferEff') {
      c.transferEff = Math.min(0.5, Math.max(0.01, val / 100)); // shown as a percentage
    } else {
      c[ckey] = ckey === 'nrays' ? emissionRayCount({ kind: c.kind, nrays: val }) : val;
    }
    changed();
    warnAboutChannel(c, sel);
    // Switching kind changes which fields apply at all, so rebuild the rows.
    // 'wl' redraws so the inline warning tracks the value just committed.
    if (rebuild && ['kind', 'autoWl', 'epi', 'autoColor', 'material', 'wl', 'nrays', 'requireOverlap', 'fluorophore'].includes(ckey)) renderInspector();
    return;
  }

  // wavefront-shaper layer fields
  if (inp.dataset.aci !== undefined) {
    const list = normalizeAotfChannels(sel.params.channels);
    const c = list[+inp.dataset.aci];
    if (c) {
      c[inp.dataset.ack] = val;
      sel.params.channels = normalizeAotfChannels(list);
    }
    changed();
    if (rebuild) renderInspector();
    return;
  }
  if (inp.dataset.li !== undefined) {
    const layers = sel.params.layers;
    const ly = layers && layers[+inp.dataset.li];
    if (!ly) return;
    ly[inp.dataset.lk] = val;
    changed();
    if (rebuild && inp.dataset.lk === 'type') renderInspector();
    return;
  }

  // Lens-group surface fields. Read from surfaceRowsOf() first so the first
  // edit of an authoritative preset copies exactly what is visible, then
  // switch to custom before storing the edited table.
  if (inp.dataset.si !== undefined) {
    if (sel.type !== 'lensgroup') return;
    const rows = normalizeSurfaceTable(surfaceRowsOf(sel.params));
    const row = rows[+inp.dataset.si];
    if (!row) return;
    row[inp.dataset.sk] = val;
    sel.params.rows = normalizeSurfaceTable(rows);
    sel.params.preset = 'custom';
    changed();
    refreshReadouts(sel);
    if (rebuild) renderInspector();
    return;
  }

  if (key) sel[key] = key === 'rot' ? ((val % 360) + 360) % 360 : val;
  else if (pkey) {
    sel.params[pkey] = val;
    if (pkey === 'specimenType') applySpecimenTypePreset(sel);
    if (pkey === 'resinFluorescence' && val && !sampleChannels(sel.params).length) {
      sel.params.channels = [seededChannel('tpef', sel)];
    }
    if (sel.type === 'autocorrelator' && pkey === 'measurementMode') applyScopeSpanForMode(sel);
    if (sel.type === 'objective') Object.assign(sel.params, normalizeObjectiveParams(sel.params));
  }
  // Only on commit: mid-keystroke, typing "700" into the band maximum passes
  // through "7", and lifting the duration to that momentary band's floor
  // would outlive the edit.
  if (rebuild && sel.type === 'sclaser') Object.assign(sel.params, normalizeSupercontinuumParams(sel.params));
  if (rebuild && sel.type === 'zoom') Object.assign(sel.params, normalizeZoomParams(sel.params));
  changed();
  if (pkey) {
    refreshReadouts(sel);
    refreshDerivedSelects(sel);
  }
  // Each continuum endpoint sets the other field's valid range. Refresh on
  // commit so the next edit uses the current endpoint, without stealing typing.
  if (rebuild && sel.type === 'sclaser' && ['scMin', 'scMax'].includes(pkey)) {
    renderInspector();
    return;
  }
  // A zoom's region bounds its magnification and its scale bar, so a new
  // size can change both fields and their limits.
  if (rebuild && sel.type === 'zoom' && ['w', 'h'].includes(pkey)) {
    renderInspector();
    return;
  }
  // While a pulsed laser is transform-limited its bandwidth is derived from
  // the pulse duration, so the field is hidden and nothing needs syncing.
  // Switching TL off reveals it — seed it from the width the pulse actually
  // had a moment ago, so the spectrum stays continuous across the toggle
  // instead of jumping to an unrelated stored default.
  // Switching to chirped initializes the bandwidth from the current
  // transform-limited pulse and resets the GDD to zero, so the emitted pulse
  // is unchanged; previous chirped settings are replaced. Every authorable
  // duration's bandwidth fits the bandwidth field. Switching to
  // transform-limited restores the last transform-limited duration and can
  // change the spectrum: deriving a duration from the chirped bandwidth could
  // imply one outside the 1 fs – 1 ms the transform-limited field accepts.
  if (rebuild && sel.type === 'pulsedlaser' && pkey === 'transformLimited' && val === false) {
    // Every authorable duration's bandwidth lies inside the field's fixed
    // bounds, so the value a save writes is the value a reload keeps.
    sel.params.bandwidth = roundSig(transformLimitedBandwidthNm(
      sel.params.pulseWidthFs, sel.params.wavelength, sel.params.pulseShape || 'gauss'));
    sel.params.chirpGddFs2 = 0;
    changed();
    renderInspector();
    return;
  }
  if (rebuild && (key === 'fiberModel' || key === 'lossModel' || key === 'propagate' || key === 'outMode' || key === 'showLabel')) { renderInspector(); return; }
  // The objective's coupling status is derived from its placed pose. Keep the
  // hint in step with committed coordinate/rotation edits just as the canvas
  // layer already is; otherwise the panel can describe the previous target.
  if (rebuild && sel.type === 'objective' && ['x', 'y', 'rot'].includes(key)) { renderInspector(); return; }
  // conditional params (show/hide) need a panel rebuild — only on 'change' to not steal focus
  if (rebuild && REBUILD_ON_COMMIT_KEYS.includes(pkey)) { renderInspector(); return; }
  // A note that explains a param's current setting has to follow the setting.
  if (rebuild && pkey && (registry[sel.type]?.params || []).some(p => p.key === pkey && typeof p.note === 'function')) { renderInspector(); return; }
  // A readout is derived from the other params, so any committed edit can
  // change it. Rebuilding on commit (never mid-keystroke) is what keeps a
  // peak power or a transform-limited bandwidth from going stale on screen.
  if (rebuild && pkey && (registry[sel.type]?.params || []).some(p => p.type === 'readout' || p.type === 'derived')) renderInspector();
}
