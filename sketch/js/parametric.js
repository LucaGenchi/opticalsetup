// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { C_MM_PER_NS, gatedWidthFs, gatedWithin } from './pulses.js';
import { filteredPulseDuration, sourceSpectralPhase } from './glass.js';

// An application-imposed ceiling on every authored conversion fraction, not a
// physical limit: published single-pass second-harmonic conversion and OPO
// pump depletion both reach well above this. It keeps the workbench's authored
// fractions in a conservative range for now. The OPO has its own control and
// ceiling below, because its depletion is a multi-pass result rather than a
// single-pass efficiency.
//
// It lives here, in a module nothing else in the chain imports back, because
// elements.js reads it while building its parameter list: exported from the
// tracer it sat on an import cycle, and loading the tracer first left it
// uninitialised.
export const MAX_CONVERSION = 0.6;

// The OPO's own ceiling. Its control is pump depletion, the fraction of the
// pump the oscillator removes, which builds up over many round trips of the
// resonant signal: singly resonant OPOs are reported at 78 % and 93 %. The cap
// stops short of total depletion, which the ideal plane-wave model reaches
// only at one operating point.
export const MAX_OPO_DEPLETION = 0.95;

// Supercontinuum in a bulk crystal: where the spectrum ends, from the pump
// wavelength and the medium. The anchors are reference data taken from the
// review by Dubietis, Tamošauskas, Šuminas, Jukna and Couairon, "Ultrafast
// supercontinuum generation in bulk condensed media", Lith. J. Phys. 57,
// 113-157 (2017), section 5, each at the pump it was given for. They come
// from heterogeneous experiments -- different focusing, energies, durations
// and lengths -- so a band between two anchors is an authored interpolation,
// not a prediction. Pumps outside the anchors this table includes get no
// estimate; that is a boundary of this table, not of the literature, which
// reports other pumps too.
//
// Tags after the edge say what kind of reference an anchor is:
//   'atLeast' -- a red edge limited by the detector: the spectrum went further.
//   'typical' -- the review's typical span under common conditions, a summary
//                of several experiments rather than one.
//   'range'   -- one span the review gives for a range of pumps, placed at
//                both ends of that range: YAG's blue cut-off, "fairly stable"
//                at 530 nm across 1.1-1.6 µm, and CaF2's 340 nm-3.3 µm from
//                combined 2.1-2.2 µm data. They are not two measurements.
// `transparentFromNm` is the short end of the 10 % transmission range through
// 1 mm (Table 1).
export const SC_MEDIA = {
  yag: {
    label: 'YAG', transparentFromNm: 210,
    blue: [[515, 390], [800, 420], [1100, 530, 'range'], [1600, 530, 'range'], [2000, 510], [2150, 450]],
    red: [[515, 625], [800, 1600], [2000, 2500, 'atLeast'], [2150, 2500, 'atLeast']],
  },
  sapphire: {
    label: 'Sapphire', transparentFromNm: 190,
    // 1100 nm at 800 nm is the usual tight focusing; loose focusing in a
    // longer plate reached beyond 1600 nm.
    blue: [[400, 350], [515, 340], [800, 410, 'typical'], [2000, 470]],
    red: [[400, 700], [515, 650], [800, 1100, 'typical'], [2000, 2500, 'atLeast']],
  },
  fusedsilica: {
    label: 'Fused silica', transparentFromNm: 180,
    blue: [[594, 415], [800, 390, 'typical']],
    red: [[594, 720], [800, 1000, 'typical']],
  },
  caf2: {
    label: 'CaF₂', transparentFromNm: 120,
    blue: [[800, 300], [2100, 340, 'range'], [2200, 340, 'range']],
    red: [[800, 2000], [2100, 3300, 'range'], [2200, 3300, 'range']],
  },
};

// The two anchors around `x` in a sorted table, or null outside it.
function bracket(table, x) {
  if (x < table[0][0] || x > table[table.length - 1][0]) return null;
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) return [table[i - 1], table[i]];
  }
  return [table[0], table[0]];
}

const lerp = ([x0, y0], [x1, y1], x) => (x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0));

// The band for a pump at `pumpNm` in `medium`:
//   { state: 'estimate', minNm, maxNm, measured, summary, redAtLeast }
//   { state: 'unsupported', fromNm, toNm }  -- the pumps the medium has data for
// Each edge is interpolated linearly in wavelength between its own
// neighbouring anchors. `measured` is set only when both edges sit on
// anchors from single experiments at this pump; `summary` when they sit on
// anchors but one is a typical span or a range summary.
export function supercontinuumRange(pumpNm, medium) {
  const data = SC_MEDIA[medium] || SC_MEDIA.yag;
  const fromNm = Math.max(data.blue[0][0], data.red[0][0]);
  const toNm = Math.min(data.blue[data.blue.length - 1][0], data.red[data.red.length - 1][0]);
  const blue = Number.isFinite(pumpNm) ? bracket(data.blue, pumpNm) : null;
  const red = Number.isFinite(pumpNm) ? bracket(data.red, pumpNm) : null;
  if (!blue || !red) return { state: 'unsupported', fromNm, toNm };
  const at = pair => pair.filter(([pump]) => pump === pumpNm);
  const onAnchors = at(blue).length > 0 && at(red).length > 0;
  const summarised = [...at(blue), ...at(red)].some(anchor => anchor.includes('typical') || anchor.includes('range'));
  const redUsed = at(red).length ? at(red) : red;
  return {
    state: 'estimate',
    minNm: Math.max(data.transparentFromNm, lerp(blue[0], blue[1], pumpNm)),
    maxNm: lerp(red[0], red[1], pumpNm),
    measured: onAnchors && !summarised,
    summary: onAnchors && summarised,
    redAtLeast: redUsed.some(anchor => anchor.includes('atLeast')),
    fromNm, toNm,
  };
}

