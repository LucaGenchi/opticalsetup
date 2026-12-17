# SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
# SPDX-License-Identifier: GPL-3.0-or-later
"""Refraction into a uniaxial crystal and the beam displacer
(docs/physics/uniaxial.md, step P3 of the Physics in 2D track).

Written from the physics, not from the JavaScript, and by another method:

- The app solves the extraordinary index surface of the drawing plane in
  closed form. Here the plane wave is solved in three dimensions from
  Maxwell's equations: for an index vector N = (q, N_t, 0), with the face
  normal along x and the face along y, a field E exists when
  det(N N^T - |N|^2 I + eps) = 0, eps = n_o^2 I + (n_e^2 - n_o^2) c c^T for
  an optic axis c (unit 3-vector). The roots q are found by scanning the
  determinant for sign changes and bisecting; E is the null vector of the
  matrix (a cross product of two of its rows), H is proportional to N x E,
  and the energy flows along S = E x H. Which root is the transmitted wave
  is decided by S pointing into the crystal; which is ordinary and which
  extraordinary by E (out of the plane, s, or in it, p). No index surface,
  no walk-off formula and no root formula is used.
- An analytic limit: the largest walk-off of a uniaxial crystal,
  tan rho_max = |n_o^2 - n_e^2| / (2 n_o n_e), reached for a wave normal at
  tan theta = n_e / n_o to the axis, which follows from the walk-off
  formula of Dmitriev, Gurzadyan and Nikogosyan (Handbook of Nonlinear
  Optical Crystals, 3rd ed., Springer 1999) by setting its derivative to
  zero, compared with the solver at that angle.
- The displacer: a block of length L with parallel faces, light entering at
  angle i. The ordinary and the extraordinary rays start at the same point
  and run along their energy directions to the far face; both leave parallel
  to the incident light (the face conserves the tangential index), so the
  separation across the beam is |y_e - y_o| cos i with y = L tan(ray angle).
  The principal indices are Ghosh's (calcite) and Lomheim and DeShazer's
  (YVO4) fits as printed, evaluated in crystal_catalogue.py.

Conventions: the drawing plane is x-y, s is along z. A walk-off is reported
as the signed angle from the wave normal to the energy direction, positive
when the energy direction lies further from the optic axis than the wave
normal.

Tolerances: 1e-7, set by storing nine significant figures so the expected
file is the same on every platform; the solver and the app's closed form
agree to about 1e-11 (the bisection converges to 1e-15 in q).
"""

import math

from common import sig
from crystal_catalogue import ghosh, lomheim


def stable(x):
    """Nine significant figures, and an exact zero for what is zero to
    round-off: the regenerated file must be the same on every platform, and
    CI's (Linux, Python 3.11) differed from macOS's at eleven figures."""
    return 0.0 if abs(x) < 1e-12 else sig(x, 9)


def det3(m):
    return (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
            - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
            + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))


def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def norm(v):
    return math.sqrt(sum(x * x for x in v))


def wave_matrix(q, nt, no, ne, c):
    N = [q, nt, 0.0]
    n2 = q * q + nt * nt
    m = [[N[i] * N[j] - (n2 if i == j else 0.0) + no * no * (1.0 if i == j else 0.0)
          + (ne * ne - no * no) * c[i] * c[j] for j in range(3)] for i in range(3)]
    return m


def null_vector(m):
    best = None
    for i, j in ((0, 1), (0, 2), (1, 2)):
        v = cross(m[i], m[j])
        if best is None or norm(v) > norm(best):
            best = v
    length = norm(best)
    return [x / length for x in best] if length > 0 else None


def roots(nt, no, ne, c):
    f = lambda q: det3(wave_matrix(q, nt, no, ne, c))
    found = []
    steps = 6000
    lo, hi = -3.0, 3.0
    prev_q, prev_f = lo, f(lo)
    for k in range(1, steps + 1):
        q = lo + (hi - lo) * k / steps
        fq = f(q)
        if prev_f == 0.0:
            found.append(prev_q)
        elif prev_f * fq < 0:
            a, b, fa = prev_q, q, prev_f
            for _ in range(200):
                mid = 0.5 * (a + b)
                fm = f(mid)
                if fa * fm <= 0:
                    b = mid
                else:
                    a, fa = mid, fm
            found.append(0.5 * (a + b))
        prev_q, prev_f = q, fq
    return found


