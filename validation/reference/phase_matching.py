# SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
# SPDX-License-Identifier: GPL-3.0-or-later
"""Type I phase matching (o + o -> e) in a uniaxial crystal
(docs/physics/phase-matching.md, step P6 of the Physics in 2D track).

Written from the physics, not from the JavaScript, and by other methods:

- The app finds the extraordinary wave with the closed-form root of the index
  surface, and the phase-matching angle in closed form. Here every wave is a
  root of det(N N^T - |N|^2 I + eps) = 0 in three dimensions (uniaxial.py),
  and the phase-matching angle is where a bisection finds no mismatch.
- The mismatch of a plate: the nonlinear polarization of two waves has the sum
  of their wave-vector components along the face, so the generated wave has it
  too, and only the components along the face normal can differ,
  dk = k3n - k1n - k2n. The power made in a length L of undepleted light is
  |integral of exp(-i dk z) dz / L|^2 of what dk = 0 would give; the integral
  is summed here, not replaced by sinc^2.
- Acceptances: the turn of the plate, and the change of wavelength, between
  the two half-power points, bisected on that integral.
- The pulse: the app multiplies the thin crystal's second harmonic by the
  phase-matching curve. Here the undepleted equation is integrated itself,
      E2(W) = exp(i k2(W) L) integral dz integral dw E1(w) E1(W - w) exp(i [k1(w) + k1(W - w) - k2(W)] z),
  with every wave number from the fits at its own frequency, so the spread of
  the fundamental inside the crystal is included, and the app's assumption
  that it does not matter is part of what is tested.

Conventions: the face normal is +x and the face runs along y; the optic axis
lies in the plane at `axisDeg` from the normal towards +y, the light arrives
at `incidenceDeg` from the normal towards +y. Angles in degrees, lengths in
mm, wavelengths (vacuum) in nm.
"""

import cmath
import math

from common import sig
from uniaxial import axis_vector, null_vector, wave_matrix, det3

C_NM_FS = 299.792458
LN2 = math.log(2)

# Tamosauskas et al. 2018 as printed: n^2 = 1 + sum B l^2 / (l^2 - C), l in um.
BBO_O = ((0.90291, 0.003926), (0.83155, 0.018786), (0.76536, 60.01))
BBO_E = ((1.151075, 0.007142), (0.21803, 0.02259), (0.656, 263.0))


def sellmeier(terms, nm):
    l2 = (nm / 1000) ** 2
    return math.sqrt(1 + sum(b * l2 / (l2 - c) for b, c in terms))


def normal_component(nm, nt, axis_deg, polarization):
    """The component along +x of the index vector of the wave (s or p) with
    the component nt along the face: the determinant's root near the
    isotropic value, by bisection between the two principal values. The
    determinant is a product of the two waves' factors, so the
    root is picked by its field."""
    no, ne = sellmeier(BBO_O, nm), sellmeier(BBO_E, nm)
    c = axis_vector(axis_deg)
    f = lambda q: det3(wave_matrix(q, nt, no, ne, c))
    lo = math.sqrt(min(no, ne) ** 2 - nt * nt) - 0.02
    hi = math.sqrt(max(no, ne) ** 2 - nt * nt) + 0.02
    steps = 400
    previous, f_previous = lo, f(lo)
    for i in range(1, steps + 1):
        q = lo + (hi - lo) * i / steps
        fq = f(q)
        if f_previous * fq <= 0:
            a, b, fa = previous, q, f_previous
            for _ in range(80):
                mid = 0.5 * (a + b)
                fm = f(mid)
                if fa * fm <= 0:
                    b = mid
                else:
                    a, fa = mid, fm
            root = 0.5 * (a + b)
            field = null_vector(wave_matrix(root, nt, no, ne, c))
            if (abs(field[2]) > 0.5) == (polarization == "s"):
                return root
        previous, f_previous = q, fq
    raise AssertionError((nm, nt, axis_deg, polarization))


def mismatch(nm1, nm2, axis_deg, inc1_deg, inc2_deg):
    """dk along the face normal, in rad/mm, and the generated wave."""
    nt1, nt2 = math.sin(math.radians(inc1_deg)), math.sin(math.radians(inc2_deg))
    nm3 = 1 / (1 / nm1 + 1 / nm2)
    nt3 = nm3 * (nt1 / nm1 + nt2 / nm2)
    k = lambda q, nm: 2 * math.pi * q / (nm * 1e-6)
    q3 = normal_component(nm3, nt3, axis_deg, "p")
    dk = k(q3, nm3) - k(normal_component(nm1, nt1, axis_deg, "s"), nm1) - k(normal_component(nm2, nt2, axis_deg, "s"), nm2)
    theta = abs(math.degrees(math.atan2(nt3, q3)) - axis_deg)
    return dk, min(theta, 180 - theta)


