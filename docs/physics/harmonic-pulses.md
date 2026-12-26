# Harmonics of a pulse

The nonlinear crystal's χ⁽²⁾ (SHG) and THG modes and a specimen's SHG and
THG channels. Code: `harmonicPulse`, `harmonicRatios` and
`harmonicWavelength` in [`sketch/js/parametric.js`](../../sketch/js/parametric.js),
`harmonicLight` in [`sketch/js/raytrace.js`](../../sketch/js/raytrace.js);
reference [`validation/reference/harmonic_pulses.py`](../../validation/reference/harmonic_pulses.py).

## Model

A crystal thin enough to phase-match the whole spectrum, at low conversion,
radiates a field proportional to the n-th power of the fundamental's (R. W.
Boyd, *Nonlinear Optics*, 4th ed., Academic Press, 2020):

E_n(t) ∝ E(t)ⁿ.

For a Gaussian pulse of intensity FWHM τ, frequency FWHM Δν and quadratic
spectral phase (GDD) φ₂, Eⁿ is again Gaussian:

| | fundamental | n-th harmonic |
| --- | --- | --- |
| duration at the crystal | τ | τ / √n, whatever the chirp |
| frequency width | Δν | √n Δν (in wavelength, √n Δλ / n²) |
| GDD | φ₂ | φ₂ / n |

so a transform-limited pulse stays transform-limited, and what follows the
crystal disperses the harmonic at its own wavelength. A 30 fs pulse at
1064 nm gives 21.2 fs at 532 nm, and 212 fs after 20 mm of N-BK7.

For a transform-limited sech² pulse, E² ∝ sech² and E³ ∝ sech³: the ratios
0.6874 and 0.5559 in duration and 1.692 and 2.220 in frequency width are the
half-maximum points of those functions and of their transforms. It counts as
being at its limit when its whole phase, the source's and the path's together,
vanishes. Doubling its harmonic again gives the higher harmonic of the same
pulse (E⁴ ∝ sech⁴). For a pulse a
filter cut, the duration is the FWHM of the transform of the surviving
spectrum with its phase, raised to the n-th power (`quadraticPhasePulse`,
`order`).

A pulse that glass carries as wavelength samples (`wlSamples`) is one pulse:
each sample moves to its place in the harmonic's band, n times the centre
frequency plus √n times its offset, so the samples together are the
harmonic's band, with its power. Of a band a filter has cut, each sample goes
to n times its own frequency instead, so the harmonic lies where sums of the
frequencies left can. The harmonic's record names the cut band it came from
(`cutBand`), so a second crystal treats it the same way, and two bands cut from
one spectrum still sum with each other. The samples of one pulse are not: the
harmonic already holds that light.

## What is declined

The harmonic keeps its light, wavelength and power, and its duration is given
as unavailable, with the reason, where the field in time is not known:

- a continuum, a sampled envelope (argon capillary), an etalon's comb, or
  part of a filtered spectrum;
- a sech² pulse that arrives dispersed or chirped (no closed form), and the
  harmonic of any sech² or filtered pulse once it is dispersed or filtered
  again (its spectral phase is not carried);
- a pulse whose colours a prism or grating has spread apart at the crystal:
  each doubles alone;
- light another element generated and that still carries its pump's record (a
  crystal's *Custom output λ*), whatever its wavelength, and the harmonic of a
  filtered pulse's harmonic.

Of a spectrum that is not Gaussian the harmonic's is the fundamental's scaled
by 1/n in wavelength, as wide as sums of its frequencies reach.

## Not modelled

Group-velocity mismatch and the phase-matching bandwidth, unless the crystal
is given a material ([phase-matching.md](phase-matching.md)): a crystal long
enough for either to matter narrows the harmonic's spectrum and lengthens the
pulse. Depletion (which flattens and lengthens the harmonic at high
conversion), self-phase modulation, higher-order phase. A crystal's *Custom
output λ* and a specimen's CARS and Raman lines are not harmonics and are not
covered here.

An OPO whose output duration is set as a multiple of the pump's takes the
duration the pulse has at the crystal where it is known to be one pulse, and
otherwise the one on the pump's record: see [the pump an OPO converts](opo-pump.md).
