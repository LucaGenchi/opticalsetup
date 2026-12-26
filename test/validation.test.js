// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { overlapInSpace } from '../sketch/js/beam-overlap.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { glassAbbe, glassGVD, glassGroupDelayDifferenceFs, glassGroupIndex, glassIndex, glassIndexUnbucketed, gaussianPulseDurationAfterGDD, pulseDurationAfterDispersion, sech2PulseDurationAfterGDD, AUTOCORRELATION_FACTORS } from '../sketch/js/glass.js';
import { gaussianSpectrum, transformLimitedBandwidthNm } from '../sketch/js/spectrum.js';
import { hollowCoreCoefficients, marcatiliLossDbPerM } from '../sketch/js/fiber.js';
import { propagateEnvelope, fieldMetrics } from '../sketch/js/pulse-field.js';
import { createElement, estimatedThinLensThicknessMm, thickLensCardinals } from '../sketch/js/elements.js';
import { traceScene, detectorReading, beamAtPoint, beamTracksFromLastTrace, probeAt } from '../sketch/js/raytrace.js';
import { probePathDifference } from '../sketch/js/probe.js';
import { add, mul, norm, sub } from '../sketch/js/util.js';
import { beamFromQ, qFromWaist, transformQ } from '../sketch/js/gaussian-beam.js';
import { analyzerTransmission, linearStokes, retarder } from '../sketch/js/polarization.js';
import { finesseForReflectivity, reflectivityForFinesse } from '../sketch/js/etalon.js';
import { harmonicPulse, parametricGainCoefficient, parametricPair, parametricSmallSignalGain } from '../sketch/js/parametric.js';
import { allocateParametricAmplifier } from '../sketch/js/parametric-amplifier.js';
import { spectralFieldResult } from '../sketch/js/spectral-coherence.js';
import { coupledWaveConversion } from '../calculators/opa/coupled-wave.js';
import { fresnelTransmittances, throughFace } from '../sketch/js/fresnel.js';
import {
  rotatorMueller, linearRetarderMueller, linearDiattenuatorMueller, idealPolarizerMueller,
  idealMirrorMueller, jonesToMueller, fresnelCoefficients, fresnelReflectionMueller,
  fresnelTransmissionMueller, composeMueller, applyMueller, complex, reciprocalMueller,
} from '../sketch/js/mueller.js';
import { MATERIAL_RECORDS, MODEL_GLASS, fitIndex, modelGlass, verdetConstant } from '../sketch/js/materials/catalogue.js';
import { isolatorFigures, rotationForCrossingDeg } from '../sketch/js/faraday.js';
import { phaseMatchingAcceptance, phaseMatchingAngle, plateMismatch, sincSquared } from '../sketch/js/phase-matching.js';
import { crystalStretchDispersion, enterCrystal, faceFrame, principalIndices, walkoffAngle } from '../sketch/js/uniaxial.js';
import { computeCompressor } from '../calculators/dispersion-compensation/compressor-calculator.js';
import { materialDispersion, materialAbbe } from '../calculators/dispersion/materials.js';
import { DISPERSION_DEFAULTS, computeDispersion } from '../calculators/dispersion/dispersion-calculator.js';
import { CONVERSION_DEFAULTS, computeConversion } from '../calculators/nonlinear-conversion/conversion-calculator.js';
import { CRS_DEFAULTS, computeCrs, RESOLUTION_DEFAULTS, computeResolution } from '../calculators/coherent-raman/crs-calculator.js';
import { RESOLUTION_DEFAULTS as SCANNING_RESOLUTION_DEFAULTS, computeResolution as computeScanningResolution, SCAN_DEFAULTS, computeScan } from '../calculators/point-scanning/scanning-calculator.js';
import { normalizeSystem } from '../calculators/lens-design/engine/system.js';
import { firstOrder, seidelSums } from '../calculators/lens-design/engine/paraxial.js';
import { traceModel, traceRay } from '../calculators/lens-design/engine/trace.js';
import { analyzeSystem } from '../calculators/lens-design/engine/analyze.js';
import { analyzeDiffraction } from '../calculators/lens-design/engine/diffraction.js';
import { traceBundle, referenceSphere, opdWaves } from '../calculators/lens-design/engine/wavefront.js';
import { analyzeImaging, prepareImaging, twoPointAt } from '../calculators/lens-design/engine/imaging.js';
import { analyzeCoupling } from '../calculators/lens-design/engine/coupling.js';
import { LENS_DEFAULTS, lensData, designLens, idealFocus, singletRays, focusFrom, PUPIL_SAMPLES } from '../calculators/thin-thick-lens/thick-lens.js';
import { FIBER_DEFAULTS, computeFiberCoupling, fiberMode, focusCollimated } from '../calculators/fiber-coupling/fiber-coupling.js';
import { lp01 } from '../calculators/fiber-coupling/lp01.js';
import { computeFiberSetup, exactCoupling } from '../calculators/fiber-coupling/lens-choice.js';
import { IMAGING_DEFAULTS, PAIR_DEFAULTS, computeImaging, computePair } from '../calculators/imaging/imaging.js';
import {
  absorptionCrossSectionCm2, focusPeakIntensityWcm2, widefieldIntensityWcm2, moleculeRates, collectionFraction,
  spectrumValue, detectionFractions, detectorQe, excitationSource, sourceAverage, sourceTransmission,
  pulsedMoleculeRates, twoPhotonPulsedRates, notchMinimumWidthNm, focusSpectralFactor,
} from '../sketch/js/fluorescence.js';

// The quantitative models listed in docs/validation.md are checked against
// separately written reference implementations (validation/reference/*.py,
// plain Python) and, where they exist, against published values. Coverage is
// partial: that report also lists the models shipped without a check. The
// references write validation/expected/*.json; this file calls the
// JavaScript with the same inputs and demands agreement inside the tolerance
// each case states.
//
// A failure here means the app and the reference disagree. Fix whichever is
// wrong; never loosen a tolerance to make the test pass without saying why
// in the reference file.

const root = fileURLToPath(new URL('..', import.meta.url));
const expected = name => JSON.parse(readFileSync(new URL(`../validation/expected/${name}.json`, import.meta.url), 'utf8'));

const C_NM_PER_FS = 299.792458;

// How each reference case is answered by the app. Returns an object with the
// same keys as the case's `expected`.
const egfp = JSON.parse(readFileSync(new URL('../sketch/data/fluorophores/egfp.json', import.meta.url), 'utf8'));