def waves(nt, no, ne, c):
    """Every plane wave with tangential index nt: (q, kind, S, N)."""
    out = []
    for q in roots(nt, no, ne, c):
        N = [q, nt, 0.0]
        E = null_vector(wave_matrix(q, nt, no, ne, c))
        H = cross(N, E)
        S = cross(E, H)
        s_len = norm(S)
        S = [x / s_len for x in S]
        kind = "s" if abs(E[2]) > 0.5 else "p"
        out.append((q, kind, S, N))
    return out


def axis_vector(axis):
    if axis == "perpendicular":
        return [0.0, 0.0, 1.0]
    a = math.radians(axis)
    return [math.cos(a), math.sin(a), 0.0]


def transmitted(no, ne, axis, incidence_deg, polarization):
    """The wave of the given polarization (s or p) that carries energy into
    the crystal (+x) for light arriving from air at incidence_deg."""
    nt = math.sin(math.radians(incidence_deg))
    c = axis_vector(axis)
    found = [w for w in waves(nt, no, ne, c) if w[1] == polarization and w[2][0] > 0]
    assert len(found) == 1, (no, ne, axis, incidence_deg, polarization, found)
    q, kind, S, N = found[0]
    index = norm(N)
    ray_deg = math.degrees(math.atan2(S[1], S[0]))
    normal_deg = math.degrees(math.atan2(N[1], N[0]))
    return {"rayDeg": ray_deg, "waveNormalDeg": normal_deg, "index": index}


def signed_walkoff(no, ne, theta_deg):
    """Walk-off at a wave normal theta_deg from the axis, from the solver: the
    axis is placed at theta_deg from the face normal and the wave travels
    along the normal (normal incidence)."""
    c = axis_vector(theta_deg)
    found = [w for w in waves(0.0, no, ne, c) if w[1] == "p" and w[2][0] > 0]
    q, kind, S, N = found[0]
    ray = math.atan2(S[1], S[0])  # from the wave normal (+x)
    # Positive when S lies further from the axis than k: the axis is at
    # +theta, so moving away from it is moving to negative angles.
    return -math.degrees(ray) if theta_deg >= 0 else math.degrees(ray)


def separation(no, ne, axis, incidence_deg, length_mm):
    o = transmitted(no, ne, axis, incidence_deg, "s" if axis != "perpendicular" else "p")
    e = transmitted(no, ne, axis, incidence_deg, "p" if axis != "perpendicular" else "s")
    y_o = length_mm * math.tan(math.radians(o["rayDeg"]))
    y_e = length_mm * math.tan(math.radians(e["rayDeg"]))
    return abs(y_e - y_o) * math.cos(math.radians(incidence_deg))


# ---------------------------------------------------------------------------
# Dispersion and the Gaussian beam (the follow-up to P3).
#
# A plate of thickness d (along the face normal x) carries, for light from
# air at a fixed tangential index N_t = sin i, the plane wave whose normal
# component q(omega) is the solver's root at that frequency, with the
# principal indices at that frequency. Along the central ray (energy
# direction at lambda_0, d tan(beta) across the face) its spectral phase is
# psi(omega) = (omega/c) (N_t d tan(beta) + q(omega) d); the group delay and
# the GDD are its first two derivatives, taken here by central differences in
# omega with Richardson extrapolation.
#
# A paraxial Gaussian beam's spread in the plane is set by the second
# derivative of q with respect to N_t: over a normal depth z the beam's
# parameter in face coordinates (air units) grows by -q'' z, as it grows by z
# over z of air at normal incidence. Measured across the energy direction its
# width is the face-coordinate width times cos(beta). Here q'' comes from the
# solver's roots by central differences in N_t with Richardson extrapolation.

C_MM_PER_FS = 2.99792458e-4


def indices_at(material, nm):
    um = nm / 1000
    if material == "calcite":
        return ghosh(("calcite", "ordinary"), um), ghosh(("calcite", "extraordinary"), um)
    return lomheim("ordinary", um), lomheim("extraordinary", um)


def root_q(nt, no, ne, axis, polarization):
    c = axis_vector(axis)
    found = [w for w in waves(nt, no, ne, c) if w[1] == polarization and w[2][0] > 0]
    assert len(found) == 1, (nt, no, ne, axis, polarization, found)
    q, kind, S, N = found[0]
    return q, S


def richardson(f, x, h, order):
    """Central-difference derivative (order 1 or 2) with one Richardson step."""
    def d(step):
        if order == 1:
            return (f(x + step) - f(x - step)) / (2 * step)
        return (f(x + step) - 2 * f(x) + f(x - step)) / (step * step)
    return (4 * d(h / 2) - d(h)) / 3


