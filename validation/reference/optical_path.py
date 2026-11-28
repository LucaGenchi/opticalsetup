# SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
# SPDX-License-Identifier: GPL-3.0-or-later
"""Optical path and group delay between two beam probes (issue #313, step T2).

Model: along a ray, the optical path is OPL = sum n_i L_i and the group
delay is tau = sum n_g,i L_i / c, with n_g = c dk/domega the group index of
each medium at the light's wavelength (Born and Wolf, Principles of Optics,
7th ed., sections 1.3 and 1.6; Saleh and Teich, Fundamentals of Photonics,
2nd ed., section 5.6). Air is taken as vacuum (n = n_g = 1), as the tracer
does everywhere. A medium given only a constant index has no dispersion, so
n_g = n.

Scene: a laser on the x axis, a probe at x = 100 mm, then `airMm` of air
and a glass rod of length `rodMm` at normal incidence, and the second probe
on the rod's far face. Between the probes the ray crosses `airMm` of air and
the rod, so

    delta OPL = airMm + n(lambda) rodMm
    delta tau = (airMm + n_g(lambda) rodMm) / c (+ a delay line's added path
                over c, which the tracer counts in both).

n and n_g come from material_dispersion.py: the published dispersion
formulas in their printed form, differentiated numerically in angular
frequency in 50-digit arithmetic. Nothing here is taken from the
JavaScript, which uses analytic wavelength derivatives of its own fits.
"""
from material_dispersion import dispersion

from common import sig

C_MM_PER_PS = 0.299792458

ROD_CASES = [
    # material, wavelength nm, rod length mm, air mm between the probes
    ("nbk7", 800, 100, 20),
    ("nbk7", 532, 300, 50),
    ("silica", 1030, 100, 20),
    ("silica", 400, 20, 10),
    ("nsf11", 1550, 60, 40),
    ("caf2", 1550, 150, 30),
]


def rod_case(material, lam, rod, air, delay=0.0):
    point = dispersion(material, lam)
    opl = air + delay + point["index"] * rod
    tau = (air + delay + point["groupIndex"] * rod) / C_MM_PER_PS
    return opl, tau


def cases():
    out = []
    for material, lam, rod, air in ROD_CASES:
        opl, tau = rod_case(material, lam, rod, air)
        out.append({
            "name": f"{rod} mm {material} rod and {air} mm of air between two probes at {lam} nm",
            "inputs": {"material": material, "wavelengthNm": lam, "rodMm": rod, "airMm": air},
            "expected": {"opticalPathMm": sig(opl), "groupDelayPs": sig(tau)},
            "tolerance": {"opticalPathMm": 1e-9, "groupDelayPs": 1e-9},
        })
    # A rod of constant index: no dispersion, so the group delay is the
    # optical path over c.
    out.append({
        "name": "100 mm rod of constant index 1.6 and 20 mm of air: n_g = n",
        "inputs": {"material": "constant", "ior": 1.6, "wavelengthNm": 800, "rodMm": 100, "airMm": 20},
        "expected": {"opticalPathMm": sig(20 + 160.0), "groupDelayPs": sig((20 + 160.0) / C_MM_PER_PS)},
        "tolerance": {"opticalPathMm": 1e-9, "groupDelayPs": 1e-9},
    })
    # A 75 mm delay line in the air gap adds to both.
    opl, tau = rod_case("nbk7", 800, 100, 60, delay=75.0)
    out.append({
        "name": "75 mm delay line before a 100 mm nbk7 rod at 800 nm",
        "inputs": {"material": "nbk7", "wavelengthNm": 800, "rodMm": 100, "airMm": 60, "delayMm": 75},
        "expected": {"opticalPathMm": sig(opl), "groupDelayPs": sig(tau)},
        "tolerance": {"opticalPathMm": 1e-9, "groupDelayPs": 1e-9},
    })
    return out


MODEL = {
    "id": "optical-path",
    "title": "Beam probe: optical path and group delay since the source (step T2)",
    "app": "sketch/js/raytrace.js: probeAt (path), the per-ray optical and group path of traceRays; sketch/js/probe.js: probePathDifference",
    "reference": "Sum of n L and n_g L / c along the ray, with n and n_g from the published dispersion formulas differentiated numerically in angular frequency (material_dispersion.py); the app is run end to end on a traced scene",
    "citations": [
        "M. Born and E. Wolf, Principles of Optics, 7th ed. (Cambridge University Press, 1999), sections 1.3 and 1.6",
        "B. E. A. Saleh and M. C. Teich, Fundamentals of Photonics, 2nd ed. (Wiley, 2007), section 5.6",
        "Dispersion fits as cited in the material dispersion row (SCHOTT; Malitson 1963 and 1965)",
    ],
    "provenance": "The same printed coefficients as the material dispersion row; the scene geometry is set in the case inputs.",
    "domain": "Glass rods of 20 to 300 mm at normal incidence between two probes, four catalogue materials from 400 to 1550 nm, a rod of constant index and a delay line.",
    "convergence": "Closed form apart from n_g, which inherits the material dispersion row's numerical differentiation (truncation about 1e-14 relative).",
    "tolerance_rationale": "1e-9 relative: double-precision agreement; the traced geometry at normal incidence is exact.",
    "outside_scope": "Declines: the optical path is null after a fiber (only its group index is set); a glass of set index reads n_g = n and says so; light converted to a new wavelength or summed round a closed loop carries a note.",
    "fidelity": "computed",
    "scope": "Ray optics along the ray nearest the probe, at one wavelength; air as vacuum; no Gouy phase, no phase on reflection and no coating or surface phase.",
}
