// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Shared, bounded acousto-optic behavior used by the AOM and AOD elements.
//
// A real deflector is steered by the frequency of its RF drive: the Bragg
// condition gives a deflection angle theta = lambda * f / v, where v is the
// acoustic velocity in the crystal. Everything a user cares about --- where
// the beam points and how far it sweeps --- is that relation read forwards,
// and every device is sold by the angles rather than by the crystal. So the
// angles are what this element takes: a centre deflection and a total scan
// angle, with the drive frequency left implicit behind them.
//
// What that costs is the optical frequency shift, which a deflector does
// apply. It is not modelled here because it cannot be seen: 80 MHz moves
// 532 nm by 7.6e-5 nm, more than a thousand times finer than the finest
// wavelength this workbench resolves, and it is "usually irrelevant for
// applications of beam deflectors" in any case. The AOM does not carry it
// either, for the same reason: a drive frequency that moves the wavelength by
// 7.6e-5 nm is a control nothing in this workbench can report.

const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// A deterministic hash, so "random" addressing is random in the way a real
// random-access deflector is --- an unpredictable order of spots --- without
// being random frame to frame. The beam has to sit still between jumps, and
// redrawing the same instant twice has to give the same answer.
function hashUnitInterval(step) {
  let x = Math.imul(step ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// Where in its scan the deflector is pointing, as a fraction of the total
// scan angle either side of centre: -0.5 at one end, +0.5 at the other.
export function aodScanPosition(params = {}, timeSeconds = 0) {
  const mode = params.scanMode || 'static';
  if (mode === 'static') return 0;

  const rateHz = Math.max(1e-6, finite(params.scanFreqKHz, 10)) * 1e3;
  const time = Math.max(0, finite(timeSeconds, 0));

  if (mode === 'random') {
    // Address one spot per step and hold it: a random-access deflector jumps
    // and settles rather than sweeping through the angles in between.
    return hashUnitInterval(Math.floor(time * rateHz)) - 0.5;
  }

  const phaseOffset = finite(params.scanPhaseDeg, 0) / 360;
  const phase = ((time * rateHz + phaseOffset) % 1 + 1) % 1;
  // Sawtooth flies back instantly; a triangle retraces, so it spends the
  // second half of its period scanning backwards.
  return mode === 'sawtooth' ? phase - 0.5 : 0.5 - Math.abs(2 * phase - 1);
}

// theta = lambda f / v is linear in both the drive frequency and the optical
// wavelength. Reading it forwards from the angles the user set: the scan is
// linear in position by construction, and the wavelength scaling survives as
// the ratio to the wavelength the device was calibrated at. A beam at twice
// the design wavelength really does deflect twice as far, which is why one
// deflector cannot serve two distant colours without recalibration.
export function aodDeflectionDeg(params = {}, wavelengthNm = 532, position = aodScanPosition(params)) {
  const centre = Math.max(0, finite(params.centerDeflect, 4));
  const scanRange = Math.max(0, finite(params.scanRange, 2));
  const designWavelength = Math.max(1e-9, finite(params.designWavelength, 532));
  const wavelength = Math.max(1e-9, finite(wavelengthNm, designWavelength));
  const order = Number(params.order) < 0 ? -1 : 1;
  const where = clamp(finite(position, 0), -0.5, 0.5);
  const designAngle = centre + where * scanRange;
  return clamp(order * designAngle * wavelength / designWavelength, -89, 89);
}

// Light that meets the cell again. Bragg diffraction conserves momentum,
// k1 = k0 + K, so the sound wave couples one pair of lines, the incident and
// the first-order one, in either sense of travel. Sent back, -k1 + K = -k0
// (the same order again, which is what a double pass uses) and
// -k0 - K = -k1; going forward again, k1 - K = k0. Light on the first-order
// line therefore turns back onto the incident line, against the angle set,
// and light on the incident line turns by it. (Donley et al., Rev. Sci.
// Instrum. 76, 063112 (2005), Fig. 2 and section IV.)
//
// `incidences` holds the directions in which this light first entered the
// cell; the cell is taken to be aligned to each, as it is for the efficiency
// the user sets. Returning light belongs to whichever of the two lines it
// comes back nearer to. Light going forward again does too, unless it is
// farther from both than half the angle between them: that is a new way in.
// Halfway, where rounding would otherwise choose, light turns by the angle set.
const TIE_DEG = 1e-6;

const signedAngleDeg = (from, to) =>
  Math.atan2(from.x * to.y - from.y * to.x, from.x * to.x + from.y * to.y) * 180 / Math.PI;

function coupledLine(incidences, d, deflectionDeg) {
  let nearest = Infinity, line = null;
  for (const incidence of incidences || []) {
    const returns = incidence.x * d.x + incidence.y * d.y < 0;
    const off = signedAngleDeg(incidence, returns ? { x: -d.x, y: -d.y } : d);
    const fromIncident = Math.abs(off), fromDiffracted = Math.abs(off - deflectionDeg);
    const distance = Math.min(fromIncident, fromDiffracted);
    if (!returns && distance > Math.max(TIE_DEG, Math.abs(deflectionDeg) / 2 - TIE_DEG)) continue;
    if (distance >= nearest - TIE_DEG) continue;
    nearest = distance;
    line = fromDiffracted < fromIncident - TIE_DEG ? 'diffracted' : 'incident';
  }
  return line;
}

export const repeatPassDeflectionDeg = (incidences, d, deflectionDeg) =>
  coupledLine(incidences, d, deflectionDeg) === 'diffracted' ? -deflectionDeg : deflectionDeg;

// The directions to remember after this pass: light already on one of the
// lines the cell couples adds none.
export const rememberIncidence = (incidences, d, deflectionDeg) =>
  coupledLine(incidences, d, deflectionDeg) ? incidences : [...(incidences || []), { x: d.x, y: d.y }];

// How long sound takes to cross the beam, and so how quickly the deflector
// can be pointed somewhere new. In TeO2 slow shear the figure is about
// 1.5 microseconds per millimetre of aperture, which is what holds published
// random-access cycle rates to roughly 40-170 kHz: the same slow sound wave
// that buys the deflection angle is what makes settling slow.
export const AOD_ACCESS_US_PER_MM = 1.5;

export const aodAccessTimeUs = apertureMm =>
  AOD_ACCESS_US_PER_MM * Math.max(0, finite(apertureMm, 10));

// The fastest the beam can be re-pointed before the next step arrives while
// the previous one is still crossing the aperture.
export function aodMaxScanRateKHz(apertureMm) {
  const access = aodAccessTimeUs(apertureMm);
  return access > 0 ? 1e3 / access : Infinity;
}