def plate_dispersion(material, nm, axis, incidence_deg, polarization, length_mm):
    nt = round(math.sin(math.radians(incidence_deg)), 12)
    no0, ne0 = indices_at(material, nm)
    q0, S = root_q(nt, no0, ne0, axis, polarization)
    across = length_mm * S[1] / S[0]

    def psi(w):
        lam = 2 * math.pi * 299.792458 / w
        no, ne = indices_at(material, lam)
        q, _ = root_q(nt, no, ne, axis, polarization)
        return w / C_MM_PER_FS * (nt * across + q * length_mm)

    w0 = 2 * math.pi * 299.792458 / nm
    h = 2e-3 * w0
    return richardson(psi, w0, h, 1), richardson(psi, w0, h, 2)


def plate_beam(material, nm, axis, incidence_deg, polarization, length_mm, waist_um, gap_mm, depth_mm):
    """Equivalent air length of the plate along the beam, and the beam radius
    (1/e^2, um) across the energy direction at a normal depth inside, for a
    waist waist_um at gap_mm (along the beam) before the entrance face."""
    nt = round(math.sin(math.radians(incidence_deg)), 12)
    no, ne = indices_at(material, nm)
    _, S = root_q(nt, no, ne, axis, polarization)
    q2 = richardson(lambda x: root_q(x, no, ne, axis, polarization)[0], nt, 2e-2, 2)
    cos_i = math.cos(math.radians(incidence_deg))
    equivalent = -q2 * length_mm * cos_i * cos_i
    lam = nm * 1e-6
    z_r = math.pi * (waist_um * 1e-3) ** 2 / lam
    q_face = complex(gap_mm, z_r) / (cos_i * cos_i) + (-q2) * depth_mm
    w_face = math.sqrt(-lam / (math.pi * (1 / q_face).imag))
    cos_beta = S[0]
    return equivalent, w_face * cos_beta * 1000