const APP = {
  // Step T2, end to end: a laser on the axis, a probe at x = 100, the air gap
  // (with a delay line in it), the rod at normal incidence, and the second
  // probe on the rod's far face.
  'optical-path': ({ material, ior, wavelengthNm, rodMm, airMm, delayMm }) => {
    const laser = createElement('cwlaser', 0, 0);
    Object.assign(laser.params, { wavelength: wavelengthNm, beamMode: 'line' });
    const rod = createElement('glassrod', 100 + airMm + rodMm / 2, 0);
    Object.assign(rod.params, { rodlen: rodMm, dia: 20, material, ...(ior ? { ior } : {}) });
    const elements = [laser, rod];
    if (delayMm) {
      const delay = createElement('delayline', 100 + airMm / 2, 0);
      delay.params.delayMm = delayMm;
      elements.push(delay);
    }
    traceScene(elements);
    const d = probePathDifference(probeAt(100 + airMm + rodMm, 0).path, probeAt(100, 0).path);
    return { opticalPathMm: d.phaseMm, groupDelayPs: d.groupDelayPs };
  },
  // The calculator's form values, as strings, as the page submits them.
  'dispersion-compensation': inputs => {
    const r = computeCompressor(Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, String(v)])));
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return { separationMm: r.solved?.value, gddFs2: r.comp.gddFs2, todFs3: r.comp.todFs3, fodFs4: r.comp.fodFs4,
      transmission: r.throughput.transmission };
  },
  'lens-coherent': ({ kind, system, field = 0, points, phaseDeg, at }) => {
    if (kind === 'two-point-midpoint') {
      const r = analyzeImaging(system);
      return { incoherent: r.readout.midpoint.incoherent, coherent: r.readout.midpoint.coherent };
    }
    if (kind === 'grating') return analyzeImaging(system).readout.modulation;
    if (kind === 'two-point') {
      const prep = prepareImaging(system, { field });
      const out = {};
      at.forEach(([x, y], i) => {
        const v = twoPointAt(prep, points, phaseDeg * Math.PI / 180, x, y);
        out[`incoherent${i}`] = v.incoherent; out[`coherent${i}`] = v.coherent;
      });
      return out;
    }
    const r = analyzeCoupling(system, { field, scans: false });
    return kind === 'coupling-best' ? { eta: r.best.eta } : { eta: r.eta };
  },
  // Resolution widths, or the scan geometry with the NA the scan panel
  // receives from the resolution panel.
  'point-scanning': ({ kind, na, ...inputs }) => {
    if (kind === 'scan') return computeScan({ ...SCAN_DEFAULTS, ...inputs }, { na, lateralUm: null });
    return computeScanningResolution({ ...SCANNING_RESOLUTION_DEFAULTS, na, ...inputs });
  },
  'lens-design': ({ kind, system: raw, field, px, py, nm, frequency }) => {
    const system = normalizeSystem(raw);
    const primaryNm = system.wavelengthsNm[system.primaryWavelength];
    const fo = firstOrder(system, primaryNm);
    if (kind === 'opd') {
      // To the fixed image plane, with no apertures (as the reference).
      const model = traceModel(system, nm, fo), primary = traceModel(system, primaryNm, fo);
      const z = model.zLast + system.surfaces.at(-1).thickness, zXp = model.zLast + fo.zXp;
      const sphere = referenceSphere(traceBundle(primary, field, [0], [0], { clip: false }), z, zXp);
      const own = traceBundle(model, field, [0], [0], { clip: false });
      return { opd: opdWaves(traceBundle(model, field, [px], [py], { clip: false }), own, z, sphere)[0] };
    }
    if (kind === 'defocus' || kind === 'mtf' || kind === 'gaussian') {
      const r = analyzeDiffraction(system, { throughFocus: false });
      const w = r.perWavelength[0];
      if (kind === 'defocus') return { strehl: w.strehlAtChief };
      if (kind === 'mtf') {
        const k = frequency / r.frequencies[1], i = Math.floor(k), t = k - i;
        return { tangential: w.mtf.tan[i] * (1 - t) + w.mtf.tan[i + 1] * t, sagittal: w.mtf.sag[i] * (1 - t) + w.mtf.sag[i + 1] * t };
      }
      // The 1/e² radius of a Gaussian spot is twice its standard deviation.
      const h = r.window, n = 2 * h + 1;
      let sum = 0, second = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { sum += w.psf[i * n + j]; second += w.psf[i * n + j] * ((j - h) * r.spacing) ** 2; }
      return { waist: 2 * Math.sqrt(second / sum) };
    }
    if (kind === 'first-order') return { efl: fo.efl, bfl: fo.bfl, zEp: fo.zEp, zXp: fo.zXp, xpd: 2 * fo.rXp, imageDistance: fo.imageDistance };
    if (kind === 'seidel') return { SI: seidelSums(system, fo).total.SI };
    if (kind === 'spot') return { rms: analyzeSystem(system).spots[0].poly.rms };
    // kind === 'ray': to the fixed image plane, every surface's thickness on.
    // Geometry only: the reference has no apertures, so neither does this
    // trace (a paraxially aimed rim ray may cross the stop just outside it).
    const model = traceModel(system, nm, fo);
    const r = traceRay(model, field, px, py, model.zLast + system.surfaces.at(-1).thickness, { clip: false });
    return { x: r.x, y: r.y };
  },
  fresnel: ({ kind, ...inputs }) => {
    if (kind === 'scene') {
      // A traced layout: power at the detector relative to the laser's own,
      // and the state it reads (step P1, glass set to bare glass).
      const make = (type, x, y, rot = 0, params = {}) => {
        const element = createElement(type, x, y);
        element.rot = rot;
        Object.assign(element.params, params);
        return element;
      };
      const laser = () => make('cwlaser', 0, 0, 0, { ...inputs.laser, pol: inputs.pol });
      const reference = make('detector', 300, 0);
      traceScene([laser(), reference]);
      const P0 = detectorReading(reference.id).signal;
      const detector = make('detector', inputs.detector.x, inputs.detector.y, inputs.detector.rot);
      traceScene([laser(), ...inputs.elements.map(e => make(e.type, e.x, e.y, e.rot, e.params)), detector]);
      const read = detectorReading(detector.id);
      return { power: (read?.signal ?? 0) / P0, ...(read?.normalizedStokes ?? {}) };
    }
    if (kind === 'transmittance') {
      return fresnelTransmittances(inputs.n1, inputs.n2, Math.cos(inputs.incidenceDeg * Math.PI / 180));
    }
    // kind === 'stokes': a pure state of azimuth a (from p) and ellipticity χ.
    const a = 2 * inputs.azimuthDeg * Math.PI / 180, chi = 2 * inputs.ellipticityDeg * Math.PI / 180;
    const stokes = { s1: Math.cos(chi) * Math.cos(a), s2: Math.cos(chi) * Math.sin(a), s3: Math.sin(chi) };
    const { T, stokes: out } = throughFace(stokes, { Ts: inputs.Ts, Tp: inputs.Tp });
    return { T, ...out };
  },
  // The kernel's matrices, flattened as m00 ... m33, and the scalar
  // consequences the model statement draws from them.
  mueller: ({ kind, ...inputs }) => {
    const flat = m => Object.fromEntries(m.flatMap((row, i) => row.map((value, j) => [`m${i}${j}`, value])));
    const cosI = Number.isFinite(inputs.incidenceDeg) ? Math.cos(inputs.incidenceDeg * Math.PI / 180) : null;
    const normalized = S => S.map(value => value / S[0]);
    switch (kind) {
      case 'rotator': return flat(rotatorMueller(inputs.angleDeg));
      case 'retarder': return flat(linearRetarderMueller(inputs.axisDeg, inputs.retardanceDeg));
      case 'diattenuator': return flat(linearDiattenuatorMueller(inputs.axisDeg, inputs.tMax, inputs.tMin));
      case 'polarizer': return flat(idealPolarizerMueller(inputs.axisDeg));
      case 'mirror': return flat(idealMirrorMueller());
      case 'jones': return flat(jonesToMueller(inputs.jones.map(row => row.map(([re, im]) => complex(re, im)))));
      case 'reflection': return flat(fresnelReflectionMueller(inputs.n1, inputs.n2, cosI));
      case 'transmission': return flat(fresnelTransmissionMueller(inputs.n1, inputs.n2, cosI));
      case 'brewster': {
        const m = fresnelReflectionMueller(inputs.n1, inputs.n2, cosI);
        return { Rp: m[0][0] + m[0][1] };
      }
      case 'handedness': {
        const c = fresnelCoefficients(inputs.n1, inputs.n2, cosI);
        const S = normalized(applyMueller(fresnelReflectionMueller(inputs.n1, inputs.n2, cosI), [1, 0, 0, 1]));
        return { rp: c.rp.re, rs: c.rs.re, s3: S[3] };
      }
      case 'tirRetardance': {
        const { rs, rp } = fresnelCoefficients(inputs.n1, inputs.n2, cosI);
        return { retardanceDeg: (Math.atan2(rs.im, rs.re) - Math.atan2(rp.im, rp.re)) * 180 / Math.PI };
      }
      case 'rhomb': {
        const one = fresnelReflectionMueller(inputs.n1, inputs.n2, cosI);
        const S = normalized(applyMueller(composeMueller(one, one), [1, 0, 1, 0]));
        return { s1: S[1], s2: S[2], s3: S[3] };
      }
      default: throw new Error(`unknown mueller case ${kind}`);
    }
  },
  // A catalogue record's principal index, or its Verdet constant.
  // A traced scene laid out by the reference, read at its detector, with
  // the power relative to the laser's own; or a reciprocal matrix.
  reflection: inputs => {
    if (inputs.kind === 'reciprocal') {
      const m = inputs.element === 'retarder' ? linearRetarderMueller(inputs.axisDeg, inputs.retardanceDeg)
        : inputs.element === 'polarizer' ? idealPolarizerMueller(inputs.axisDeg) : rotatorMueller(inputs.angleDeg);
      const back = reciprocalMueller(m);
      return Object.fromEntries(back.flatMap((row, i) => row.map((v, k) => [`m${i}${k}`, v])));
    }
    const make = (type, x, y, rot = 0, params = {}) => {
      const element = createElement(type, x, y);
      element.rot = rot;
      Object.assign(element.params, params);
      return element;
    };
    const laser = () => make('cwlaser', 0, 0, 0, { pol: inputs.pol });
    const reference = make('detector', 300, 0);
    traceScene([laser(), reference]);
    const P0 = detectorReading(reference.id).signal;
    const detector = make('detector', inputs.detector.x, inputs.detector.y, inputs.detector.rot);
    traceScene([laser(), ...inputs.elements.map(e => make(e.type, e.x, e.y, e.rot, e.params)), detector]);
    const read = detectorReading(detector.id);
    return { power: (read?.signal ?? 0) / P0, ...(read?.normalizedStokes ?? {}) };
  },
  // A scene traced on the canvas; the matrix the companions measured after
  // a stated interaction of one beam track (step G1), or a waist after a lens.
  'beam-propagation': ({ kind, elements, vertex, track, waistUm, m2, focalMm, lensX }) => {
    if (kind === 'waist') {
      // The lens's matrix as the companions measure it from a laser's
      // output 0.1 mm before it (52 mm past the laser), applied to the
      // issue's beam, whose waist lies on the lens: a laser's own waist sits
      // at its output, and the tracer meets a lens from 0.1 mm on.
      const laser = createElement('cwlaser', lensX - 52.1, 0);
      Object.assign(laser.params, { beamMode: 'beam', beamWidth: 2 * waistUm / 1000, wavelength: 1000 });
      const lens = createElement('lens', lensX, 0);
      lens.params.f = focalMm;
      traceScene([laser, lens]);
      const { matrix } = beamTracksFromLastTrace()[0].q[1];
      const q = transformQ(qFromWaist({ waistUm, wavelengthNm: 1000, m2, zMm: -0.1 }), matrix);
      const after = beamFromQ(q, { wavelengthNm: 1000, m2 });
      return { waistUm: after.waistUm, distanceMm: after.waistAheadMm };
    }
    const scene = elements.map(e => {
      const el = createElement(e.type, e.x, e.y);
      el.rot = e.rot;
      Object.assign(el.params, e.params);
      return el;
    });
    traceScene(scene);
    const state = beamTracksFromLastTrace()[track].q[vertex];
    const { A, B, C, D } = state.matrix;
    return kind === 'determinant' ? { determinant: A * D - B * C } : { A, B, C, D };
  },
  // The tracer's own evaluation (glass.js) for the catalogue glasses; the
  // catalogue's for the model glass.
  'glass-catalogue': ({ kind, record, wavelengthNm, nd, vd, range }) => {
    if (kind === 'abbe') return { nd: glassIndexUnbucketed(record, 587.5618), vd: glassAbbe(record) };
    if (kind === 'index') return { index: glassIndexUnbucketed(record, wavelengthNm) };
    if (kind === 'model') return { index: fitIndex(modelGlass(nd, vd), wavelengthNm) };
    if (kind === 'model-coefficients') return { ...MODEL_GLASS.coefficients };
    if (kind === 'model-error') {
      const { median, p95, max } = MODEL_GLASS.error[range];
      return { median, p95, max };
    }
    throw new Error(kind);
  },
  // Step P2. The Faraday mirror is traced: a p-polarized line laser through
  // a polarizing beamsplitter, a retarder, a Faraday rotator (a custom
  // Verdet constant giving the turn per pass) and a mirror; the return port
  // collects what comes back s-polarized.
  faraday: ({ kind, material, verdetCustom, fieldT, lengthMm, wavelengthNm, along, retardanceDeg, axisDeg, faradayDeg, designWl, extinctionDb, inputAxis }) => {
    if (kind === 'rotation') {
      return { rotationDeg: rotationForCrossingDeg({ material, verdetCustom, fieldT, lengthMm, fieldDir: 'along' }, wavelengthNm, along).deg };
    }
    if (kind === 'isolator') {
      const f = isolatorFigures({ material, designWl, extinctionDb, inputAxis }, wavelengthNm);
      return { rotationDeg: f.rotationDeg, forward: f.forward, backward: f.backward };
    }
    const make = (type, x, y, params = {}, rot = 0) => Object.assign(createElement(type, x, y), { rot, id: `${type}-${x}-${y}` });
    const laser = make('cwlaser', -50, 0);
    Object.assign(laser.params, { beamMode: 'line', wavelength: 1064, pol: 0, avgPowerW: 1 });
    const plate = make('eom', 200, 0);
    Object.assign(plate.params, { modulate: true, driveMode: 'static', a: axisDeg, retardance: retardanceDeg });
    const rotator = make('faraday', 300, 0);
    Object.assign(rotator.params, { material: 'custom', verdetCustom: faradayDeg * Math.PI / 180 / 0.02, fieldT: 1, lengthMm: 20 });
    const port = make('detector', 100, 125, {}, 90);
    traceScene([laser, make('pbs', 100, 0), plate, rotator, make('mirror', 400, 0), port]);
    return { returnFraction: detectorReading(port.id)?.signal ?? 0 };
  },
  // Step P3: the closed-form refraction against a 3D plane-wave solver, and
  // the traced displacer's two outputs, measured across them where they
  // leave the far face.
  'phase-matching': ({ kind, wavelengthNm, partnerNm, axisDeg, incidenceDeg, partnerIncidenceDeg, lengthMm, pulseFs }) => {
    const deg = Math.PI / 180;
    if (kind === 'angle') return { thetaDeg: phaseMatchingAngle('bbo', wavelengthNm, partnerNm).thetaRad / deg };
    if (kind === 'acceptance') return phaseMatchingAcceptance('bbo', wavelengthNm, lengthMm);
    if (kind === 'plate') {
      const found = plateMismatch({
        material: 'bbo', axis: { m: Math.cos(axisDeg * deg), t: Math.sin(axisDeg * deg) }, lengthMm, wavelengthNm, partnerNm,
        nt1: Math.sin(incidenceDeg * deg), nt2: Math.sin(partnerIncidenceDeg * deg),
      });
      return { thetaDeg: found.thetaRad / deg, mismatchRad: 2 * found.halfPhase, factor: sincSquared(found.halfPhase) };
    }
    // Traced: an s-polarized pulse through the crystal, its harmonic alone.
    const place = (type, x, params) => { const el = createElement(type, x, 0); Object.assign(el.params, params); return el; };
    const crystal = place('crystal', 0, { convert: 'shg', material: 'bbo', cutDeg: axisDeg, lengthMm, efficiency: 0.4, transmitPump: false });
    const detector = place('detector', 200, { aperture: 40 });
    const laser = place('pulsedlaser', -100, { beamMode: 'line', wavelength: wavelengthNm, pulseWidthFs: pulseFs, pol: 90 });
    traceScene([laser, crystal, detector]);
    const reading = detectorReading(detector.id);
    return { energyFactor: reading.signal / 0.4, durationFs: reading.pulse.stretchedPulseWidthFs };
  },
  uniaxial: ({ kind, no, ne, axis, incidenceDeg, polarization, thetaDeg, material, wavelengthNm, lengthMm, waistUm, gapMm, depthMm }) => {
    const rad = deg => deg * Math.PI / 180, deg = r => r * 180 / Math.PI;
    if (kind === 'walkoff') return { rhoDeg: deg(walkoffAngle(no, ne, rad(thetaDeg))) };
    const waveKind = pol => (pol === 's') === (axis !== 'perpendicular') ? 'o' : 'e';
    const axisVector = axis === 'perpendicular' ? null : { x: Math.cos(rad(axis)), y: Math.sin(rad(axis)) };
    if (kind === 'dispersion') {
      const n = principalIndices({ material }, wavelengthNm);
      const frame = faceFrame({ x: 0, y: 1 }, { x: -1, y: 0 });
      const d = { x: Math.cos(rad(incidenceDeg)), y: Math.sin(rad(incidenceDeg)) };
      const w = enterCrystal(waveKind(polarization), d, 1, frame, { no: n.no, ne: n.ne, axis: axisVector });
      const wave = { kind: waveKind(polarization), nt0: d.y, frames: [{ t: frame.t, into: frame.into }], params: { material }, axis: axisVector };
      const r = crystalStretchDispersion(wave, wavelengthNm, { x: lengthMm, y: lengthMm * w.ray.y / w.ray.x });
      return { delayFs: r.delayFs, gddFs2: r.gddFs2 };
    }
    // A laser aimed at (100, 0) on the entrance face, at the incidence asked.
    const aimed = (type, params, gapMm) => {
      const probe = createElement(type, 0, 0);
      Object.assign(probe.params, params);
      const { paths: alone } = traceScene([probe]);
      const offset = Math.hypot(alone[0].pts[0].x, alone[0].pts[0].y);
      const u = { x: Math.cos(rad(incidenceDeg)), y: Math.sin(rad(incidenceDeg)) };
      const el = createElement(type, 100 - (gapMm + offset) * u.x, -(gapMm + offset) * u.y);
      Object.assign(el.params, params);
      el.rot = incidenceDeg;
      return el;
    };
    const plate = () => {
      const el = createElement('beamdisplacer', 100 + lengthMm / 2, 0);
      Object.assign(el.params, { material, lengthMm, aperture: 60, axisPlane: axis === 'perpendicular' ? 'normal' : 'plane', axisDeg: axis === 'perpendicular' ? 0 : axis });
      return el;
    };
    const pol = polarization === 'p' ? 0 : 90;
    if (kind === 'tracedGdd') {
      const { paths } = traceScene([aimed('pulsedlaser', { beamMode: 'line', wavelength: wavelengthNm, pulseWidthFs: 30, pol }, 20), plate()]);
      // (The pulse's GDD is its centre sample's.)
      const out = paths.filter(p => p.crystalBranches?.at(-1).branch === waveKind(polarization) && p.pts.length >= 3)
        .sort((a, b) => Math.abs(a.wl - wavelengthNm) - Math.abs(b.wl - wavelengthNm))[0];
      return { gddFs2: out ? out.gdd : NaN };
    }
    if (kind === 'beam') {
      const { paths } = traceScene([aimed('cwlaser', { beamMode: 'beam', beamWidth: 2 * waistUm / 1000, wavelength: wavelengthNm, pol }, gapMm), plate()]);
      const outs = paths.filter(p => p.crystalBranches?.at(-1).branch === waveKind(polarization) && p.pts.length >= 3);
      const central = outs.reduce((best, p) => (Math.hypot(p.pts[0].x - 100, p.pts[0].y) < Math.hypot(best.pts[0].x - 100, best.pts[0].y) ? p : best));
      const inside = norm(sub(central.pts[1], central.pts[0])), after = norm(sub(central.pts[2], central.pts[1]));
      const at = add(central.pts[1], mul(after, 30));
      const [beyond] = beamAtPoint(at.x, at.y, 0.5);
      const deep = add(central.pts[0], mul(inside, depthMm / inside.x));
      const [within] = beamAtPoint(deep.x, deep.y, 0.05);
      return { equivalentAirMm: -beyond.waistAheadMm - 30 - gapMm, insideRadiusUm: within.radiusUm };
    }
    if (kind === 'refraction') {
      const inPlane = axis !== 'perpendicular';
      const crystal = { no, ne, axis: inPlane ? { x: Math.cos(rad(axis)), y: Math.sin(rad(axis)) } : null };
      const wave = (polarization === 's') === inPlane ? 'o' : 'e';
      const w = enterCrystal(wave, { x: Math.cos(rad(incidenceDeg)), y: Math.sin(rad(incidenceDeg)) }, 1, faceFrame({ x: 0, y: 1 }, { x: -1, y: 0 }), crystal);
      return { rayDeg: deg(Math.atan2(w.ray.y, w.ray.x)), waveNormalDeg: deg(Math.atan2(w.k.y, w.k.x)), index: w.index };
    }
    const a = rad(incidenceDeg);
    const laser = createElement('cwlaser', 300 - 300 * Math.cos(a), -300 * Math.sin(a));
    laser.rot = incidenceDeg;
    Object.assign(laser.params, { beamMode: 'line', wavelength: wavelengthNm, pol: 45, avgPowerW: 1 });
    const block = createElement('beamdisplacer', 300 + lengthMm / 2, 0);
    Object.assign(block.params, { material, lengthMm, aperture: 40, axisPlane: axis === 'perpendicular' ? 'normal' : 'plane', axisDeg: axis === 'perpendicular' ? 0 : axis });
    const { paths } = traceScene([laser, block]);
    // Each beam's path starts at the entrance face; its second point is on
    // the far face and its third on the way out.
    const outs = paths.filter(p => p.crystalBranches?.length && p.pts.length >= 3);
    if (outs.length !== 2) return { separationMm: NaN };
    const [A, B] = outs;
    const dx = A.pts[2].x - A.pts[1].x, dy = A.pts[2].y - A.pts[1].y, l = Math.hypot(dx, dy);
    return { separationMm: Math.abs((B.pts[1].x - A.pts[1].x) * -dy / l + (B.pts[1].y - A.pts[1].y) * dx / l) };
  },
  'beam-overlap': ({ separationMm, angleDeg, radiusAMm, radiusBMm, orderA, orderB, lengthMm, focusA, focusB }) => {
    const half = angleDeg / 2 * Math.PI / 180;
    const beam = (xMm, angleRad, radius, focus) => ({ xMm, angleRad, radiusMm: focus ? s => focus[0] * Math.hypot(1, (s - focus[2]) / focus[1]) : () => radius,
      ...(focus ? { focusMm: focus[2], zRMm: focus[1] } : {}) });
    return { overlap: overlapInSpace(beam(-separationMm / 2, half, radiusAMm, focusA), beam(separationMm / 2, -half, radiusBMm, focusB), { orderA, orderB, lengthMm, fromMm: -lengthMm / 2, toMm: lengthMm / 2 }).factor };
  },
  'harmonic-pulses': ({ kind, shape, order, limitFs, gddFs2, extraFs2, wavelengthNm, centerNm, bandwidthNm, loNm, hiNm }) => {
    if (kind === 'filtered') {
      const pump = { transformLimited: true, pulseWidthFs: 1, bandwidthNm, centerWavelengthNm: centerNm, pulseShape: 'gauss', spectrumReshaped: true };
      const pieces = [{ spec: gaussianSpectrum(centerNm, bandwidthNm), lo: loNm, hi: hiNm, power: 1 }];
      return { durationFs: harmonicPulse(pump, order, { wl: centerNm / order, pathGddFs2: gddFs2, pieces }).pulseWidthFs };
    }
    const cascade = kind === 'cascade';
    // The pump: at its transform limit, its dispersion on the path.
    if (cascade) shape = 'sech2';
    const tbp = shape === 'sech2' ? 0.31482 : 2 * Math.LN2 / Math.PI;
    const pump = { transformLimited: true, pulseWidthFs: limitFs, transformLimitFs: limitFs, pulseShape: shape, centerWavelengthNm: wavelengthNm,
      bandwidthNm: tbp / limitFs * wavelengthNm ** 2 / 299.792458 };
    if (cascade) {
      const twice = harmonicPulse(harmonicPulse(pump, order, { wl: wavelengthNm / order }), order, { wl: wavelengthNm / order ** 2 });
      return { durationFs: twice.pulseWidthFs, widthRadPerFs: 2 * Math.PI * 299.792458 * twice.bandwidthNm / twice.centerWavelengthNm ** 2 };
    }
    const made = harmonicPulse(pump, order, { wl: wavelengthNm / order, pathGddFs2: gddFs2 });
    const at = extra => pulseDurationAfterDispersion(made, gddFs2 / order + extra, 0).durationFs;
    return {
      durationFs: at(0), widthRadPerFs: 2 * Math.PI * 299.792458 * made.bandwidthNm / made.centerWavelengthNm ** 2,
      ...(extraFs2 === null ? {} : { laterFs: at(extraFs2) }),
    };
  },
  'crystal-catalogue': ({ kind, record, ray, wavelengthNm }) => {
    const r = MATERIAL_RECORDS.get(record);
    if (kind === 'verdet') return { verdetRadPerTm: verdetConstant(r, wavelengthNm) };
    return { index: fitIndex(ray ? r[ray] : r, wavelengthNm) };
  },
  // A traced scene: the reference's layout, read at its detector. The
  // reference states the GDD of the paths; a thin lens's estimated glass is a
  // separate model (estimatedThinLensThicknessMm) and is taken off again.
  'ray-path-phase': ({ source, elements, detectorId }) => {
    const laser = createElement('pulsedlaser', source.x, source.y);
    laser.rot = source.rot;
    Object.assign(laser.params, { beamMode: 'line', wavelength: source.wavelengthNm, transformLimited: false,
      bandwidth: source.bandwidthNm, pulseWidthFs: 1000 });
    const scene = elements.map(e => {
      const el = createElement(e.type, e.x, e.y);
      Object.assign(el, { id: e.id, rot: e.rot });
      Object.assign(el.params, e.params);
      return el;
    });
    traceScene([laser, ...scene]);
    const lensGlass = scene.filter(el => el.type === 'lens')
      .reduce((sum, el) => sum + glassGVD('nbk7', source.wavelengthNm) * estimatedThinLensThicknessMm(el.params), 0);
    const pulse = detectorReading(detectorId)?.pulse;
    return { gddFs2: pulse ? pulse.gddFs2 - lensGlass : NaN };
  },
  fluorescence: ({ kind, ...inputs }) => {
    if (kind === 'crossSection') return { crossSectionCm2: absorptionCrossSectionCm2(inputs.extinctionM) };
    if (kind === 'focus') return { intensityWcm2: focusPeakIntensityWcm2(inputs.powerW, inputs.wavelengthNm, inputs.na) };
    if (kind === 'widefield') return { intensityWcm2: widefieldIntensityWcm2(inputs.powerW, inputs.diameterUm) };
    if (kind === 'rates') return moleculeRates(inputs);
    if (kind === 'collection') return { fraction: collectionFraction(inputs.na, inputs.mediumIndex) };
    if (kind === 'excitation') return { relative: spectrumValue(egfp.excitation, inputs.nm) };
    if (kind === 'qe') return { qe: detectorQe({ type: 'preset', id: inputs.detector }, inputs.nm) };
    if (kind === 'sourceExcitation') return { relative: sourceAverage(excitationSource(inputs.source), nm => spectrumValue(egfp.excitation, nm)) };
    if (kind === 'sourceLeak') return { transmission: sourceTransmission(excitationSource(inputs.source), inputs.filters) };
    if (kind === 'notch') return { widthNm: notchMinimumWidthNm(inputs) };
    if (kind === 'focusFactor') return { factor: focusSpectralFactor(excitationSource(inputs.source), nm => spectrumValue(egfp.excitation, nm)) };
    if (kind === 'twoPhotonPulsed') {
      const { fluence, repRateMHz, ...rest } = inputs;
      return twoPhotonPulsedRates({ ...rest, repRateMHz, photonJ: 1, averageIntensityWcm2: fluence * repRateMHz * 1e6 });
    }
    if (kind === 'pulsed') {
      // The fluence as an average intensity at a unit photon energy.
      const { fluence, repRateMHz, ...rest } = inputs;
      return pulsedMoleculeRates({ ...rest, repRateMHz, photonJ: 1, averageIntensityWcm2: fluence * repRateMHz * 1e6 });
    }
    // kind === 'detection': EGFP's stored emission through the stack.
    return detectionFractions(egfp.emission, inputs.filters, inputs.qe === null ? { type: 'ideal' } : { type: 'flat', qe: inputs.qe });
  },
  'material-dispersion': ({ kind, material, wavelengthNm, ...inputs }) => {
    if (kind === 'point') return materialDispersion(material, wavelengthNm);
    if (kind === 'abbe') return { nd: materialDispersion(material, 587.5618)?.index, abbe: materialAbbe(material) };
    return computeDispersion({ ...DISPERSION_DEFAULTS, material, wavelengthNm, ...inputs });
  },
  'fiber-coupling': ({ kind, ...inputs }) => {
    if (kind === 'fiber') return fiberMode(inputs);
    if (kind === 'lp01') {
      const m = lp01(inputs.vNumber);
      return { u: m.u, bestRatio: m.best.ratio, bestEta: m.best.eta, ...Object.fromEntries(inputs.qs.map((q, i) => [`farField${i}`, m.farField(q)])) };
    }
    if (kind === 'setup') {
      const { focalMm, ...raw } = inputs, r = computeFiberSetup({ ...FIBER_DEFAULTS, ...raw });
      if (!r.ok) return { ok: false };
      const at = focusCollimated(raw.beamDiameterMm, raw.wavelengthNm, focalMm).beam.waistUm;
      return {
        vNumber: r.mode.vNumber, bestEfficiency: r.bestEfficiency, matchEfficiency: r.matchEfficiency, optimalFocalMm: r.optimalFocalMm,
        efficiencyAt: exactCoupling(r, at), coreDiameterUm: 2 * r.mode.coreRadiusUm, modeFieldDiameterUm: r.mode.modeFieldDiameterUm,
        ...(r.range.none ? { rangeNone: 1 } : { rangeMinMm: r.range.minMm, rangeMaxMm: r.range.maxMm }),
      };
    }
    return computeFiberCoupling({ ...FIBER_DEFAULTS, ...inputs });
  },
  // Lens data and the singlets take signed radii directly (the page's inputs
  // reach them through designLens); a design takes the page's inputs.
  'thick-lens': ({ kind, shiftsMm, lateralUm = [], tiltMrad = [], vNumber, ...inputs }) => {
    if (kind === 'design') {
      const d = designLens({ ...LENS_DEFAULTS, ...inputs });
      return d.reason ? { ok: false, reason: d.reason } : { r1Mm: d.r1Mm, r2Mm: d.r2Mm, thicknessMm: d.thicknessMm, efl: d.lens.efl };
    }
    const lens = { ...lensData(inputs), r1Mm: inputs.r1Mm, r2Mm: inputs.r2Mm };
    if (kind === 'lens') return { efl: lens.efl, bfl: lens.bfl, ffl: lens.ffl, h1Mm: lens.h1Mm, h2Mm: lens.h2Mm, thinFocalMm: lens.thinFocalMm, n: lens.n };
    if (kind === 'gaussian') {
      const g = idealFocus(lens, inputs.beamDiameterMm, inputs.wavelengthNm);
      return { waistUm: g.waistUm, fromV2Mm: g.fromV2Mm, rayleighMm: g.rayleighMm };
    }
    // On the coarsest pupil grid that resolves these planes, as the page does.
    for (const samples of PUPIL_SAMPLES) {
      const m = focusFrom(singletRays(inputs, lens, samples)), out = {};
      let strict = true;
      shiftsMm.forEach((s, i) => {
        const p = m.plane(s);
        out[`peak${i}`] = m.peak(p);
        // The fiber coupling page's exact LP₀₁ mode, scaled to this mode-field diameter.
        const exact = vNumber ? { lp: lp01(vNumber), coreRadiusMm: inputs.mfdUm / 2000 / lp01(vNumber).best.ratio } : null;
        out[`eta${i}`] = m.coupling(p, inputs.mfdUm / 2000, (lateralUm[i] ?? 0) * 1e-3, (tiltMrad[i] ?? 0) * 1e-3, true, exact);
        if (Number.isNaN(out[`eta${i}`])) strict = false;
      });
      if (strict && m.resolved()) return out;
    }
    return { ok: false, reason: 'unresolved on every pupil grid' };
  },
  // One lens or a pair, from the page's own inputs; the results flattened
  // to the reference's keys (only those it states are compared).
  imaging: ({ kind, ...inputs }) => {
    if (kind === 'one') {
      const r = computeImaging({ ...IMAGING_DEFAULTS, ...inputs });
      if (!r.ok) return { accepted: 0 };
      const { image: im, thin } = r;
      return {
        accepted: 1, efl: r.lens.efl, fromLast: im.fromLast, magnification: im.magnification, heightMm: im.heightMm, objectFromH: im.objectFromH,
        imageFromH2: im.imageFromH2, newtonX: im.newtonX, newtonX2: im.newtonX2, thinFromLast: thin.fromLast, thinMagnification: thin.magnification,
      };
    }
    const r = computePair({ ...PAIR_DEFAULTS, ...inputs });
    if (!r.ok) return { accepted: 0 };
    return {
      accepted: 1, gapMm: r.gapMm, minimumGapMm: r.minimumGapMm, thinGapMm: r.thinGapMm, lengthMm: r.lengthMm,
      angular: r.telescope?.angular, expansion: r.telescope?.expansion, ...r.cardinal, thinEfl: r.thinCardinal?.efl,
      beamDiameterMm: r.beam?.diameterMm, beamAngleDeg: r.beam?.angleDeg, focusFromLast: r.beam?.focusFromLast,
      fromLast: r.image?.fromLast, magnification: r.image?.magnification, thinFromLast: r.thinImage?.fromLast, thinMagnification: r.thinImage?.magnification,
    };
  },
  'wavelength-conversion': ({ kind, ...inputs }) => {
    if (kind === 'crs') return computeCrs({ ...CRS_DEFAULTS, ...inputs });
    if (kind === 'resolution') return computeResolution({ ...RESOLUTION_DEFAULTS, ...inputs });
    const r = computeConversion({ ...CONVERSION_DEFAULTS, ...inputs });
    if (!r.ok) return r;
    // Flatten the waves to the reference's wave<i>Nm / THz / Ev keys.
    const flat = Object.fromEntries(r.waves.flatMap((w, i) => [[`wave${i}Nm`, w.wavelengthNm], [`wave${i}THz`, w.frequencyTHz], [`wave${i}Ev`, w.photonEv],
      [`wave${i}BwNm`, w.bandwidthNm], [`wave${i}BwTHz`, w.bandwidthTHz]]));
    return { ...flat, signalShare: r.signalShare, idlerShare: r.idlerShare, degeneracyNm: r.degeneracyNm, ramanShiftCm: r.ramanShiftCm };
  },
  'broadband-interference': ({ spec, terms }) => ({ power: spectralFieldResult(spec, terms)?.power }),
  sellmeier: ({ glass, wavelengthNm, loNm, hiNm, lengthMm }) => {
    if (loNm !== undefined) {
      // The data sheet's principal dispersion: the F and C line indices, not a delay.
      if (lengthMm === undefined) return { nFMinusNC: glassIndex(glass, loNm) - glassIndex(glass, hiNm) };
      return { groupDelayDifferenceFs: glassGroupDelayDifferenceFs(glass, loNm, hiNm, lengthMm) };
    }
    if (wavelengthNm === undefined) return { abbe: glassAbbe(glass) };
    return {
      index: glassIndex(glass, wavelengthNm),
      groupIndex: glassGroupIndex(glass, wavelengthNm),
      gvdFs2PerMm: glassGVD(glass, wavelengthNm),
    };
  },
  pulse: ({ shape, pulseWidthFs, wavelengthNm, gddFs2 }) => {
    if (gddFs2 !== undefined) {
      return { durationFs: shape === 'gauss' ? gaussianPulseDurationAfterGDD(pulseWidthFs, gddFs2) : sech2PulseDurationAfterGDD(pulseWidthFs, gddFs2) };
    }
    if (wavelengthNm !== undefined) {
      const bandwidthNm = transformLimitedBandwidthNm(pulseWidthFs, wavelengthNm, shape);
      return { bandwidthNm, tbp: bandwidthNm * C_NM_PER_FS * pulseWidthFs / wavelengthNm ** 2 };
    }
    return { factor: AUTOCORRELATION_FACTORS[shape] };
  },
  'argon-capillary': ({ coreDiameterUm, gasPressureBar, wavelengthNm, wallIndex }) => {
    if (gasPressureBar === undefined) {
      // The paper's worked example quotes the wall index directly; the app
      // takes silica's, which at 1 um is 1.4504 rather than the paper's 1.50,
      // so the published value is checked through the formula's index factor.
      const loss = marcatiliLossDbPerM(coreDiameterUm, wavelengthNm);
      if (wallIndex === undefined) return { lossDbPerM: loss };
      const silica = glassIndex('silica', wavelengthNm);
      const factor = nu => (nu * nu + 1) / (2 * Math.sqrt(nu * nu - 1));
      return { lossDbPerM: loss * factor(wallIndex) / factor(silica) };
    }
    const c = hollowCoreCoefficients({ coreDiameterUm, gasPressureBar, kerrEnabled: true }, wavelengthNm);
    return {
      gasBeta2Fs2PerM: c.gasBeta2, waveguideBeta2Fs2PerM: c.waveguideBeta2, beta2Fs2PerM: c.beta2Fs2PerM,
      groupIndex: c.groupIndex, gammaPerWM: c.gammaPerWM, effectiveAreaM2: c.effectiveAreaM2,
    };
  },
  nlse: ({ compressorGddFs2, ...params }) => {
    const r = propagateEnvelope({ beta2Fs2PerM: 0, gammaPerWM: 0, ...params });
    assert.ok(r.ok, r.reason);
    const out = {
      fwhmFs: r.metrics.fwhmFs, rmsFs: r.metrics.rmsFs, energyJ: r.metrics.energyJ,
      spectralRmsTHz: r.spectralRmsTHz, bIntegral: r.bIntegral,
    };
    if (compressorGddFs2 !== undefined) {
      out.compressedFwhmFs = fieldMetrics(r.field, r.field.referenceGddFs2 + compressorGddFs2).fwhmFs;
    }
    return out;
  },
  paraxial: ({ r1, r2, thickness, glass, dia, wavelengthNm, axisDeg, retardanceDeg, inputAngleDeg, finesse, quantity }) => {
    if (r1 !== undefined) {
      const c = thickLensCardinals({ r1, r2, thickness, glass, dia }, wavelengthNm);
      return { f: c.f, bfd: c.bfd };
    }
    if (retardanceDeg !== undefined) {
      const s = retarder(linearStokes(inputAngleDeg), axisDeg, retardanceDeg);
      return { s1: s.s1, s2: s.s2, s3: s.s3 };
    }
    if (axisDeg !== undefined) return { transmission: analyzerTransmission(linearStokes(inputAngleDeg), axisDeg) };
    const reflectivity = reflectivityForFinesse(finesse);
    if (quantity === 'airy') {
      // What the app's reflectivity means for a measured linewidth: the exact
      // Airy finesse, pi / (2 arcsin((1 - R) / (2 sqrt(R)))) for equal mirrors
      // (Ismail et al., Opt. Express 24, 16366 (2016), Eq. 32). The app states
      // the reflectivity finesse instead, which is the high-finesse limit.
      return { reflectivity, airyFinesse: Math.PI / (2 * Math.asin((1 - reflectivity) / (2 * Math.sqrt(reflectivity)))) };
    }
    return { reflectivity, finesse: finesseForReflectivity(reflectivity) };
  },
  opa: ({ kind, ...inputs }) => {
    if (kind === 'gamma') return { gammaPerM: parametricGainCoefficient(inputs) };
    if (kind === 'gain') return { gain: parametricSmallSignalGain(inputs).gain };
    if (kind === 'depleted') {
      const { gammaPerM, lengthM, deltaKPerM, seedPhotonRatio } = inputs;
      return { conversion: coupledWaveConversion({ gammaPerM, deltaKPerM, seedPhotonRatio, lengthsM: [lengthM] })[0] };
    }
    if (kind === 'photons') {
      // The allocator's generated increments for a small seed: idler and
      // pump debit per watt of signal gain.
      const c = allocateParametricAmplifier({ pump: { wl: inputs.pumpWl, powerW: 1 },
        seeds: [{ key: 's', wl: inputs.signalWl, powerW: 1e-9, gammaPerM: 1000 }], lengthM: 1e-3 }).channels[0];
      return { idlerWl: parametricPair(inputs.pumpWl, inputs.signalWl).idlerWl,
        idlerPerSignalW: c.idlerOutW / c.signalGainW, pumpPerSignalW: c.depletedPumpW / c.signalGainW };
    }
    // kind === 'pulsed': the allocator's average-power gain for a tiny seed
    // (undepleted), Gamma_peak L = 5 at 1 mm.
    const { gammaPeakL, pumpFwhmFs, seedFwhmFs, delayFs, repRateMHz } = inputs;
    const pulse = (widthFs, phaseNs = 0) => ({ repRateMHz, pulseWidthFs: widthFs, phaseNs });
    const seed = { key: 's', wl: 800, powerW: 1e-9, gammaPerM: gammaPeakL * 1000,
      ...(seedFwhmFs ? { pulse: pulse(seedFwhmFs, delayFs * 1e-6) } : {}) };
    return { gain: allocateParametricAmplifier({ pump: { wl: 532, powerW: 1e9, pulse: pulse(pumpFwhmFs) },
      seeds: [seed], lengthM: 1e-3 }).channels[0].achievedGain };
  },
};