// Optical parametric oscillation for the crystal's `convert: 'opo'` mode: a
// phenomenological singly resonant oscillator, not a cavity simulation.
//
// Energy. A pump photon splits into a signal and an idler photon,
// 1/λp = 1/λs + 1/λi. The cavity holds the signal at its authored wavelength;
// the idler takes up whatever the arriving pump dictates.
//
// Power. A fixed, authored fraction of the pump is converted. Signal and
// idler are generated with equal photon fluxes (Manley–Rowe), so the
// generated powers divide as P_s/P_i = λi/λs. This is the lossless generated
// split: what leaves a real resonator also depends on its output coupling
// and losses. Threshold and pump depletion are not modelled.
//
// Linewidths are FWHM in wavenumber, where energy conservation is linear.
// Unless both are authored, the idler is the pump and signal combined as
// uncorrelated Gaussians (widths in quadrature); correlated fluctuations
// would change that. A narrow line is a Gaussian in wavelength; a broad one
// is sampled from its Gaussian in wavenumber, with the 1/λ² Jacobian.
//
// Pulses keep the pump's train timing, including its accumulated delay. Their
// duration is the pump's times an authored factor, never shorter than their
// bandwidth allows, and their spectral phase is unknown unless declared
// transform-limited. The output spectra are Gaussian, so their transform
// limit uses the Gaussian time–bandwidth product.

import { gaussianSpectrum, spectrumStats, spectrumSupport } from './spectrum.js';

const NM_CM = 1e7; // λ[nm] · σ[cm⁻¹]
const C_CM_PER_FS = 2.99792458e-5;
const GAUSS_TBP = 0.441;
const SIGMA_PER_FWHM = 1 / (2 * Math.sqrt(2 * Math.LN2));
// Up to this fractional width a Gaussian in wavelength is indistinguishable
// from the Gaussian in wavenumber it stands for.
const NARROW = 0.01;
const SPECTRUM_GRID = 129;
const SUPPORT_SIGMAS = 3;

export const nmToWavenumberWidth = (wl, fwhmNm) => (wl > 0 && fwhmNm > 0 ? NM_CM * fwhmNm / (wl * wl) : 0);
export const wavenumberToNmWidth = (wl, widthCm) => (wl > 0 && widthCm > 0 ? wl * wl * widthCm / NM_CM : 0);

// Transform-limited FWHM duration of a Gaussian spectrum `widthCm` wide. A
// zero width has no finite limit.
export const transformLimitFs = widthCm => (widthCm > 0 ? GAUSS_TBP / (C_CM_PER_FS * widthCm) : Infinity);

// Idler wavelength from energy conservation, or null when the signal leaves
// no positive idler frequency (signal at or beyond the pump frequency).
export function idlerWavelength(pumpWl, signalWl) {
  if (!(Number.isFinite(pumpWl) && pumpWl > 0 && Number.isFinite(signalWl) && signalWl > 0)) return null;
  const inv = 1 / pumpWl - 1 / signalWl;
  return inv > 1e-9 ? 1 / inv : null;
}

// Shared OPO/OPA photon accounting. Wavelengths are nm. The practical idler
// bound is inherited from idlerWavelength; null means unsupported, not an
// emitted ray at infinity. Shares apply to GENERATED power, not to a seed.
export function parametricPair(pumpWl, signalWl) {
  const idlerWl = idlerWavelength(pumpWl, signalWl);
  if (idlerWl === null) return null;
  const signalShare = pumpWl / signalWl;
  return {
    pumpWl, signalWl, idlerWl, signalShare, idlerShare: 1 - signalShare,
    degenerate: Math.abs(idlerWl - signalWl) <= 1e-9 * Math.max(idlerWl, signalWl),
  };
}

// Collinear phase mismatch, in rad/m, with optional FIRST-order QPM.
// The caller supplies the three refractive indices at their respective
// wavelengths/polarizations. This is not a material dispersion database or
// an angle/temperature solver. null rejects invalid input; zero is matched.
export function parametricMismatch({ pumpWl, signalWl, nPump, nSignal, nIdler, polingPeriodUm = 0 }) {
  const pair = parametricPair(pumpWl, signalWl);
  if (!pair || ![nPump, nSignal, nIdler].every(n => Number.isFinite(n) && n > 0)
      || !Number.isFinite(polingPeriodUm) || polingPeriodUm < 0) return null;
  const mismatch = 2 * Math.PI * (1e9 * (nPump / pumpWl - nSignal / signalWl - nIdler / pair.idlerWl)
    - (polingPeriodUm > 0 ? 1e6 / polingPeriodUm : 0));
  return Number.isFinite(mismatch) ? mismatch : null;
}

// Plane-wave amplitude gain Γ0 in 1/m (Baumgartner & Byer, 1979, eq. 46).
// dEffPmV is the EFFECTIVE coefficient, including any QPM duty-cycle factor;
// pumpIntensityWm2 is the supplied local intensity, not average laser power.
// No implicit pulse-duty or Gaussian-beam conversion happens here.
export function parametricGainCoefficient({ pumpWl, signalWl, nPump, nSignal, nIdler, dEffPmV, pumpIntensityWm2 }) {
  const pair = parametricPair(pumpWl, signalWl);
  if (!pair || ![nPump, nSignal, nIdler].every(n => Number.isFinite(n) && n > 0)
      || !Number.isFinite(dEffPmV) || !Number.isFinite(pumpIntensityWm2) || pumpIntensityWm2 < 0) return null;
  if (dEffPmV === 0 || pumpIntensityWm2 === 0) return 0;
  // Log space avoids intermediate overflow/underflow for malformed extreme
  // inputs. A coefficient outside finite JS arithmetic is rejected.
  const logSquared = Math.log(8 * Math.PI ** 2 / (8.8541878128e-12 * 299792458))
    + 2 * (Math.log(Math.abs(dEffPmV)) - Math.log(1e12)) + Math.log(pumpIntensityWm2)
    - Math.log(signalWl * 1e-9) - Math.log(pair.idlerWl * 1e-9)
    - Math.log(nPump) - Math.log(nSignal) - Math.log(nIdler);
  const coefficient = Math.exp(logSquared / 2);
  return Number.isFinite(coefficient) ? coefficient : null;
}

// Finite diagnostic ceiling, NOT a physical saturation law. The budget layer
// must still debit the pump. Returning the log excess also lets that layer
// allocate highly unequal requests without using this numerical ceiling.
export const MAX_PARAMETRIC_GAIN = 1e100;

