# Phase matching in the crystal

Step P6 of the Physics in 2D track ([issue #313](https://github.com/LucaGenchi/opticalsetup/issues/313)),
first part: type I in BBO, for the second harmonic and for the sum frequency of
two beams. Code: [`sketch/js/phase-matching.js`](../../sketch/js/phase-matching.js)
(the plate), `matchedHarmonic` and `pairMatching` in
[`sketch/js/raytrace.js`](../../sketch/js/raytrace.js) (the element); reference
[`validation/reference/phase_matching.py`](../../validation/reference/phase_matching.py).

It is a setting of the crystal's χ⁽²⁾ mode, *Phase matching*, off by default.
Off, every wavelength converts with the set efficiency at any angle and
polarization, as before.

## Model

Type I in a negative uniaxial crystal, o + o → e. The optic axis lies in the
drawing plane, at the cut angle θ_c to the face normal. Ordinary light is then
s-polarized (out of the plane) and the light made is p-polarized (in it).

**The mismatch.** Two waves drive a polarization that has the sum of their wave
vectors. The face conserves the components along it, so the light made shares
that sum exactly, and only the components along the normal can differ:

    Δk = 2π (q₃/λ₃ − q₁/λ₁ − q₂/λ₂),   1/λ₃ = 1/λ₁ + 1/λ₂,

q the component of each index vector along the normal: √(n_o² − N_t²) for the
ordinary waves and the root of the index surface for the extraordinary one
([uniaxial.md](uniaxial.md)), at the tangential index N_t = λ₃(N_t1/λ₁ + N_t2/λ₂).
The light two crossing beams make leaves in the direction N_t gives it, between
the two. All its rays are turned by the same angle, so its cone keeps the opening of
the shorter wavelength's: spot sizes and clipped power past beams of unequal
focus are approximate.
At normal incidence this is the textbook Δk of the wave normal at θ = θ_c. The
real direction of each ray counts, so turning the crystal tunes it.

**The factor.** Undepleted, a thickness L (along the normal) makes

    sinc²(Δk L / 2)

of the light that Δk = 0 would make. It multiplies the efficiency set on the
element. It is relative (decision 8 of issue #313): **the set efficiency does not
grow with L**, as a real crystal's does, at Δk = 0 and until depletion, as L².

**The phase-matching angle.** Δk = 0 for collinear waves where n_e(θ) equals
λ₃(n_o1/λ₁ + n_o2/λ₂):

    sin²θ = (n⁻² − n_o3⁻²) / (n_e3⁻² − n_o3⁻²).

**Acceptances** are the full widths between the points where the factor is one
half (|ΔkL/2| = 1.3916), for one narrow line at normal incidence on a plate cut
for it: how far the plate can be turned (the angle outside the crystal) and how
far the line can be tuned. A short pulse's power, summed over its band, falls off
more slowly.

**Polarization.** Only the s part of the light takes part. The harmonic takes it
twice, so a beam with the share f of its power in s gives f² of what an
s-polarized one would; a pair gives f_a f_b, and a beam in several pairs never
gives more than its s part. Unpolarized light counts as half
s, steadily (its fluctuations are not modelled). What a beam gives up is taken
from its s part, so what is left turns towards p. Of light that a modulator
switches between two states, each state converts and loses by its own share.
Continuous light meets each state for its part of the period, a pulse the one
that is there when it crosses the modulator, so a train locked to the switch can
meet always the same one. This holds for doubling. Two beams of which a modulator
switches either make no sum frequency here (see *What is declined*).

## Pulses

The harmonic field of a thin crystal, E²(t), has the spectrum F(Ω). Where neither
pulse spreads inside the crystal, the mismatch of a pair of frequencies depends
on their sum Ω alone, and a thickness L leaves

    E₂(Ω) = F(Ω) · sinc(Δk(Ω) L / 2).

The crystal then acts on the thin crystal's harmonic
([harmonic-pulses.md](harmonic-pulses.md)) as a spectral filter. The power is the
integral of the filtered spectrum, and the duration is the FWHM of its transform.
sinc changes sign at each of its zeros. The pulse's record keeps where
(`fieldSignChanges`), and the transform uses the signed field: without it a long
crystal's harmonic reads far too long.

ΔkL/2 is solved at 65 wavelengths across the band and read between them by a cubic,
which is within 1e-3 rad for a 15 fs pulse in 20 mm.

This is the effect of group-velocity mismatch. At 800 nm in BBO the 400 nm light
falls behind by 193 fs per mm, so in a long crystal the harmonic lasts about as
long as the two take to separate, with a spectrum as narrow as that.

**A focused beam** has a field of its own in each direction, with zeros at places
of its own. On a detector that catches the whole cone, fields from different
directions do not interfere, so each is transformed by itself and their
intensities add in time. That takes the pulses of all directions as arriving
together; a detector far from the crystal, or behind a small aperture, sees
something else.

**Range.** Against the wave equation integrated with the full dispersion of both
pulses, at the crystal's exit:

| Pulse and crystal | Energy | Duration |
| --- | ---: | ---: |
| 100 fs at 800 nm, 0.1, 0.5 and 1 mm | within 1.1 % | within 0.4 % |
| 50 fs at 800 nm, 2 mm | 0.5 % | 0.7 % |
| 200 fs at 1064 nm, 5 mm | 0.1 % | 0.1 % |
| 30 fs at 800 nm, up to 1 mm | 1.0 % | 1.6 % |
| 30 fs at 800 nm, 2 mm | 3.5 % | 2.0 % |
| 30 fs at 800 nm, 5 mm | 17 % too much | 2.3 % |
| 50 fs at 1550 nm, 5 mm | 0.3 % | 6 % too short |
| 30 fs at 1550 nm, 5 mm | 2.2 % | 15 % too short |

These are the combinations checked. The shorter the pulse and the longer the
crystal, the more the dispersion left out here counts.

Of a sech² pulse, or a pulse already filtered, the harmonic's spectral phase is not
known here: it keeps its power and spectrum, and its duration is unavailable
once phase matching cuts its band by more than 1 %.

## Two beams

The factor of a sum frequency is taken at the two centre wavelengths and along
the two beams' axes. It multiplies what each beam offers the pair, so what is made
and what is lost still balance. With a crystal chosen, no difference frequency is
drawn: it needs one of the two beams in the plane, which type I in this
orientation does not pair.

## What is declined

- A wavelength without index data (BBO: 188–5200 nm, for all the waves of the
  process) is not converted, and the panel says why.
- The sum frequency of two beams, where a modulator switches the polarization of
  either: it would need the state of every pair of pulses that meets. Both beams
  pass, and the panel says to put a polarizer behind the modulator. The switching
  is then a gate, which the mixing follows pulse by pulse, also between trains of
  different rates and behind pulse pickers. That is for pulses: of continuous light
  the app keeps the average power behind a polarizer, not the moments it passes,
  so two continuous beams that are never let through together still mix (as on any
  crystal of this app).
- Where no angle phase-matches (doubling 400 nm in BBO), the panel says so; the
  factor is computed all the same.

## Not modelled

- An absolute efficiency, its growth with L and intensity, and depletion's
  effect on the spectrum.
- Type II, quasi-phase matching, biaxial crystals, temperature. The azimuth
  about the optic axis is taken at its best value.
- Walk-off's effect on the conversion. Its angle and the drift over L are given;
  the harmonic is drawn on the fundamental's ray.
- In a focused beam each ray converts at its own angle. The mixing of one ray's
  light with another's is left out.
- Where within a pulse the light was taken. What is left of a pump is averaged
  over each pulse: its power is right, but a second modulator that cuts a long
  pulse into parts finds the loss spread over all of them.
- The bandwidth of a two-beam sum frequency: a crystal long enough to cut it
  reads too much power and too short a pulse.
- The crystal's own dispersion and delay of the light that crosses it, the pulse
  being doubled included (see *Range*).

## Validation

The reference solves each wave from Maxwell's equations in three dimensions,
finds the phase-matching angle by bisection, sums the build-up along the
crystal instead of using sinc², and integrates the undepleted wave equation over
the pair of frequencies with every wave number at its own frequency. The angles,
factors and widths agree to between 1e-7 and 1e-5. The traced pulse agrees within
2 % for the pulses of 100 and 200 fs, 50 fs in 2 mm and 30 fs up to 1 mm; three
cases of 30 and 50 fs in 5 mm are kept to record the error.
`test/phase-matching.test.js` covers the element: polarization, power balance,
turning it, both directions, two beams, sampled pulses and malformed settings.
