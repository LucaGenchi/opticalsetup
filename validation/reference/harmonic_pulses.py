# SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
# SPDX-License-Identifier: GPL-3.0-or-later
"""Harmonics of an ultrashort pulse (docs/physics/harmonic-pulses.md).

A thin crystal that phase-matches the whole spectrum, at low conversion,
radiates a field proportional to the n-th power of the fundamental's. Nothing
of the closed forms the app uses is assumed here: the fundamental's field is
built in time as a sum over its spectrum with its quadratic phase, raised to
the n-th power sample by sample, and

- its intensity FWHM is read by bisection on that sum;
- its frequency FWHM by transforming the raised field back;
- its duration after more dispersion by giving the raised field's own
  spectrum that quadratic phase and transforming again.

So that a chirp phi_2 on the fundamental becomes phi_2 / n on the harmonic,
and the ratios of a sech^2 pulse, are results, not inputs.

Units: fs, fs^2, rad/fs. Pulses are centred at t = 0.
"""

import cmath
import math

from common import sig

LN2 = math.log(2)
C = 299.792458  # nm / fs


def grid(half, n):
    step = 2 * half / n
    return [-half + step * (i + 0.5) for i in range(n)], step


def synthesise(ws, amps, dw, gdd):
    """The field at any time from its spectral amplitudes and phase gdd w^2/2."""
    terms = [(w, a * cmath.exp(0.5j * gdd * w * w) * dw) for w, a in zip(ws, amps) if abs(a) > 0]
    return lambda t: sum(a * cmath.exp(-1j * w * t) for w, a in terms)


def fwhm(f, start, step):
    """FWHM of a single-peaked f >= 0 about 0, by walking out and bisecting."""
    half = f(0.0) / 2
    out = []
    for side in (1, -1):
        a = 0.0
        b = side * step
        while f(b) >= half:
            a, b = b, b + side * step
        for _ in range(60):
            mid = (a + b) / 2
            if f(mid) >= half:
                a = mid
            else:
                b = mid
        out.append((a + b) / 2)
    return out[0] - out[1]


def spectrum(shape, tau):
    """Spectral amplitudes of a transform-limited pulse of intensity FWHM tau."""
    if shape == "gauss":
        rate = 4 * LN2 / tau  # intensity FWHM in rad/fs
        ws, dw = grid(4.0 * rate, 450)
        return ws, [math.exp(-2 * LN2 * (w / rate) ** 2) for w in ws], dw
    width = tau / (2 * math.acosh(math.sqrt(2)))
    ws, dw = grid(22 / width / (math.pi / 2), 700)
    return ws, [1 / math.cosh(math.pi * w * width / 2) for w in ws], dw


def box(center, bandwidth, lo, hi):
    """A Gaussian spectrum in wavelength cut to [lo, hi] nm, as amplitudes in
    angular frequency about the box's middle."""
    w0 = math.pi * C * (1 / lo + 1 / hi)
    ws, dw = grid(math.pi * C * (1 / lo - 1 / hi), 400)
    amps = []
    for w in ws:
        nm = 2 * math.pi * C / (w0 + w)
        amps.append(nm * math.exp(-2 * LN2 * ((nm - center) / bandwidth) ** 2))
    return ws, amps, dw


def harmonic(ws, amps, dw, gdd, order, extra, tau, span=3.6):
    field = synthesise(ws, amps, dw, gdd)
    made = fwhm(lambda t: abs(field(t)) ** (2 * order), 0, tau / 7)
    # The raised field on a time grid that holds it, and its spectrum.
    ts, dt = grid(span * made, int(180 * span))
    raised = [field(t) ** order for t in ts]
    peak = max(abs(v) for v in raised)
    raised = [v / peak for v in raised]

    def spectral(w):
        return sum(v * cmath.exp(1j * w * t) for v, t in zip(raised, ts)) * dt

    rate = 1.2 / tau * math.sqrt(order)
    width = fwhm(lambda w: abs(spectral(w)) ** 2, 0, rate / 5)
    if extra is None:
        return made, width, None
    out_ws, out_dw = grid(3.0 * width, 300)
    out = [spectral(w) for w in out_ws]
    later = synthesise(out_ws, out, out_dw, extra)
    return made, width, fwhm(lambda t: abs(later(t)) ** 2, 0, made / 7)