// Unseeded-idler, nondegenerate, undepleted plane-wave SIGNAL power gain:
// G = 1 + Γ0² sinh²(gL)/g², g² = Γ0² - (Δk/2)².
// For imaginary g use sin; at g=0 use the continuous limit 1+(Γ0 L)².
// Unlike the restricted cosh²(gL) approximation, this stays >=1 in the
// oscillatory mismatch regime. It is NOT same-mode phase-sensitive gain.
// See docs/opa-physics.md for sources and the deliberate v1 boundary.
export function parametricSmallSignalGain({ gammaPerM, lengthM, deltaKPerM = 0 }) {
  if (![gammaPerM, lengthM, deltaKPerM].every(Number.isFinite) || gammaPerM < 0 || lengthM < 0) return null;
  if (gammaPerM === 0 || lengthM === 0) return { gain: 1, excess: 0, logExcess: null, regime: 'unity', capped: false };
  const mismatch = Math.abs(deltaKPerM) / 2;
  const scale = Math.max(gammaPerM, mismatch);
  const squared = (gammaPerM / scale) ** 2 - (mismatch / scale) ** 2;
  const logA = Math.log(gammaPerM) + Math.log(lengthM);
  let logExcess, regime;
  if (squared === 0) {
    regime = 'boundary'; logExcess = 2 * logA;
  } else {
    regime = squared > 0 ? 'exponential' : 'oscillatory';
    const root = Math.sqrt(Math.abs(squared));
    const logX = Math.log(scale) + Math.log(root) + Math.log(lengthM);
    const x = Math.exp(logX);
    if (!Number.isFinite(x)) return null;
    if (x < 1e-4) {
      // sinh(x)/x and sin(x)/x approach 1 without cancellation.
      logExcess = 2 * logA + 2 * Math.log1p(Math.sign(squared) * x * x / 6 + x ** 4 / 120);
    } else {
      const logRatio = Math.log(gammaPerM / scale) - Math.log(root);
      const logWave = squared > 0
        ? (x > 20 ? x - Math.LN2 + Math.log1p(-Math.exp(-2 * x)) : Math.log(Math.sinh(x)))
        : Math.log(Math.abs(Math.sin(x)));
      logExcess = 2 * (logRatio + logWave);
    }
  }
  if (Number.isNaN(logExcess) || logExcess === Infinity) return null;
  const capped = logExcess > Math.log(MAX_PARAMETRIC_GAIN);
  const excess = Math.exp(Math.min(Math.log(MAX_PARAMETRIC_GAIN), logExcess));
  return { gain: 1 + excess, excess, logExcess: Number.isFinite(logExcess) ? logExcess : null, regime, capped };
}

// Spectral FWHM of the arriving pump, in nm. A filtered or structured
// spectrum is reduced to its FWHM here: the model is Gaussian throughout.
export function pumpWidthNm(ray) {
  const stats = ray?.spec ? spectrumStats(ray.spec) : null;
  if (stats && stats.fwhm > 0) return stats.fwhm;
  return Math.max(0, Number(ray?.bw) || 0);
}

// A Gaussian in wavenumber sampled onto a wavelength grid (with the 1/λ²
// Jacobian) and normalised to a peak of 1.
function sampledWavenumberGaussian(wl, widthCm) {
  const center = NM_CM / wl, sd = widthCm * SIGMA_PER_FWHM;
  const reach = SUPPORT_SIGMAS * sd;
  const lo = NM_CM / (center + reach);
  const hi = NM_CM / Math.max(center * 0.05, center - reach);
  const w = [];
  for (let i = 0; i < SPECTRUM_GRID; i++) {
    const lambda = lo + (hi - lo) * i / (SPECTRUM_GRID - 1);
    const z = (NM_CM / lambda - center) / sd;
    w.push(Math.exp(-0.5 * z * z) / (lambda * lambda));
  }
  const peak = Math.max(...w);
  return { kind: 'sampled', lo, hi, w: w.map(v => v / peak) };
}

// One output wave: wavelength, FWHM in nm, spectrum, and width in cm⁻¹.
// A zero width is an exact line.
export function waveSpectrum(wl, widthCm) {
  if (!(widthCm > 0)) return { wl, bw: 0, spec: null, widthCm: 0 };
  if (widthCm * wl / NM_CM <= NARROW) {
    const bw = wavenumberToNmWidth(wl, widthCm);
    return { wl, bw, spec: gaussianSpectrum(wl, bw), widthCm };
  }
  const spec = sampledWavenumberGaussian(wl, widthCm);
  return { wl, bw: spectrumStats(spec)?.fwhm || wavenumberToNmWidth(wl, widthCm), spec, widthCm };
}

// Signal and idler of one pump ray, or null when the settings leave no
// physical idler.
//   linewidthMode 'pump'   – signal as wide as the pump (a heuristic for
//                            synchronous pumping); idler in quadrature
//                 'signal' – authored signal width; idler in quadrature
//                 'both'   – authored signal and idler widths
// `merged` is set only at degeneracy with equal widths, where signal and
// idler are one beam; with different widths they stay two coincident waves.
export function opoWaves({
  pumpWl, pumpFwhmNm = 0, signalWl, linewidthMode = 'pump', signalLinewidthCm = 0, idlerLinewidthCm = 0,
}) {
  const pair = parametricPair(pumpWl, signalWl);
  if (!pair) return null;
  const idler = pair.idlerWl;
  const pumpCm = nmToWavenumberWidth(pumpWl, pumpFwhmNm);
  const authored = v => Math.max(0, Number(v) || 0);
  const signalCm = linewidthMode === 'signal' || linewidthMode === 'both' ? authored(signalLinewidthCm) : pumpCm;
  const idlerCm = linewidthMode === 'both' ? authored(idlerLinewidthCm) : Math.hypot(pumpCm, signalCm);
  const degenerate = pair.degenerate;
  const signal = waveSpectrum(signalWl, signalCm);
  return {
    pumpCm,
    degenerate,
    signalShare: pair.signalShare,
    signal,
    idler: waveSpectrum(degenerate ? signalWl : idler, idlerCm),
    merged: degenerate && Math.abs(signalCm - idlerCm) <= 1e-12 * Math.max(1, signalCm) ? signal : null,
  };
}