for (const name of ['sellmeier', 'pulse', 'argon-capillary', 'nlse', 'paraxial', 'opa', 'broadband-interference', 'material-dispersion', 'wavelength-conversion', 'fluorescence', 'ray-path-phase', 'fresnel', 'mueller', 'reflection', 'crystal-catalogue', 'dispersion-compensation', 'lens-design', 'lens-coherent', 'fiber-coupling', 'point-scanning', 'thick-lens', 'imaging', 'glass-catalogue', 'beam-propagation', 'faraday', 'optical-path', 'harmonic-pulses', 'uniaxial', 'beam-overlap', 'phase-matching']) {
  const model = expected(name);
  for (const c of model.cases) {
    test(`${model.id}: ${c.name}`, () => {
      const actual = APP[name](c.inputs);
      for (const [key, want] of Object.entries(c.expected)) {
        const got = actual[key];
        assert.ok(Number.isFinite(got), `${key}: app returned ${got}`);
        const tolerance = c.tolerance[key];
        const scale = c.absolute ? 1 : Math.max(Math.abs(want), 1e-300);
        assert.ok(Math.abs(got - want) <= tolerance * scale,
          `${key}: app ${got}, reference ${want} (${c.absolute ? 'absolute' : 'relative'} tolerance ${tolerance}, difference ${Math.abs(got - want) / scale})`);
      }
    });
  }
}