def cases():
    out = []
    # Inputs derived through library functions (pow, atan) are rounded to
    # fixed decimals, so the inputs written to the expected file are the
    # same on every platform (CI's last bit of atan differed from macOS's).
    fixed = lambda x: round(x, 12)
    calcite633 = (fixed(ghosh(("calcite", "ordinary"), 0.6328)), fixed(ghosh(("calcite", "extraordinary"), 0.6328)))
    calcite1064 = (fixed(ghosh(("calcite", "ordinary"), 1.064)), fixed(ghosh(("calcite", "extraordinary"), 1.064)))
    yvo1064 = (fixed(lomheim("ordinary", 1.064)), fixed(lomheim("extraordinary", 1.064)))
    # Refraction from air: every wave's energy direction, wave normal and index.
    for label, (no, ne) in (("calcite 632.8 nm", calcite633), ("YVO4 1064 nm", yvo1064), ("custom 1.6/1.9", (1.6, 1.9))):
        for axis in (45, -30, 80, "perpendicular"):
            for incidence in (0, 20, -35):
                for pol in ("s", "p"):
                    r = transmitted(no, ne, axis, incidence, pol)
                    out.append({
                        "name": f"{label}, axis {axis}{'' if axis == 'perpendicular' else ' deg'}, incidence {incidence} deg, {pol} wave",
                        "inputs": {"kind": "refraction", "no": no, "ne": ne, "axis": axis, "incidenceDeg": incidence, "polarization": pol},
                        "expected": {"rayDeg": stable(r["rayDeg"]), "waveNormalDeg": stable(r["waveNormalDeg"]), "index": stable(r["index"])},
                        "tolerance": {"rayDeg": 1e-7, "waveNormalDeg": 1e-7, "index": 1e-7},
                        "absolute": True,
                    })
    # The analytic maximum against the solver.
    for label, (no, ne) in (("calcite 632.8 nm", calcite633), ("YVO4 1064 nm", yvo1064)):
        theta = fixed(math.degrees(math.atan(ne / no)))
        rho_max = math.degrees(math.atan(abs(no * no - ne * ne) / (2 * no * ne))) * (1 if no > ne else -1)
        solved = signed_walkoff(no, ne, theta)
        # theta is rounded to 1e-12 degrees; at the maximum rho is flat in theta.
        assert abs(solved - rho_max) < 1e-9, (solved, rho_max)
        out.append({
            "name": f"{label}: largest walk-off, at tan theta = n_e/n_o",
            "inputs": {"kind": "walkoff", "no": no, "ne": ne, "thetaDeg": theta},
            "expected": {"rhoDeg": stable(rho_max)},
            "tolerance": {"rhoDeg": 1e-7},
            "absolute": True,
            "note": "tan rho_max = |n_o^2 - n_e^2| / (2 n_o n_e); positive: energy further from the axis",
        })
    for label, (no, ne), theta in (("calcite 632.8 nm", calcite633, 45.0), ("calcite 1064 nm", calcite1064, 45.0),
                                   ("YVO4 1064 nm", yvo1064, 45.0), ("calcite 632.8 nm", calcite633, 20.0)):
        out.append({
            "name": f"{label}: walk-off at theta = {theta} deg",
            "inputs": {"kind": "walkoff", "no": no, "ne": ne, "thetaDeg": theta},
            "expected": {"rhoDeg": stable(signed_walkoff(no, ne, theta))},
            "tolerance": {"rhoDeg": 1e-7},
            "absolute": True,
        })
    # The beam displacer, traced by the app: the separation of its two outputs.
    for material, nm, axis, incidence, length in (("calcite", 632.8, 45, 0, 11), ("calcite", 1064, 45, 0, 25),
                                                  ("yvo4", 1064, 45, 0, 11), ("calcite", 632.8, 45, 10, 11),
                                                  ("calcite", 632.8, -40, -15, 20), ("calcite", 632.8, "perpendicular", 10, 11)):
        um = nm / 1000
        if material == "calcite":
            no, ne = ghosh(("calcite", "ordinary"), um), ghosh(("calcite", "extraordinary"), um)
        else:
            no, ne = lomheim("ordinary", um), lomheim("extraordinary", um)
        out.append({
            "name": f"beam displacer, {material}, {nm} nm, axis {axis}{'' if axis == 'perpendicular' else ' deg'} to the face normal, incidence {incidence} deg, L = {length} mm",
            "inputs": {"kind": "displacer", "material": material, "wavelengthNm": nm, "axis": axis, "incidenceDeg": incidence, "lengthMm": length},
            "expected": {"separationMm": stable(separation(no, ne, axis, incidence, length))},
            "tolerance": {"separationMm": 1e-7},
            "absolute": True,
            "note": "the two outputs leave parallel; separation measured across them",
        })
    # Dispersion of the plate: the group delay and GDD at lambda_0, through
    # the app's kernel on the same geometry, and the GDD a traced pulse
    # carries out of a displacer.
    for material, nm, axis, inc, pol in (("calcite", 800, 45, 0, "p"), ("calcite", 800, 45, 0, "s"), ("calcite", 800, 45, 20, "p"),
                                          ("calcite", 800, -30, -25, "p"), ("calcite", 1030, 45, 10, "s"), ("yvo4", 1064, 45, 15, "p"),
                                          ("calcite", 800, "perpendicular", 20, "s"), ("calcite", 800, "perpendicular", 20, "p")):
        delay, gdd = plate_dispersion(material, nm, axis, inc, pol, 10.0)
        out.append({
            "name": f"dispersion of a 10 mm {material} plate, {nm} nm, axis {axis}{'' if axis == 'perpendicular' else ' deg'}, incidence {inc} deg, {pol} wave",
            "inputs": {"kind": "dispersion", "material": material, "wavelengthNm": nm, "axis": axis, "incidenceDeg": inc, "polarization": pol, "lengthMm": 10.0},
            "expected": {"delayFs": sig(delay, 7), "gddFs2": sig(gdd, 7)},
            "tolerance": {"delayFs": 1e-6, "gddFs2": 1e-5},
            "note": "psi = (omega/c)(N_t d tan(beta) + q(omega) d), q the 3D solver's root at each frequency; derivatives by Richardson-extrapolated central differences",
        })
    for inc, pol in ((0, "p"), (20, "p"), (0, "s")):
        delay, gdd = plate_dispersion("calcite", 800, 45, inc, pol, 10.0)
        out.append({
            "name": f"traced: GDD of an 800 nm pulse out of a 10 mm calcite displacer, axis 45 deg, incidence {inc} deg, {pol} wave",
            "inputs": {"kind": "tracedGdd", "material": "calcite", "wavelengthNm": 800, "axis": 45, "incidenceDeg": inc, "polarization": pol, "lengthMm": 10.0},
            "expected": {"gddFs2": sig(gdd, 7)},
            "tolerance": {"gddFs2": 1e-5},
        })
    # The Gaussian beam: the plate's equivalent air length and the radius
    # inside, traced by the app.
    for material, nm, axis, inc, pol in (("calcite", 632.8, 45, 0, "p"), ("calcite", 632.8, 45, 0, "s"), ("calcite", 632.8, 45, 20, "p"),
                                          ("calcite", 632.8, -30, -15, "p"), ("yvo4", 1064, 45, 10, "p"), ("calcite", 632.8, "perpendicular", 20, "s")):
        equivalent, radius = plate_beam(material, nm, axis, inc, pol, 40.0, 100.0, 3.0, 20.0)
        out.append({
            "name": f"Gaussian beam through a 40 mm {material} plate, {nm} nm, axis {axis}{'' if axis == 'perpendicular' else ' deg'}, incidence {inc} deg, {pol} wave",
            "inputs": {"kind": "beam", "material": material, "wavelengthNm": nm, "axis": axis, "incidenceDeg": inc, "polarization": pol,
                       "lengthMm": 40.0, "waistUm": 100.0, "gapMm": 3.0, "depthMm": 20.0},
            "expected": {"equivalentAirMm": sig(equivalent, 7), "insideRadiusUm": sig(radius, 7)},
            "tolerance": {"equivalentAirMm": 1e-5, "insideRadiusUm": 1e-5},
            "note": "the beam parameter grows by -q'' z in face coordinates (q'' from the 3D solver's roots); the radius is taken across the energy direction",
        })
    return out