// Pulse metadata for a generated wave. It keeps the pump train's timing and
// gates but is a train of its own, so detectors can tell pump, signal and
// idler apart while still knowing they are synchronised. Only fields that
// describe the train are carried over; anything describing the pump's own
// spectrum or phase is recomputed for the new light.
// Of a pump whose record has no duration, only an output at its own transform
// limit has one.
export function opoPulse(pumpPulse, wave, { crystalId, role, outputPhase = 'unknown', durationFactor = 1 }) {
  if (!pumpPulse) return null;
  const limit = transformLimitFs(wave.widthCm);
  const factor = Number(durationFactor) > 0 ? Number(durationFactor) : 1;
  const requested = pumpPulse.pulseWidthFs * factor;
  // A zero-width output is an idealised monochromatic pulse train, as a
  // pulsed source with 0 nm bandwidth is: it has a duration but no limit,
  // so it cannot be declared transform-limited.
  const wantsLimit = outputPhase === 'transformLimited';
  const transformLimited = wantsLimit && Number.isFinite(limit);
  // Rounding alone must not count as asking for less than the limit.
  const belowLimit = Number.isFinite(limit) && requested < limit * (1 - 1e-9);
  // Three authored choices. 'transformLimited' sets the duration from the
  // bandwidth. 'unknown' sets it and claims nothing about the phase, so no
  // compressor can shorten it. 'positiveChirp' is an explicit assumption: a
  // coherent Gaussian whose only spectral phase is a positive quadratic one,
  // so the transform-limited pulse carries the GDD that stretches it to the
  // set duration, and a compressor downstream can take it back out. Duration
  // and bandwidth alone could not establish that, which is why it is opt-in.
  const wantsChirp = outputPhase === 'positiveChirp';
  const chirped = wantsChirp && Number.isFinite(limit) && requested > limit * (1 + 1e-9);
  const chirpGddFs2 = chirped
    ? limit * limit / (4 * Math.LN2) * Math.sqrt((requested / limit) ** 2 - 1)
    : 0;
  const trainId = pumpPulse.sourceId || '';
  const train = {
    sourceId: `${trainId}›${crystalId || 'opo'}:${role}`,
    syncSourceId: pumpPulse.syncSourceId || trainId,
    repRateMHz: pumpPulse.repRateMHz,
    phaseNs: pumpPulse.phaseNs,
    gates: Array.isArray(pumpPulse.gates) ? pumpPulse.gates.map(g => ({ ...g })) : undefined,
    centerWavelengthNm: wave.wl,
    bandwidthNm: wave.bw,
    pulseShape: 'gauss',
  };
  if (pumpPulse.durationUnknown && !transformLimited) return {
    ...train, pulseWidthFs: requested, transformLimited: false, spectralPhase: 'unknown', chirpGddFs2: 0,
    outputDurationFs: null, durationRaisedToLimit: false, transformLimitUnavailable: wantsLimit, durationUnknown: pumpPulse.durationUnknown,
  };
  return {
    ...train,
    // A chirped pulse is described as its transform limit plus the GDD it
    // carries, which is how every dispersed pulse in the tracer is held.
    pulseWidthFs: transformLimited || belowLimit || (wantsChirp && Number.isFinite(limit)) ? limit : requested,
    // Under the chirp assumption a duration at or below the limit is simply
    // the transform-limited pulse: no chirp is left to add.
    transformLimited: transformLimited || chirped || (wantsChirp && Number.isFinite(limit)),
    spectralPhase: transformLimited || (wantsChirp && Number.isFinite(limit) && !chirped) ? 'transformLimited'
      : chirped ? 'positiveChirp' : 'unknown',
    chirpGddFs2,
    outputDurationFs: transformLimited || belowLimit ? limit : requested,
    durationRaisedToLimit: !wantsLimit && belowLimit,
    transformLimitUnavailable: wantsLimit && !transformLimited,
  };
}

// Sum- and difference-frequency generation for the crystal's `convert: 'sfg'`
// and `convert: 'dfg'` modes: a second-order process that needs two beams at
// the crystal at the same time.
//
// Energy. SFG adds the photon energies, 1/λ3 = 1/λ1 + 1/λ2, so the output is
// shorter than either input. DFG subtracts them, 1/λ3 = 1/λ1 − 1/λ2 with λ1
// the shorter input, so the output is longer than that input — though not
// necessarily longer than the other one: 400 nm with 1000 nm gives 667 nm. Both are written
// from the pair, never from one beam alone: single-beam illumination produces
// nothing, which is what makes these modes two-colour experiments.
//
// Time. Mixing is instantaneous: the two pulses have to be at the crystal
// together. `mixOverlap` reports how much of the pair survives their arrival
// mismatch, and the tracer drops the output entirely below a floor — the
// signal appears only around time zero, which is how a real cross-correlation
// finds it. Nothing here models phase matching, depletion or spatial overlap.
export function mixWavelength(kind, aWl, bWl) {
  const a = Number(aWl), b = Number(bWl);
  if (!(a > 0 && b > 0)) return null;
  const shorter = Math.min(a, b), longer = Math.max(a, b);
  if (kind === 'sfg') return 1 / (1 / shorter + 1 / longer);
  if (kind !== 'dfg') return null;
  // 1/λ3 = 1/λ1 − 1/λ2 has no positive solution for two equal inputs.
  const inverse = 1 / shorter - 1 / longer;
  return inverse > 0 ? 1 / inverse : null;
}

// The product of two Gaussians in time: the mixed pulse is shorter than
// either input, and a long pulse mixed with a short one takes the short
// one's duration. This is the undepleted, transform-limited-Gaussian
// statement, not a propagation calculation. A process taking several photons
// from a beam goes as that power of its envelope (orderA, orderB, as in
// mixOverlap): CARS, I_p^2 I_S, is (2/τ_p² + 1/τ_S²)^(-1/2).
export function mixDurationFs(aFs, bFs, orderA = 1, orderB = 1) {
  const a = Number(aFs), b = Number(bFs);
  const photons = order => (Number.isFinite(order) && order >= 1 ? order : 1);
  if (!(a > 0)) return b > 0 ? b / Math.sqrt(photons(orderB)) : null;
  if (!(b > 0)) return a / Math.sqrt(photons(orderA));
  return 1 / Math.sqrt(photons(orderA) / (a * a) + photons(orderB) / (b * b));
}