def built_up(dk, length_mm):
    """|1/L integral exp(-i dk z) dz|^2, by the midpoint rule."""
    n = 4000
    return abs(sum(cmath.exp(-1j * dk * length_mm * (i + 0.5) / n) for i in range(n)) / n) ** 2


def bisect(f, a, b, steps=60):
    fa = f(a)
    assert fa * f(b) < 0, (a, b, fa, f(b))
    for _ in range(steps):
        mid = 0.5 * (a + b)
        fm = f(mid)
        if fa * fm <= 0:
            b = mid
        else:
            a, fa = mid, fm
    return 0.5 * (a + b)


def matching_angle(nm1, nm2):
    return bisect(lambda axis: mismatch(nm1, nm2, axis, 0, 0)[0], 12.0, 60.0)


def half_width(power, start, step):
    """The first half-power point from `start` in steps of `step`."""
    x = start
    while power(x + step) > 0.5:
        x += step
    return bisect(lambda y: power(y) - 0.5, x, x + step, 40)


def wave_number(terms_index, w):
    return terms_index(2 * math.pi * C_NM_FS / w) * w / C_NM_FS * 1e6  # rad/mm


def pulse(nm, tau, axis_deg, length_mm):
    """The energy (relative to perfect phase matching of the whole spectrum)
    and the intensity FWHM of the second harmonic of a transform-limited
    Gaussian pulse of intensity FWHM tau (fs), at normal incidence."""
    w0 = 2 * math.pi * C_NM_FS / nm
    sigma = 2 * math.sqrt(LN2) / tau  # field exp(-(w/sigma)^2 / 2)
    index_o = lambda x: sellmeier(BBO_O, x)

    def index_e(x):
        t = math.radians(axis_deg)
        no, ne = sellmeier(BBO_O, x), sellmeier(BBO_E, x)
        # Checked against the determinant's root at the carrier below.
        return 1 / math.sqrt((math.cos(t) / no) ** 2 + (math.sin(t) / ne) ** 2)

    assert abs(index_e(nm / 2) - normal_component(nm / 2, 0.0, axis_deg, "p")) < 1e-12
    # The sums repeat in time after 2 pi / d_w, which has to hold the pulse.
    period = 8 * tau + 600 * length_mm
    n_w, n_v = 2 * math.ceil(max(80, 9.0 * math.sqrt(2) * sigma * period / (4 * math.pi))) + 1, 61
    d_w = 9.0 * math.sqrt(2) * sigma / (n_w - 1)
    d_v = 9.0 * sigma / math.sqrt(2) / (n_v - 1)
    ws, made, ideal = [], [], []
    for i in range(n_w):
        big = (i - (n_w - 1) / 2) * d_w
        k2 = wave_number(index_e, 2 * w0 + big)
        total = thin = 0j
        for j in range(n_v):
            # The two halves of the pair: big/2 + v and big/2 - v.
            v = (j - (n_v - 1) / 2) * d_v
            a, b = big / 2 + v, big / 2 - v
            weight = math.exp(-(a * a + b * b) / (2 * sigma * sigma))
            x = (wave_number(index_o, w0 + a) + wave_number(index_o, w0 + b) - k2) * length_mm
            # integral over z of exp(i x z / L) / L, about the middle.
            total += weight * cmath.exp(1j * x / 2) * (math.sin(x / 2) / (x / 2) if abs(x) > 1e-9 else 1.0)
            thin += weight
        ws.append(big)
        # Carried to the exit by the harmonic's own wave number.
        made.append(total * cmath.exp(1j * k2 * length_mm))
        ideal.append(thin)
    energy = sum(abs(v) ** 2 for v in made) / sum(abs(v) ** 2 for v in ideal)
    # The pulse leaves delayed by the group delay: search for its peak.
    field = lambda t: abs(sum(v * cmath.exp(-1j * w * t) for v, w in zip(made, ws))) ** 2
    span = 40 * tau + 400 * length_mm
    times = [-span + 2 * span * i / 4000 for i in range(4001)]
    # Remove the mean delay from the phase first, so the window holds it.
    centre = n_w // 2
    # Between neighbours, not across the centre: over 2 d_w the phase of a long
    # delay would wrap.
    around = [cmath.phase(made[centre + i + 1] / made[centre + i]) for i in (-1, 0)]
    turn = around[0] + 2 * math.pi * round((around[1] - around[0]) / (2 * math.pi))
    delay = (turn + around[1]) / 2 / d_w
    shifted = lambda t: field(t + delay)
    reach = 3 * tau + 200 * length_mm
    grid = [shifted(-reach + 2 * reach * i / 600) for i in range(601)]
    top = max(range(601), key=grid.__getitem__)
    lo, hi = -reach + 2 * reach * (top - 1) / 600, -reach + 2 * reach * (top + 1) / 600
    for _ in range(50):
        a, b = lo + (hi - lo) / 3, hi - (hi - lo) / 3
        if shifted(a) < shifted(b):
            lo = a
        else:
            hi = b
    peak_t = 0.5 * (lo + hi)
    half = shifted(peak_t) / 2
    # The outermost half-power points, from the coarse grid inwards.
    first = next(i for i in range(601) if grid[i] >= half)
    last = next(i for i in range(600, -1, -1) if grid[i] >= half)
    at = lambda i: -reach + 2 * reach * i / 600
    left = bisect(lambda t: shifted(t) - half, at(first - 1), at(first), 40)
    right = bisect(lambda t: shifted(t) - half, at(last), at(last + 1), 40)
    return energy, right - left