MODEL = {
    "id": "uniaxial",
    "title": "Uniaxial crystal refraction, walk-off, dispersion and the Gaussian beam through the beam displacer",
    "app": "sketch/js/uniaxial.js: enterCrystal, walkoffAngle, crystalStretchDispersion, beamIndex; sketch/js/raytrace.js: the 'uniaxial' surfaces of the beam displacer, traced (the outputs' separation and GDD, the Gaussian beam past and inside it)",
    "reference": "Plane waves solved in three dimensions from det(N N^T - |N|^2 I + eps) = 0 by scanning and bisection; energy direction S = E x H from the null-vector field; the analytic largest walk-off",
    "citations": [
        "J. Lekner, 'Reflection and refraction by uniaxial crystals,' J. Phys.: Condens. Matter 3, 6121-6133 (1991)",
        "V. G. Dmitriev, G. G. Gurzadyan and D. N. Nikogosyan, Handbook of Nonlinear Optical Crystals, 3rd ed. (Springer, 1999)",
        "M. Born and E. Wolf, Principles of Optics, 7th ed. (Cambridge University Press, 1999), chapter 15",
        "G. Ghosh, Opt. Commun. 163, 95-102 (1999) (calcite); T. S. Lomheim and L. G. DeShazer, J. Appl. Phys. 49, 5517 (1978) (YVO4)",
    ],
    "fidelity": "computed",
    "scope": "Refraction from air into a uniaxial crystal whose optic axis lies in the drawing plane or perpendicular to it: the energy direction, wave normal and index of the ordinary and the extraordinary wave; the walk-off angle; the separation of a beam displacer's two outputs at normal and oblique incidence, traced by the app; the group delay and GDD of a plate for each wave from the plane wave's spectral phase, and the GDD a traced pulse carries out of a displacer; the paraxial Gaussian beam in the drawing plane past a plate (its equivalent air length) and inside it (its radius across the energy direction), traced by the app.",
    "outside_scope": "Optic axes in other orientations; the Fresnel coefficients of an anisotropic face (the app applies the element's per-surface transmission); absorption; the relative phase of the two outputs, which the app treats as mutually incoherent (decision 6 of issue #313); the beam's spread out of the drawing plane (step G3); dispersion from a dispersive medium touching the entrance face.",
    "provenance": "The principal indices are the published fits as printed (crystal_catalogue.py); the waves are solved here from Maxwell's equations without the index-surface formulas the app uses.",
    "domain": "Three crystals (calcite 632.8 nm, YVO4 1064 nm, a custom positive one) x four axes x three incidences x two waves; six walk-off cases; six traced displacers; eight plate dispersions and three traced GDDs (calcite 800 and 1030 nm, YVO4 1064 nm, both orientations, incidences up to 25 deg); six traced Gaussian beams (40 mm plates, 100 um waist).",
    "convergence": "Bisection to machine precision on a 6000-step scan of q in [-3, 3]; each wave is a simple root. Frequency and tangential-index derivatives: central differences (steps 2e-3 omega and 2e-2) with one Richardson step.",
    "tolerance_rationale": "1e-7 (degrees, index, mm): both sides agree to about 1e-11, but the expected values are stored to nine significant figures so that the file regenerates identically on every platform (CI and macOS differed at eleven), and nine figures of a value up to 35 resolve 5e-8. Dispersion and beam cases: relative 1e-6 (group delay) and 1e-5 (GDD, beam), stored to seven figures; the Richardson-extrapolated differences converge to about 1e-9.",
}