// How wide the mixed line is. Frequencies add, so for two uncorrelated
// Gaussian inputs the sum-frequency width is their widths added in quadrature
// — in wavenumber, where that addition is linear. A line drawn with no width
// at all would read as an enormous spectral density beside the harmonics it is
// meant to be compared with.
export function mixWidthNm(outWl, aWl, aFwhmNm, bWl, bFwhmNm) {
  if (!(outWl > 0)) return 0;
  const a = nmToWavenumberWidth(aWl, aFwhmNm), b = nmToWavenumberWidth(bWl, bFwhmNm);
  const widthCm = Math.hypot(a, b);
  return widthCm > 0 ? wavenumberToNmWidth(outWl, widthCm) : 0;
}

// The n-th harmonic of a pulse, in a thin crystal that phase-matches its whole
// spectrum, at low conversion: the harmonic field is the n-th power of the
// fundamental's (docs/physics/harmonic-pulses.md). What that does to the
// intensity FWHM and to the frequency FWHM of a transform-limited pulse:
//
//   Gaussian  E^n is a Gaussian √n shorter and √n broader. A quadratic
//             spectral phase φ₂ becomes φ₂/n, exactly, so a chirped pulse
//             stays √n shorter whatever its chirp.
//   sech²     E^n ∝ sechⁿ(t/T), not a sech² pulse: the ratios follow from
//             sech²ⁿ = ½ in time and from the transforms of sech² and sech³.
//             No closed form with a chirp.
const bisect = (f, lo, hi) => {
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
};
const HALF_AMPLITUDE = Math.SQRT1_2;
// sech^N in frequency: the transform of sech is a sech, that of sech² is
// x / sinh x, and each two more powers multiply it by (k² + w²).
const sechSpectrum = (N, w) => {
  const x = Math.PI * w / 2;
  let value = N % 2 ? 1 / Math.cosh(x) : (x > 1e-9 ? x / Math.sinh(x) : 1);
  for (let k = N - 2; k > 0; k -= 2) value *= 1 + (w / k) ** 2;
  return value;
};
const sechHalfWidth = N => bisect(w => sechSpectrum(N, w) - HALF_AMPLITUDE, 0, 20);
const sechRatios = new Map();
// The ratios of the N-th harmonic of a pulse to the pulse. N is the whole
// order where harmonics are cascaded: doubling twice is N = 4.
export function harmonicRatios(shape, order) {
  if (!(order >= 1)) return null;
  if (shape !== 'sech2') return { duration: Math.sqrt(1 / order), width: Math.sqrt(order) };
  if (!sechRatios.has(order)) {
    sechRatios.set(order, {
      duration: Math.acosh(2 ** (1 / (2 * order))) / Math.acosh(Math.SQRT2),
      width: sechHalfWidth(order) / sechHalfWidth(1),
    });
  }
  return sechRatios.get(order);
}

// A wavelength of the fundamental's band mapped onto the harmonic's: n times
// the centre frequency, and the offset from it scaled as the width is, so a
// band carried as wavelength samples keeps its shape and its power.
export function harmonicWavelength(wl, centerNm, order, widthRatio) {
  const nu = order / centerNm + widthRatio * (1 / wl - 1 / centerNm);
  return nu > 0 ? 1 / nu : null;
}

export const HARMONIC_UNKNOWN = 'Harmonic of a pulse whose shape in time is not modelled (part of a filtered spectrum, a continuum, a sampled envelope, or colours spread apart at the crystal) — its duration is unavailable';
export const HARMONIC_SECH_CHIRPED = 'Harmonic of a dispersed sech² pulse — it has no closed form; its duration is unavailable';
const HARMONIC_SECH_DISPERSED = 'The harmonic of a sech² pulse is not a sech² pulse — its duration after dispersion is unavailable';
const HARMONIC_FILTERED_DISPERSED = 'The spectral phase of a filtered pulse\'s harmonic is not modelled — its duration after dispersion or another filter is unavailable';

// The pulse record of a harmonic. Its GDD is the pump's over n: the part
// already on the ray stays with the ray (the tracer divides it), the part the
// source was authored with is divided here. `modelled` is false where the
// record does not describe the light that converts, or its colours are apart.
// Of a pulse a filter cut, `pieces` is the spectrum arriving (null when the
// ray is not all of it): the duration is then the transform of that spectrum,
// raised to the n-th power, and nothing is claimed of the harmonic's phase.
// A harmonic whose spectral phase is not known here, shaped by phase matching.
export const HARMONIC_MATCHED_UNKNOWN = 'Phase matching cuts the spectrum of this harmonic, whose spectral phase is not modelled (a sech² or filtered pulse) — its duration is unavailable';
export const harmonicPulseDeclined = (pulse, why) => ({ ...pulse, bandwidthNm: 0, spectrumKind: null, spectrumLoNm: null, spectrumHiNm: null,
  transformLimited: false, transformLimitFs: null, inputGddFs2: undefined, inputChirp: undefined, spectralPhase: 'unknown', durationUnknown: why });
