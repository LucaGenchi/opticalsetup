# SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
# SPDX-License-Identifier: GPL-3.0-or-later
"""How much two beams overlap in space inside a thin nonlinear medium.

A process that takes n photons from beam 1 and m from beam 2 is driven, at
every point, by I1^n I2^m. The signal of two beams that miss each other a
little is compared with that of the same two beams on one axis:

    G = integral I1^n I2^m dV / integral of the same with both axes together

Nothing of the closed forms the app uses is assumed. Each beam is a round
Gaussian about its own straight axis in three dimensions, the two axes cross
the medium at +/- half the crossing angle, and both integrals are summed point
by point over a slab. The distance of a point to an axis and its position
along it are taken from the vectors.

Conventions: radii are 1/e^2 intensity radii; the slab is square to the
bisector of the two directions; the two axes lie in one plane.

Units: mm, degrees.
"""

import math

MODEL = {
    "id": "beam-overlap",
    "title": "Spatial overlap of two beams in a mixing crystal or specimen",
    "app": "sketch/js/beam-overlap.js: overlapInSpace",
    "reference": "Three-dimensional sum of the product of two Gaussian beams over a slab, each point's distance to the two tilted axes taken from vectors",
    "citations": [
        "G. D. Boyd and D. A. Kleinman, J. Appl. Phys. 39, 3597 (1968), doi:10.1063/1.1656831 (interaction of focused Gaussian beams as an integral over their product)",
        "S. E. Harris, Proc. IEEE 57, 2096 (1969), doi:10.1109/PROC.1969.7495 (coupling factors of three Gaussian beams of different radii)",
    ],
    "fidelity": "computed",
    "scope": "two round Gaussian beams whose axes lie in the plane of the drawing, low conversion, no walk-off, no phase mismatch from the crossing angle",
    "outside_scope": "beams at different heights, walk-off, and the phase mismatch and depletion of a real crystal are not computed",
}


def beam(offset, half_angle_deg, radius, focus=None):
    """A beam whose axis crosses the plane z = 0 at x = offset. `focus`: (waist, Rayleigh range, z of the waist along the axis)."""
    a = math.radians(half_angle_deg)
    direction = (math.sin(a), 0.0, math.cos(a))

    def intensity(x, y, z):
        px, py, pz = x - offset, y, z
        along = px * direction[0] + pz * direction[2]
        r2 = px * px + py * py + pz * pz - along * along
        if focus:
            waist, rayleigh, at = focus
            w2 = waist * waist * (1 + ((along - at) / rayleigh) ** 2)
        else:
            w2 = radius * radius
        return 2 / (math.pi * w2) * math.exp(-2 * r2 / w2)

    def centre(z):
        return offset + z * math.tan(a)

    def width(z):
        if not focus:
            return radius
        waist, rayleigh, at = focus
        return waist * math.sqrt(1 + ((z / math.cos(a) - at) / rayleigh) ** 2)

    return intensity, centre, width


def integral(one, two, n, m, length, slices, middle=0.0):
    """Sum of I1^n I2^m over |z - middle| < length / 2, Simpson in z, trapezoids across."""
    total = 0.0
    for k in range(slices + 1):
        z = middle + length * (k / slices - 0.5)
        weight = 1 if k in (0, slices) else 4 if k % 2 else 2
        thin = min(one[2](z), two[2](z))
        lo = min(one[1](z), two[1](z)) - 3 * thin
        hi = max(one[1](z), two[1](z)) + 3 * thin
        nx = max(24, math.ceil((hi - lo) / (thin / 3.2)))
        hx = (hi - lo) / nx
        ny = 20
        hy = 6 * thin / ny
        part = 0.0
        for i in range(nx + 1):
            x = lo + i * hx
            for j in range(ny // 2 + 1):
                y = j * hy
                part += (1 if j == 0 else 2) * one[0](x, y, z) ** n * two[0](x, y, z) ** m
        total += weight * part * hx * hy
    return total * length / slices / 3


def overlap(i, slices=60):
    half = i["angleDeg"] / 2
    d = i["separationMm"]
    fa, fb = i.get("focusA"), i.get("focusB")
    a = beam(-d / 2, half, i["radiusAMm"], fa)
    b = beam(d / 2, -half, i["radiusBMm"], fb)
    a0 = beam(0.0, 0.0, i["radiusAMm"], fa)
    b0 = beam(0.0, 0.0, i["radiusBMm"], fb)
    n, m, length = i["orderA"], i["orderB"], i["lengthMm"]
    middle = i.get("middleMm", 0.0)
    return integral(a, b, n, m, length, slices, middle) / integral(a0, b0, n, m, length, slices, middle)


def cases():
    out = []

    def case(name, tolerance=1e-6, note=None, slices=60, **inputs):
        base = {"separationMm": 0.0, "angleDeg": 0.0, "radiusAMm": 1.5, "radiusBMm": 1.5, "orderA": 1, "orderB": 1, "lengthMm": 2.0}
        base.update(inputs)
        value = min(1.0, overlap(base, slices))
        entry = {"name": name, "inputs": base, "expected": {"overlap": float("%.10g" % value)}, "tolerance": {"overlap": tolerance}}
        if note:
            entry["note"] = note
        out.append(entry)

    case("two 3 mm beams on one axis")
    case("two 3 mm beams, 1 mm apart", separationMm=1.0)
    case("two 3 mm beams, 3 mm apart", separationMm=3.0)
    case("a 1 mm beam at the edge of a 3 mm beam", separationMm=1.5, radiusAMm=0.5)
    case("1 mm beams crossing at 10 degrees", radiusAMm=0.5, radiusBMm=0.5, angleDeg=10.0)
    case("1 mm beams crossing at 60 degrees", radiusAMm=0.5, radiusBMm=0.5, angleDeg=60.0)
    case("1 mm beams crossing at 90 degrees", radiusAMm=0.5, radiusBMm=0.5, angleDeg=90.0)
    case("1 mm beams at 30 degrees that cross 1 mm away from the middle", radiusAMm=0.5, radiusBMm=0.5, angleDeg=30.0, separationMm=2 * math.tan(math.radians(15.0)))
    case("two photons from one beam and one from the other, 1 mm apart", separationMm=1.0, orderA=2)
    case("two photons from the thin beam, crossing at 40 degrees", radiusAMm=0.5, angleDeg=40.0, orderA=2)
    loose = "the app takes a beam's radius where its axis crosses each slice; here every point has the radius at its own position along the axis"
    f = lambda w0, nm, at=0.0: (w0, math.pi * w0 * w0 / (nm * 1e-6), at)
    case("two 20 um foci, 10 um apart", 2e-3, loose, 120, radiusAMm=0.02, radiusBMm=0.02, separationMm=0.01, focusA=f(0.02, 800), focusB=f(0.02, 1030), lengthMm=2.0)
    case("two 30 um foci crossing at 4 degrees", 2e-3, loose, 160, radiusAMm=0.03, radiusBMm=0.03, angleDeg=4.0, focusA=f(0.03, 800), focusB=f(0.03, 1030), lengthMm=2.0)
    case("a 50 um focus against a 1 mm beam, 0.5 mm apart", 2e-3, loose, 80, radiusAMm=0.05, radiusBMm=0.5, separationMm=0.5, focusA=f(0.05, 800), lengthMm=2.0)
    return out