// In CI the references are re-run, so a reference edited without
// regenerating its expected file (or a hand-edited expected file) fails.
// Locally this takes about a minute of pure-Python FFTs, so it only runs
// when asked for (CI=true, as GitHub Actions sets, or VALIDATE_PYTHON=1).
test('validation: expected files and docs/validation.md are current', { skip: !(process.env.CI || process.env.VALIDATE_PYTHON) && 'set VALIDATE_PYTHON=1 to re-run the Python references' }, () => {
  const result = spawnSync('python3', ['validation/run.py', '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  // The convergence study too: the report quotes its numbers, so a reference
  // whose discretisation changed must not keep the old evidence.
  const study = spawnSync('python3', ['validation/convergence.py', '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(study.status, 0, `${study.stdout}\n${study.stderr}`);
});

// same_study() must reject a non-finite value rather than let NaN/Infinity
// slip past its tolerance comparisons (abs(a - b) > tolerance is false for
// NaN, and can also be false for Infinity), and must reject a duplicate row
// key rather than silently keep only the last one.
const CORRUPTIONS = `
import copy
import math
import sys

sys.path.insert(0, 'validation')
import convergence as c

base = c.study()
row = base['studies'][0]

def corrupted(field, bad_value):
    mutated = copy.deepcopy(base)
    mutated['studies'][0] = dict(mutated['studies'][0])
    mutated['studies'][0][field] = bad_value
    return mutated

for field in ('value', 'refinedValue', 'relativeChange'):
    for bad in (math.nan, math.inf, -math.inf):
        mutated = corrupted(field, bad)
        assert c.same_study(base, mutated) is False, f'{field}={bad} was accepted as equal'
        assert c.same_study(mutated, base) is False, f'{field}={bad} was accepted as equal (swapped)'

negative = corrupted('relativeChange', -1.0)
assert c.same_study(base, negative) is False, 'a negative relativeChange was accepted'

duplicated = copy.deepcopy(base)
duplicated['studies'].append(dict(row))
try:
    c.same_study(base, duplicated)
    raise AssertionError('a duplicate row key did not raise')
except ValueError:
    pass

print('same_study negative cases: ok')
`;

test('validation: convergence same_study() rejects non-finite and duplicate rows', {
  skip: !(process.env.CI || process.env.VALIDATE_PYTHON) && 'set VALIDATE_PYTHON=1 to re-run the Python references',
}, () => {
  const result = spawnSync('python3', ['-c', CORRUPTIONS], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

// The CLI path itself, on a structurally incomplete file: an expected file
// whose studies were emptied out from under it must not read as current --
// same_study()'s key comparison should catch the mismatch and --check
// should exit nonzero, not report success.
test('validation: convergence.py --check exits nonzero on a corrupted expected file', {
  skip: !(process.env.CI || process.env.VALIDATE_PYTHON) && 'set VALIDATE_PYTHON=1 to re-run the Python references',
}, () => {
  const path = new URL('../validation/expected/convergence.json', import.meta.url);
  const original = readFileSync(path, 'utf8');
  const corrupted = JSON.stringify({ ...JSON.parse(original), studies: [] });
  try {
    writeFileSync(path, corrupted);
    const result = spawnSync('python3', ['validation/convergence.py', '--check'], { cwd: root, encoding: 'utf8' });
    assert.notEqual(result.status, 0, 'an emptied studies list should not read as current');
  } finally {
    writeFileSync(path, original);
  }
});