export function harmonicPulse(pump, order, options) {
  const harmonic = pump && harmonicRecord(pump, order, options);
  if (!harmonic) return null;
  // Gates acted on longer pulses than this pump is by now (see mixPulse).
  return pump.gates?.length && pump.gateWidthFs > pump.pulseWidthFs ? { ...harmonic, gateWidthFs: pump.gateWidthFs } : gatedWithin(harmonic, gatedWidthFs(pump));
}
function harmonicRecord(pump, order, { crystalId, kind, wl, bw = 0, pathGddFs2 = 0, modelled = true, pieces = null } = {}) {
  const trainId = pump.sourceId || '';
  // The harmonic of a sech² pulse's harmonic is a higher harmonic of the pulse.
  const base = pump.sechHarmonic || null;
  const shape = base || pump.pulseShape === 'sech2' ? 'sech2' : 'gauss';
  const total = order * (base?.order || 1);
  const { field, fieldIssue, filteredPieces, fieldSignChanges, matchedAt, etalonComb, sechHarmonic, shapeUnknown, dispersionNote, ...rest } = pump;
  const record = {
    ...rest,
    sourceId: `${trainId}›${crystalId || 'crystal'}:${kind}`,
    syncSourceId: pump.syncSourceId || trainId,
    centerWavelengthNm: wl, spectrumReshaped: false,
  };
  const declined = why => harmonicPulseDeclined(record, why);
  if (!modelled || shapeUnknown || field || fieldIssue || etalonComb || pump.durationUnknown
    || pump.interferenceUnknown || pump.pulseShape === 'sampled' || ['flat', 'sampled', 'lines'].includes(pump.spectrumKind)) return declined(HARMONIC_UNKNOWN);
  if (pump.spectrumReshaped) {
    const made = pieces?.length ? filteredPulseDuration(pump, pieces, pathGddFs2, order) : null;
    if (!(made?.durationFs > 0)) return declined(HARMONIC_UNKNOWN);
    return { ...declined(false), bandwidthNm: bw, pulseShape: 'gauss', pulseWidthFs: made.durationFs, shapeUnknown: true, dispersionNote: HARMONIC_FILTERED_DISPERSED };
  }
  const centerNm = Number(pump.centerWavelengthNm) / order;
  // Of a cascade, what this step adds to the harmonic it starts from.
  const step = harmonicRatios(shape, total), from = harmonicRatios(shape, total / order);
  const ratios = { duration: step.duration / from.duration, width: step.width / from.width };
  // Δλ = λ² Δν / c, at the harmonic's wavelength.
  const bandwidthNm = Math.max(0, Number(pump.bandwidthNm) || 0) * ratios.width / (order * order);
  const band = spectrumSupport(gaussianSpectrum(centerNm, bandwidthNm));
  const scaled = {
    ...record, centerWavelengthNm: centerNm, bandwidthNm, spectrumLoNm: band?.[0] ?? null, spectrumHiNm: band?.[1] ?? null,
    pulseWidthFs: pump.pulseWidthFs * ratios.duration,
    transformLimitFs: Number.isFinite(pump.transformLimitFs) ? pump.transformLimitFs * ratios.duration : null,
    ...(Number.isFinite(pump.inputGddFs2) ? { inputGddFs2: pump.inputGddFs2 / order } : {}),
  };
  if (shape === 'gauss') return scaled;
  // A sech² pulse only at its transform limit: its whole phase, the source's
  // and the path's together, has to vanish (up to what changes its duration by
  // a millionth). A phase the source does not state counts as none, for a
  // pulse no dispersion has met.
  const source = base ? { gddFs2: 0 } : sourceSpectralPhase(pump);
  const limitFs = pump.transformLimited === true || base || source.declined ? pump.pulseWidthFs : pump.transformLimitFs || pump.pulseWidthFs;
  const netGddFs2 = (source.gddFs2 || 0) + pathGddFs2;
  if (source.declined ? Math.abs(pathGddFs2) > 1e-9 : Math.abs(netGddFs2) > 1e-3 * limitFs * limitFs) return declined(HARMONIC_SECH_CHIRPED);
  // Known in duration, but neither a Gaussian nor a sech² pulse: only the
  // duration is claimed, and no dispersion is applied to it.
  return { ...scaled, pulseWidthFs: limitFs * ratios.duration, pulseShape: 'gauss', transformLimited: false, transformLimitFs: null, inputGddFs2: undefined, inputChirp: undefined,
    spectralPhase: 'unknown', sechHarmonic: { order: total }, dispersionNote: HARMONIC_SECH_DISPERSED };
}

// The mixed output's pulse train. It exists only while both inputs are at the
// crystal, so its timing comes from the pair rather than from whichever beam
// drives it: the centre is the Gaussian product's centre, and a gate on
// either input gates the signal, because both have to be there.
//
// Gates are defined against their own train's emission time, so a gate taken
// from one input has to be rebased when it is carried onto a train with a
// different epoch: shifting its phase by the difference between the two
// emission times leaves it switching at the same absolute instants it did on
// the beam it was imposed on. Without that, moving a source would move when
// its own modulator appears to act.
//
// `centerNs` is when the signal peaks at the crystal, absolute on the same
// scale as the inputs' arrivals; `oplMm` is the path the generated ray
// carries onward, so the stored phase reproduces that arrival.
//
// `arrivingFs` are the durations the two inputs have where they meet, by which the light
// made is as long as it is. Gates that stand on the way of either acted on the pulses as
// they came to them: over the product of the durations in their records, which `gateWidthFs`
// then holds, shorter or longer. So the light passes them as its beams did, however it is used.
export function mixPulse(rayPulse, partnerPulse, {
  crystalId, kind, wl, bandwidthNm = 0, centerNs, oplMm = 0, repRateMHz, partnerPulseOffset = 0, periodNs = 0,
  selfPulseOffset = 0, periodNsA = periodNs, periodNsB = periodNs, orderA = 1, orderB = 1, arrivingFs = [],
} = {}) {
  const trains = [rayPulse, partnerPulse].filter(Boolean);
  if (!trains.length) return null;
  const timed = trains.find(t => t.repRateMHz > 0) || trains[0];
  const trainId = timed.sourceId || '';
  const [ownFs, otherFs] = [rayPulse, partnerPulse].map((pulse, i) => (pulse && arrivingFs[i]) || pulse?.pulseWidthFs);
  const duration = mixDurationFs(ownFs, otherFs, orderA, orderB);
  const rate = repRateMHz ?? timed.repRateMHz;
  const phaseNs = Number.isFinite(centerNs) ? centerNs - oplMm / C_MM_PER_NS : timed.phaseNs;
  // Both inputs' gates apply: each keeps the path it was imposed at, and is
  // rebased onto this train's epoch so it still switches at the same times.
  // The partner's gates are rebased against the pulse of ITS train that takes
  // part, which can be whole periods from its own pulse zero: a gate passing
  // every second pulse has to be asked about the pulse that actually arrives.
  // Between trains at different rates the driving beam's pulse that takes part
  // can be whole periods from its pulse zero too, each counted in its own
  // train's period (see mixOverlap).
  const rebase = (train, pulseOffset, trainPeriodNs) => {
    if (!Array.isArray(train?.gates) || !train.gates.length) return [];
    const shift = phaseNs - (Number.isFinite(train.phaseNs) ? train.phaseNs : 0) - pulseOffset * trainPeriodNs;
    return train.gates.map(g => ({ ...g, phaseNs: (Number.isFinite(g.phaseNs) ? g.phaseNs : 0) + shift }));
  };
  const gates = [...rebase(rayPulse, selfPulseOffset, periodNsA), ...rebase(partnerPulse, partnerPulseOffset, periodNsB)];
  const made = {
    sourceId: `${trainId}›${crystalId || 'crystal'}:${kind || 'mix'}`,
    syncSourceId: timed.syncSourceId || trainId,
    repRateMHz: rate,
    phaseNs,
    gates: gates.length ? gates : undefined,
    centerWavelengthNm: wl,
    // The same width the drawn spectrum carries, so the pulse metadata and the
    // spectrum describe one output.
    bandwidthNm,
    pulseShape: 'gauss',
    pulseWidthFs: duration ?? timed.pulseWidthFs,
    transformLimited: false,
    spectralPhase: 'unknown',
  };
  const gated = mixDurationFs(rayPulse && gatedWidthFs(rayPulse), partnerPulse && gatedWidthFs(partnerPulse), orderA, orderB);
  if (gates.length) return gated === made.pulseWidthFs ? made : { ...made, gateWidthFs: gated };
  return gatedWithin(made, mixDurationFs(rayPulse?.gateWidthFs || ownFs, partnerPulse?.gateWidthFs || otherFs, orderA, orderB));
}