def cases():
    out = []
    fixed = lambda x, digits=9: round(x, digits)
    for nm1, nm2 in ((800, 800), (1064, 1064), (1550, 1550), (1030, 800), (1300, 600)):
        out.append({
            "name": f"type I phase-matching angle in BBO, {nm1} + {nm2} nm",
            "inputs": {"kind": "angle", "wavelengthNm": nm1, "partnerNm": nm2},
            "expected": {"thetaDeg": sig(matching_angle(nm1, nm2), 9)},
            "tolerance": {"thetaDeg": 1e-7},
        })
    out.append({
        "name": "a vendor's cut for doubling 800 nm in BBO, type I",
        "inputs": {"kind": "angle", "wavelengthNm": 800, "partnerNm": 800},
        "expected": {"thetaDeg": 29.2},
        "tolerance": {"thetaDeg": 3e-3},
        "note": "a crystal supplier's catalogue figure, quoted to three figures",
    })
    for nm1, nm2, axis, inc1, inc2, length in (
            (800, 800, 29.2, 0, 0, 1.0), (800, 800, 29.2, 1.0, 1.0, 1.0), (800, 800, 29.2, -1.0, -1.0, 1.0),
            (800, 800, 27.0, 3.4, 3.4, 0.5), (1064, 1064, -22.8, -2.0, -2.0, 5.0), (820, 820, 29.2, 0, 0, 0.5),
            (1030, 800, 25.9, 0, 0, 1.0), (1030, 800, 25.9, 2.0, -1.0, 1.0), (1030, 800, 24.0, -3.0, -4.0, 0.3)):
        dk, theta = mismatch(nm1, nm2, axis, inc1, inc2)
        out.append({
            "name": f"BBO plate, {nm1} nm at {inc1} deg + {nm2} nm at {inc2} deg, axis {axis} deg, L = {length} mm",
            "inputs": {"kind": "plate", "wavelengthNm": nm1, "partnerNm": nm2, "axisDeg": axis,
                       "incidenceDeg": inc1, "partnerIncidenceDeg": inc2, "lengthMm": length},
            "expected": {"thetaDeg": sig(theta, 9), "mismatchRad": fixed(dk * length), "factor": fixed(built_up(dk, length))},
            "tolerance": {"thetaDeg": 1e-6, "mismatchRad": 1e-6, "factor": 1e-6},
            "absolute": True,
        })
    for nm, length in ((800, 1.0), (1064, 5.0), (800, 0.1)):
        axis = fixed(matching_angle(nm, nm), 10)
        turned = lambda i: built_up(mismatch(nm, nm, axis, i, i)[0], length)
        coloured = lambda x: built_up(mismatch(x, x, axis, 0, 0)[0], length)
        out.append({
            "name": f"acceptance of {length} mm of BBO doubling {nm} nm",
            "inputs": {"kind": "acceptance", "wavelengthNm": nm, "lengthMm": length},
            "expected": {"turnDeg": sig(half_width(turned, 0.0, 0.02) - half_width(turned, 0.0, -0.02), 7),
                         "bandNm": sig(half_width(coloured, nm, 0.5) - half_width(coloured, nm, -0.5), 7)},
            "tolerance": {"turnDeg": 1e-5, "bandNm": 1e-5},
            "note": "full widths between the half-power points: turning the plate, and tuning the fundamental",
        })
    for nm, tau, axis, length in ((800, 100.0, 29.21, 0.1), (800, 100.0, 29.21, 1.0), (800, 50.0, 29.21, 2.0),
                                  (800, 100.0, 29.6, 0.5), (1064, 200.0, 22.83, 5.0), (800, 30.0, 29.21, 0.1), (800, 30.0, 29.21, 1.0),
                                  (800, 30.0, 29.2, 5.0), (1550, 30.0, 20.0, 5.0), (1550, 50.0, 20.0, 5.0)):
        # The three cases past the model's range, kept to say how far off it is there.
        beyond = tau <= 50.0 and length == 5.0
        energy, made = pulse(nm, tau, axis, length)
        out.append({
            "name": f"second harmonic of a {tau:g} fs pulse at {nm} nm behind {length} mm of BBO cut at {axis} deg",
            "inputs": {"kind": "pulse", "wavelengthNm": nm, "pulseFs": tau, "axisDeg": axis, "lengthMm": length},
            "expected": {"energyFactor": sig(energy, 6), "durationFs": sig(made, 6)},
            "tolerance": {"energyFactor": 0.2 if beyond else 2e-2, "durationFs": 0.2 if beyond else 2e-2},
            "note": "the undepleted equation integrated with the fits' full dispersion; the app filters the thin crystal's harmonic, whose spectrum it takes as Gaussian in wavelength"
                    + ("; cut 0.4 deg off, only the edge of the spectrum converts, and that convention alone moves the energy by 0.7 % (with a spectrum Gaussian in frequency the two agree to 0.4 %)" if axis == 29.6 else "")
                    + ("; PAST THE MODEL'S RANGE: 50 fs or less in 5 mm, where the dispersion the app leaves out counts. The case records the error, up to 18 %, and does not vouch for the number" if beyond else ""),
        })
    return out


