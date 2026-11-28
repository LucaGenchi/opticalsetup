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
    return out


MODEL = {
    "id": "uniaxial",
    "title": "Uniaxial crystal refraction, walk-off and the beam displacer",
    "app": "sketch/js/uniaxial.js: enterCrystal, walkoffAngle; sketch/js/raytrace.js: the 'uniaxial' surfaces of the beam displacer, traced",
    "reference": "Plane waves solved in three dimensions from det(N N^T - |N|^2 I + eps) = 0 by scanning and bisection; energy direction S = E x H from the null-vector field; the analytic largest walk-off",
    "citations": [
        "J. Lekner, 'Reflection and refraction by uniaxial crystals,' J. Phys.: Condens. Matter 3, 6121-6133 (1991)",
        "V. G. Dmitriev, G. G. Gurzadyan and D. N. Nikogosyan, Handbook of Nonlinear Optical Crystals, 3rd ed. (Springer, 1999)",
        "M. Born and E. Wolf, Principles of Optics, 7th ed. (Cambridge University Press, 1999), chapter 15",
        "G. Ghosh, Opt. Commun. 163, 95-102 (1999) (calcite); T. S. Lomheim and L. G. DeShazer, J. Appl. Phys. 49, 5517 (1978) (YVO4)",
    ],
    "fidelity": "computed",
    "scope": "Refraction from air into a uniaxial crystal whose optic axis lies in the drawing plane or perpendicular to it: the energy direction, wave normal and index of the ordinary and the extraordinary wave; the walk-off angle; the separation of a beam displacer's two outputs at normal and oblique incidence, traced by the app.",
    "outside_scope": "Optic axes in other orientations; the Fresnel coefficients of an anisotropic face (the app applies the element's per-surface transmission); absorption; the relative phase of the two outputs, which the app treats as mutually incoherent (decision 6 of issue #313).",
    "provenance": "The principal indices are the published fits as printed (crystal_catalogue.py); the waves are solved here from Maxwell's equations without the index-surface formulas the app uses.",
    "domain": "Three crystals (calcite 632.8 nm, YVO4 1064 nm, a custom positive one) x four axes x three incidences x two waves; six walk-off cases; six traced displacers.",
    "convergence": "Bisection to machine precision on a 6000-step scan of q in [-3, 3]; each wave is a simple root.",
    "tolerance_rationale": "1e-7 (degrees, index, mm): both sides agree to about 1e-11, but the expected values are stored to nine significant figures so that the file regenerates identically on every platform (CI and macOS differed at eleven), and nine figures of a value up to 35 resolve 5e-8.",
}