// How much of a mixed pair survives the mismatch in when the two pulses reach
// the crystal, and when the signal peaks.
//
// For two Gaussian intensity envelopes of FWHM τ₁ and τ₂ arriving Δt apart,
// the normalised overlap integral is exp[−4 ln2 Δt²/(τ₁² + τ₂²)] and the
// product peaks at the weighted mean of the two arrivals.
//
// A process that takes more than one photon from a beam weighs that beam's
// envelope more than once: CARS goes as I_p² I_s, pump and probe being one
// beam. A Gaussian raised to the n-th power is a Gaussian of FWHM τ/√n, so
// `orderA`/`orderB` divide each width² by the number of photons that beam
// gives. Both default to one, the sum and difference frequency of two beams.
//
// Only trains at the same nominal repetition rate are modelled. Different
// rates are not a physical "never": 80 and 60 MHz coincide at 20 MHz, and
// slightly detuned trains sweep through the delay, which is what asynchronous
// optical sampling uses. This model has no epoch bookkeeping for those, so it
// reports them as unsupported rather than pretending to a result.
export function mixOverlap(a, b, { orderA = 1, orderB = 1 } = {}) {
  const repA = a?.pulse?.repRateMHz, repB = b?.pulse?.repRateMHz;
  const arrivalOf = beam => (beam.opl || 0) / C_MM_PER_NS + (beam.pulse?.phaseNs || 0);
  const pulsedA = repA > 0, pulsedB = repB > 0;
  // A steady beam is always there. Timing then comes from the pulsed one, if
  // there is one: an always-present beam cannot set when the signal arrives.
  if (!pulsedA || !pulsedB) {
    const timed = pulsedA ? a : pulsedB ? b : null;
    return {
      factor: 1, skewNs: null, comparable: false, unsupported: false,
      centerNs: timed ? arrivalOf(timed) : null,
      repRateMHz: timed?.pulse?.repRateMHz ?? null,
      partnerPulseOffset: 0, periodNs: timed ? 1000 / timed.pulse.repRateMHz : 0,
    };
  }
  if (Math.abs(repA - repB) > 1e-9 * Math.max(repA, repB)) {
    return trainRatioOverlap(a, b, { orderA, orderB }, arrivalOf);
  }
  const periodNs = 1000 / repA;
  const tA = arrivalOf(a), tB = arrivalOf(b);
  // The nearest coincidence, not the raw difference: pulse n of one train
  // meets whichever pulse of the other is closest. That pulse can be whole
  // periods away, and which one it is matters to anything slower than the
  // train — a chopper passing every second pulse, for instance — so the
  // offset is reported alongside the remainder.
  const wrapped = ((tA - tB) % periodNs + periodNs + periodNs / 2) % periodNs - periodNs / 2;
  const partnerPulseOffset = Math.round((tA - tB) / periodNs);
  const photons = order => (Number.isFinite(order) && order >= 1 ? order : 1);
  const widthA = Math.max(1, a.pulse.pulseWidthFs || 100) * 1e-6 / Math.sqrt(photons(orderA));
  const widthB = Math.max(1, b.pulse.pulseWidthFs || 100) * 1e-6 / Math.sqrt(photons(orderB));
  const factor = Math.exp(-4 * Math.LN2 * wrapped * wrapped / (widthA * widthA + widthB * widthB));
  // The product of the two envelopes peaks between them, nearer the shorter
  // pulse, which is what pins the signal down in time.
  const weightA = 1 / (widthA * widthA), weightB = 1 / (widthB * widthB);
  // Told from a's arrival, which it is exactly where the two come together.
  const centerNs = tA - wrapped * weightB / (weightA + weightB);
  // offsetNs keeps the sign skewNs drops: how far a's nearest coincidence
  // arrives after b's (negative when a is early).
  return {
    factor, skewNs: Math.abs(wrapped), offsetNs: wrapped, comparable: true, unsupported: false,
    centerNs, repRateMHz: repA, partnerPulseOffset, periodNs,
  };
}