def cases():
    out = []
    for order in (2, 3):
        for tau, gdd, extra in ((30.0, 0.0, 1612.9), (30.0, 447.4, 1612.9), (100.0, -9000.0, 3000.0)):
            made, width, later = harmonic(*spectrum("gauss", tau), gdd, order, extra, tau)
            out.append({
                "name": f"harmonic {order} of a Gaussian pulse, {tau:g} fs limit, GDD {gdd:g} fs^2, then {extra:g} fs^2",
                "inputs": {"kind": "pulse", "shape": "gauss", "order": order, "limitFs": tau, "gddFs2": gdd, "extraFs2": extra, "wavelengthNm": 1064},
                "expected": {"durationFs": sig(made, 7), "widthRadPerFs": sig(width, 6), "laterFs": sig(later, 6)},
                "tolerance": {"durationFs": 1e-6, "widthRadPerFs": 2e-4, "laterFs": 1e-3},
                "note": "the raised field transformed numerically; the app uses tau/sqrt(n), sqrt(n) dnu and GDD/n",
            })
        made, width, _ = harmonic(*spectrum("sech2", 100.0), 0.0, order, None, 100.0, span=8)  # exponential tails
        out.append({
            "name": f"harmonic {order} of a transform-limited 100 fs sech^2 pulse",
            "inputs": {"kind": "pulse", "shape": "sech2", "order": order, "limitFs": 100.0, "gddFs2": 0.0, "extraFs2": None, "wavelengthNm": 1064},
            "expected": {"durationFs": sig(made, 7), "widthRadPerFs": sig(width, 6)},
            "tolerance": {"durationFs": 1e-6, "widthRadPerFs": 2e-4},
        })
        # Doubled (tripled) again: the harmonic of order n^2 of the same pulse.
        made, width, _ = harmonic(*spectrum("sech2", 100.0), 0.0, order * order, None, 100.0, span=8)
        out.append({
            "name": f"harmonic {order} of harmonic {order} of a transform-limited 100 fs sech^2 pulse",
            "inputs": {"kind": "cascade", "order": order, "limitFs": 100.0, "wavelengthNm": 1064},
            "expected": {"durationFs": sig(made, 7), "widthRadPerFs": sig(width, 6)},
            "tolerance": {"durationFs": 1e-6, "widthRadPerFs": 2e-4},
        })
        for lo, hi, gdd in ((796.0, 804.0, 0.0), (785.0, 806.0, 2500.0)):
            ws, amps, dw = box(800.0, 60.0, lo, hi)
            field = synthesise(ws, amps, dw, gdd)
            made = fwhm(lambda t: abs(field(t)) ** (2 * order), 0, 5.0)
            out.append({
                "name": f"harmonic {order} of a 60 nm wide pulse at 800 nm cut to {lo:g}-{hi:g} nm, GDD {gdd:g} fs^2",
                "inputs": {"kind": "filtered", "order": order, "centerNm": 800, "bandwidthNm": 60, "loNm": lo, "hiNm": hi, "gddFs2": gdd},
                "expected": {"durationFs": sig(made, 6)},
                "tolerance": {"durationFs": 2e-3},
                "note": "the phase is taken about the middle of the box; the app takes it about the spectrum's centroid, which only delays a quadratic phase",
            })
    return out


MODEL = {
    "id": "harmonic-pulses",
    "title": "Second and third harmonic of a pulse: duration, bandwidth and chirp",
    "app": "sketch/js/parametric.js: harmonicPulse; sketch/js/glass.js: pulseDurationAfterDispersion, filteredPulseDuration (order 2 and 3)",
    "reference": "The fundamental's field synthesised from its spectrum and quadratic phase, raised to the n-th power, its FWHM found by bisection, transformed back for its bandwidth and once more for its duration after added dispersion",
    "citations": [
        "R. W. Boyd, Nonlinear Optics, 4th ed. (Academic Press, 2020)",
    ],
    "fidelity": "computed",
    "scope": "Undepleted harmonic generation in a crystal thin enough to phase-match the whole spectrum: duration at the crystal, frequency width, and duration after further dispersion, for Gaussian pulses with any quadratic phase; duration and width for transform-limited sech^2 pulses; duration at the crystal for a filtered Gaussian spectrum with a quadratic phase.",
    "outside_scope": "Group-velocity mismatch and phase-matching bandwidth (a long crystal narrows the harmonic and lengthens it), depletion, self-phase modulation, spatial averaging, higher-order phase. The app declines a dispersed sech^2 pulse's harmonic, a filtered pulse's harmonic after dispersion, and light whose colours are apart at the crystal.",
    "provenance": "Written from E_n proportional to E^n; no closed-form width is used.",
    "domain": "Orders 2 and 3; Gaussian limits 30 and 100 fs with GDD up to 9000 fs^2; a 100 fs sech^2 pulse, once and twice; two filtered 60 nm spectra at 800 nm.",
    "convergence": "Sums over 360-700 spectral and 640 time samples of smooth or compact functions; doubling them moves the durations by less than 1e-7 (Gaussian, sech^2) and 1e-5 (box).",
    "tolerance_rationale": "1e-6 where the reference is converged and the app closed-form; 2e-4 and 1e-3 for the widths and later durations, set by the finite time window of the raised field; 2e-3 for the filtered spectra, set by the app's transform grid.",
}
