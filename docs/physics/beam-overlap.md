# Overlap of two beams in space

Where two beams make light together, or one changes the other, both have to be in
one place. `sketch/js/beam-overlap.js` says how much of them is.

## Model

A process that takes n photons from beam 1 and m from beam 2 is driven at each point
by I₁ⁿ·I₂ᵐ. The app compares its signal with that of the same two beams on one axis:

    G = ∫ I₁ⁿ I₂ᵐ dV / the same with both axes together

- For two round Gaussian beams side by side and n = m = 1 this is
  exp(−2d²/(w₁² + w₂²)): d is the distance of the axes, w the 1/e² intensity radii.
- Beams that cross at an angle are summed slice by slice along the bisector of the two
  directions. A slice counts by how bright both beams are there, so a tight focus
  weighs most.
- Two beams on one axis give 1, whatever their sizes: an aligned setup reads as it did
  before the model existed. How strongly two aligned beams of different sizes or focus
  mix is part of the authored efficiency.

`G` multiplies the overlap in time (`mixOverlap`). Below 1 % the beams have not met.

## Where it applies

| Element | Process | Photons (shorter, longer wavelength) | Beams against each other |
| --- | --- | --- | --- |
| Crystal | sum and difference frequency | 1, 1 | nothing |
| Specimen | sum frequency | 1, 1 | nothing |
| Specimen | CARS | 2, 1 | nothing |
| Specimen | stimulated Raman | 1, 1 | allowed: it needs no phase matching |
| OPA | gain of the seed | 1, 1 | not possible: 20° acceptance at each port |

A specimen's fluorescence and spontaneous Raman are driven by the beams on the same
spot. The switch *Needs overlap in time* turns off the timing check only.

## Conventions and choices

- **Position, direction, width:** from the rays that draw the beam, where they cross
  the element. The radius is half the width they span, or the diffraction limit
  λ/(π·NA) of their cone if that is more.
- **Simple line:** it has no width of its own and counts as 1 mm wide (radius 0.5 mm).
- **Length of the crystal:** the drawn body is 28 mm long, far longer than a real
  crystal. The beams mix over 2 mm of it, where they come closest inside the body, so
  a crossing anywhere inside the drawn crystal counts. A specimen uses its active
  layer, up to 2 mm.
- **Against each other:** directions more than about 100° apart.

## Limits

- The drawing is one plane: beams are taken to be at one height.
- Beams are round and Gaussian about their axis.
- Not computed: walk-off, the phase mismatch that a crossing angle brings, refraction
  into the crystal, pulse-front effects of the angle, and the effect of beam size or
  focus on the efficiency.

## Check

`validation/reference/beam_overlap.py` sums the product of two tilted Gaussian beams
in three dimensions, without the closed forms used here. Thirteen cases agree to one
part in a million for collimated beams and to 0.2 % for tight foci, where the app takes
a beam's radius at the slice and not at each point. `test/beams-in-space.test.js` checks
the elements.

## Sources

- G. D. Boyd and D. A. Kleinman, J. Appl. Phys. 39, 3597 (1968),
  [doi:10.1063/1.1656831](https://doi.org/10.1063/1.1656831): the interaction of
  focused Gaussian beams as an integral over their product.
- S. E. Harris, Proc. IEEE 57, 2096 (1969),
  [doi:10.1109/PROC.1969.7495](https://doi.org/10.1109/PROC.1969.7495): coupling
  factors of three Gaussian beams of different radii.

The form of G above is this project's own, derived from round Gaussian beams.