// Trains at different repetition rates, one a whole multiple of the other --
// an 80 MHz oscillator beside its 40 MHz pulse-picked copy, or beside an
// amplifier at 1 kHz. Both are taken as locked to one clock, as equal rates
// are: each pulse of the slower train meets the nearest pulse of the faster
// one, and the same pulse of the faster train every time, so only one fast
// pulse in n takes part. Any other ratio, or one above a million, has no
// such pattern here and is reported as not modelled.
//
// The result has the equal-rate fields, timed at the coincidence of the slow
// train's pulse zero, plus what the slower train implies:
//   ratio, slower ('a' or 'b')    -- n, and which beam is the slower train;
//   repRateMHz, periodNs          -- the coincidences': the slower train's;
//   fastRepRateMHz, fastPeriodNs, fastCoincidenceNs -- the faster train and
//       the arrival of its pulse that takes part (pulse-picking gates);
//   selfPulseOffset, periodNsA, periodNsB -- which pulse of each train takes
//       part, in that train's own periods, as partnerPulseOffset does.
// Up to 80 MHz beside 80 Hz: a detector averages a picked train exactly over
// one whole pattern (pulseGateTransmission).
const MAX_TRAIN_RATIO = 1e6;
function trainRatioOverlap(a, b, { orderA = 1, orderB = 1 }, arrivalOf) {
  const repA = a.pulse.repRateMHz, repB = b.pulse.repRateMHz;
  const fastIsA = repA > repB;
  const fastRate = Math.max(repA, repB), slowRate = Math.min(repA, repB);
  const ratio = Math.round(fastRate / slowRate);
  if (!(ratio >= 2) || ratio > MAX_TRAIN_RATIO || Math.abs(fastRate / slowRate - ratio) > 1e-6 * ratio) {
    return { factor: 0, skewNs: null, comparable: false, unsupported: true, centerNs: null, repRateMHz: null };
  }
  const fastPeriodNs = 1000 / fastRate, periodNs = ratio * fastPeriodNs;
  const tA = arrivalOf(a), tB = arrivalOf(b);
  const tSlow = fastIsA ? tB : tA, tFast = fastIsA ? tA : tB;
  // How far the slow train's pulse zero arrives after the fast pulse it meets.
  const wrapped = ((tSlow - tFast) % fastPeriodNs + fastPeriodNs + fastPeriodNs / 2) % fastPeriodNs - fastPeriodNs / 2;
  const fastCoincidenceNs = tSlow - wrapped;
  const fastPulseOffset = Math.round((fastCoincidenceNs - tFast) / fastPeriodNs);
  const photons = order => (Number.isFinite(order) && order >= 1 ? order : 1);
  const widthA = Math.max(1, a.pulse.pulseWidthFs || 100) * 1e-6 / Math.sqrt(photons(orderA));
  const widthB = Math.max(1, b.pulse.pulseWidthFs || 100) * 1e-6 / Math.sqrt(photons(orderB));
  const factor = Math.exp(-4 * Math.LN2 * wrapped * wrapped / (widthA * widthA + widthB * widthB));
  const weightA = 1 / (widthA * widthA), weightB = 1 / (widthB * widthB);
  const arrivalA = fastIsA ? fastCoincidenceNs : tSlow, arrivalB = fastIsA ? tSlow : fastCoincidenceNs;
  const centerNs = arrivalA - (arrivalA - arrivalB) * weightB / (weightA + weightB);
  // offsetNs, as for equal rates: how far a's pulse arrives after b's.
  const offsetNs = arrivalA - arrivalB;
  return {
    factor, skewNs: Math.abs(offsetNs), offsetNs, comparable: true, unsupported: false,
    centerNs, repRateMHz: slowRate, periodNs,
    ratio, slower: fastIsA ? 'b' : 'a',
    fastRepRateMHz: fastRate, fastPeriodNs, fastCoincidenceNs,
    selfPulseOffset: fastIsA ? fastPulseOffset : 0,
    partnerPulseOffset: fastIsA ? 0 : fastPulseOffset,
    periodNsA: 1000 / repA, periodNsB: 1000 / repB,
  };
}

// The gate that picks, out of the faster train, the pulses a slower train
// meets: high for one fast period around each coincidence, `low` between. It
// is timed at the specimen or crystal, at path length `oplMm` of the beam it
// goes on (see gateTransmissionAt). Two levels other than 1 and 0 make it a
// transfer of the slower train's presence, as stimulated Raman needs.
export function coincidenceGate(overlap, oplMm, { high = 1, low = 0 } = {}) {
  if (!(overlap?.ratio >= 2) || !Number.isFinite(oplMm)) return null;
  return {
    opl: oplMm, frequencyMHz: overlap.repRateMHz, duty: 1 / overlap.ratio, shape: 'square',
    phaseNs: overlap.fastCoincidenceNs - overlap.fastPeriodNs / 2, high, low, depth: 1, invert: false,
    // Averaged over every pulse of its pattern (pulseGateTransmission).
    pulsePicking: true,
  };
}

// Signal tuning for the integrated OPO element: what signal wavelength the
// oscillator is set to at a moment of animation time. A pure function of the
// time, so a paused frame, an export and a live trace at the same time agree,
// and the saved fixed wavelength is never rewritten.
//   'fixed' -- the authored signalWl.
//   'sweep' -- a triangle between sweepMinNm (t = 0) and sweepMaxNm (t = T/2),
//              back at the minimum at t = T; a collapsed range is fixed.
//   'steps' -- the listed wavelengths in authored order, duplicates kept (a
//              repeat lengthens that dwell), index floor(t / dwell) mod N.
// Time is clamped to t >= 0. Returns { signalWl, index?, count?, ignored? }, or
// { signalWl: null, reason } when there is no valid program.
export function parseWavelengthList(text) {
  const entries = String(text ?? '').split(/[,;\s]+/).filter(Boolean);
  const values = [];
  let ignored = 0;
  for (const entry of entries) {
    const value = Number(entry);
    // The same bounds as the fixed and sweep wavelength controls.
    if (Number.isFinite(value) && value >= 100 && value <= 11000) values.push(value);
    else ignored++;
  }
  return { values, ignored };
}

export function opoSignalAt(params = {}, seconds = 0) {
  const t = Math.max(0, Number(seconds) || 0);
  const mode = params.tuneMode || 'fixed';
  if (mode === 'sweep') {
    const lo = Number(params.sweepMinNm), hi = Number(params.sweepMaxNm);
    if (!(Number.isFinite(lo) && lo > 0 && Number.isFinite(hi) && hi > 0)) return { signalWl: null, reason: 'range' };
    const period = Number(params.sweepPeriodS);
    if (lo === hi || !(period > 0)) return { signalWl: lo };
    const phase = (t % period) / period;
    const fraction = phase <= 0.5 ? phase * 2 : 2 - phase * 2;
    return { signalWl: lo + (hi - lo) * fraction };
  }
  if (mode === 'steps') {
    const { values, ignored } = parseWavelengthList(params.stepList);
    if (!values.length) return { signalWl: null, reason: 'list', ignored };
    const dwell = Number(params.stepDwellS);
    const index = dwell > 0 ? Math.floor(t / dwell) % values.length : 0;
    return { signalWl: values[index], index, count: values.length, ignored };
  }
  const fixed = Number(params.signalWl);
  return Number.isFinite(fixed) && fixed > 0 ? { signalWl: fixed } : { signalWl: null, reason: 'fixed' };
}