MODEL = {
    "id": "phase-matching",
    "title": "Type I phase matching in BBO: angle, conversion factor, acceptances and the harmonic's pulse",
    "app": "sketch/js/phase-matching.js: phaseMatchingAngle, plateMismatch, phaseMatchingFactor, phaseMatchingAcceptance; sketch/js/raytrace.js: the crystal with a material, traced (the harmonic's power and duration)",
    "reference": "Waves as roots of the three-dimensional determinant; the phase-matching angle by bisection; the build-up along the crystal summed; the pulse from the undepleted wave equation integrated over the pair of frequencies with every wave number at its own frequency",
    "citations": [
        "R. W. Boyd, Nonlinear Optics, 4th ed. (Academic Press, 2020), chapter 2",
        "V. G. Dmitriev, G. G. Gurzadyan and D. N. Nikogosyan, Handbook of Nonlinear Optical Crystals, 3rd ed. (Springer, 1999)",
        "G. Tamosauskas et al., Opt. Mater. Express 8, 1410 (2018), doi:10.1364/OME.8.001410 (BBO)",
        "A. M. Weiner, 'Effect of group velocity mismatch on the measurement of ultrashort optical pulses via second harmonic generation,' IEEE J. Quantum Electron. 19, 1276 (1983)",
    ],
    "fidelity": "computed",
    "scope": "Two ordinary plane waves making an extraordinary one in BBO, optic axis in the drawing plane, undepleted: the phase-matching angle; the mismatch and the relative conversion factor of a plate at any incidence, also of two beams at different angles; the full widths at half maximum in incidence and in wavelength; and the power and duration of the second harmonic of a transform-limited Gaussian pulse, traced by the app.",
    "outside_scope": "The absolute efficiency (authored in the app, decision 8 of issue #313); type II and quasi phase matching; depletion; walk-off, and focusing, which the app applies ray by ray; 30 fs pulses in more than about 2 mm; the bandwidth of a two-beam sum frequency, whose factor is taken at the two centre wavelengths; temperature; the azimuth about the optic axis.",
    "provenance": "The principal indices are the published fit as printed. The vendor's cut is the 29.2 deg of Apel Laser's BBO brochure (type I, second harmonic of 800 nm).",
    "domain": "Fundamentals of 600-1550 nm, plates of 0.1-5 mm, incidences up to 4 deg, pulses of 30-200 fs, and three cases of 30 and 50 fs in 5 mm that lie past the range the app states.",
    "convergence": "Roots by bisection to machine precision; the build-up by the midpoint rule on 4000 steps (error below 1e-7); the pulse on at least 161 x 61 frequencies over 9 standard deviations, more where the pulse is long.",
    "tolerance_rationale": "1e-7 and 1e-6 where both sides are converged algebra; 1e-5 for the bisected widths; 0.3 % for the angle quoted to three figures; 2 % for the traced pulse, which covers the approximations the app makes (neither pulse disperses inside the crystal, and the harmonic's spectrum is Gaussian in wavelength rather than in frequency); 20 % for the three cases past its range, which only record how far off it is.",
}
