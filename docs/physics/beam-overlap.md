# Overlap of two beams in space

Where two beams make light together, or one changes the other, both have to be in
one place. `sketch/js/beam-overlap.js` says how much of them is.

## Model

A process that takes n photons from beam 1 and m from beam 2 is driven at each point
by I₁ⁿ·I₂ᵐ. The app compares its signal with that of the same two beams on one axis:

    G = ∫ I₁ⁿ I₂ᵐ dV / the same with both axes together

G is a relative alignment factor for an authored efficiency. It is not the share of a
beam's power that lies inside the other.

- For two round Gaussian beams side by side and n = m = 1 this is
  exp(−2d²/(w₁² + w₂²)): d is the distance of the axes, w the 1/e² intensity radii.
- Beams that cross at an angle are summed slice by slice along the bisector of the two
  directions. A slice counts by how bright both beams are there, so a tight focus
  weighs most.
- Two beams on one axis give 1, whatever their sizes: an aligned setup reads as it did
  before the model existed. How strongly two aligned beams of different sizes or focus
  mix is part of the authored efficiency.

`G` multiplies the overlap in time (`mixOverlap`). Below 1 % the beams have not met.
The delay of the two pulses is taken where the beams meet (`meetInTime`), not where each
crosses the surface: a slanted crystal is reached earlier on one side.

## The pulses as they arrive

Two Gaussian pulses of FWHM τ₁ and τ₂ that come Δt apart keep

    exp(−4 ln2 Δt² / (τ₁²/n + τ₂²/m))

of what they make together. This is the overlap of their intensities against the same two at
Δt = 0, so it is 1 at time zero whatever the durations. How much less two stretched pulses make
there, at a lower peak power, is part of the authored efficiency.

τ₁ and τ₂ are the durations **at the crystal or the specimen** (`pulseHere`): what a detector
in the same place reads, worked out by the same function (`trainDuration`) from the rays that
come. So the dispersion of glass, fibers and compressors counts, what a filter leaves of the
spectrum, and the path phase behind prisms and gratings ([path phase](ray-path-phase.md)). One
function answers for what is made, for which beams pair up, for the panels and for their
warnings, so a panel cannot name a Raman shift where no light comes out, or the reverse.

- **A pulse in several colours.** Glass and a metalens make the app follow a pulse as about five
  wavelengths. As long as these run on top of each other they are one pulse: all come at the mean
  time of its light, with the duration of the whole. That they come one after the other *is* the
  stretch. Taken one by one, each with the duration at the laser, they were a comb of short pulses,
  and the signal rose and fell as the delay was scanned. Colours that lie apart in space, behind
  a grating or a chromatic lens, meet the other beam one by one and keep their own times.
- **The light made**, a sum or difference frequency, exists while both pulses are there: it lasts
  (1/τ₁² + 1/τ₂²)^(−1/2), with the same durations. A change by less than 0.1 % on the way, as in
  the glass of a thin lens, counts as none. CARS light keeps the pulses of its pump.
- **Modulators** act on a pulse where they stand, with the duration it left its source with, as
  before. The light made keeps that width beside its own duration (`gateWidthFs`), so what a
  crystal takes from its beams and what it gives out pass the same gates.
- **OPA ports** already took the arriving pulse, from the glass on the way (`arrivingPulse`). They
  leave out the path phase of a prism or grating compressor.
- **A specimen's sum frequency** is drawn as one line without a bandwidth, so glass behind the
  specimen does not change its duration, and no note says so.
- **Where the duration is not known**, neither is a detector's: rays of one beam through different
  amounts of glass, light mixed from two beams that then crosses glass, a filtered pulse split
  into colours by a metalens, or split by glass and carried through a fiber, an etalon whose
  transmission comb is not tracked, or a Faraday rotator that leaves different wavelengths with
  different polarization states. The pulse is then timed as it left its source, each of its
  colours at its own time, and the panel says so unless the two come together. Refusing would
  take away light also where they do, although no duration matters there.

## Where it applies

| Element | Process | Photons (shorter, longer wavelength) | Beams against each other |
| --- | --- | --- | --- |
| Crystal | sum and difference frequency | 1, 1 | left out |
| Specimen | sum frequency | 1, 1 | left out |
| Specimen | CARS | 2, 1 | left out |
| Specimen | stimulated Raman | 1, 1 | allowed: it needs no phase matching |
| OPA | gain of the seed | 1, 1 | not possible: 20° acceptance at each port |

A specimen's fluorescence and spontaneous Raman are driven by the beams on the same
spot. The switch *Needs overlap in time* turns off the timing check only.

With more than two colours on a specimen, colour, timing and power of a CARS signal come
from one pair: each beam pairs with the longest wavelength that meets it at least half
as well as any other does.

The cross-correlator needs no overlap in space: like the instrument, it focuses whatever
enters its face onto a crystal of its own, so only the arrival times count.

## Conventions and choices

- **Position, direction, width:** from the rays that draw the beam, where they cross
  the element. The radius is half the width they span, or the diffraction limit
  λ/(π·NA) of their cone if that is more.
- **Simple line:** it has no width of its own and counts as 1 mm wide (radius 0.5 mm).
- **Effective interaction length:** the drawn crystal is 28 mm long, far longer than a
  real one, and has no length setting. The beams mix over 2 mm of it, a convention,
  where they come closest inside the body, so a crossing anywhere inside the drawn
  crystal counts. A specimen uses its active layer, up to 2 mm. The delay is judged at
  the closest point itself, also where that is near the edge of the layer.
- **Against each other:** directions more than about 100° apart. Excluded by this model,
  which does not calculate phase matching; it hardly ever holds for such beams.
- **OPA:** the element joins its two inputs itself, port on port. The beams are followed
  from the ports inwards, and timed where they meet. Each seed is amplified by its G,
  and reaches that share of what the pump can give. Seeds that reach less share that
  part with those that reach more, moment by moment. What they leave goes to the seeds
  that reach further, and a seed that asks for nothing leaves the others as they are.
- **Partners:** only a pair that passes both gates, in space and in time, competes.
- **Readouts:** where several pairs make light, the panels read the one that makes most,
  in watts where the sources have a power, whatever the order of the sources, and counting
  what the modulators on the pair leave.
  *Two-beam timing* first reads the channels whose timing is checked, also beside a
  stronger one that does not check it.
- **Modulators:** a beam that a modulator blocks whenever its pulses would meet the other's
  is no partner, and does not keep another from being one. The light made carries the gates
  of the beams that make it, averaged over the rays of a wide beam that reach a slanted
  modulator while it opens: sum frequency those of both, CARS those of its pump, and the
  change of the other beam in stimulated Raman those of the modulated one. The drawn
  strength of CARS does not follow the share of its Stokes pulses.
- **One colour:** colours are compared between whole pulses, so two lasers of one colour do
  not become two colours where glass or a metalens splits them. Which beam is the pump and
  which the Stokes is settled the same way, also where the spectra of the two overlap: each
  colour of the pump then makes its own part of the light, and all of it is what the
  unsplit pulse makes.
  A mixing crystal compares the colours one by one, but for two lasers less than 1 nm apart
  whose pulses are as they were emitted: not filtered, and with all their colours in one
  place. These do not mix. A filtered pulse can have another colour than its laser, so its
  colours still count one by one, and two lasers of one colour behind equal filters can mix
  where glass or a metalens splits them. Two of slightly different colours can lose some of
  their mixing there: 1030 and 1050 nm make 0.268 instead of 0.300 W with a metalens in one arm.
  A steady laser and a pulsed one of the same colour can still mix there.
- **Stimulated Raman and time:** the modulation is that of the pulse of the other beam that
  this one meets, as it left its laser and over its own duration. How far the two miss each
  other only weakens it.
- **Colours that lie apart:** a grating or a chromatic lens can spread a pulse, so that only
  some of its colours meet the other beam. Each makes its own part, and the panels add them
  up. They name the strongest colour of the pulse, or the one that makes most where the
  strongest makes less than half as much.
  A pulse acts as a whole while its colours travel on top of each other (each overlaps the
  strongest at least by half), and that one works with the other beam. Else each colour counts for itself, as a beam of
  its own: whether it differs enough from the other to mix, and which is the pump. A laser at
  815 nm is the pump beside the 830 nm part of an 800 nm pulse, and the Stokes beam of its
  800 nm part.
  The warning in the inspector reads what the specimen found of its pair. Where a colour of a
  pulse works in place of the whole, it names the pair, as the share is that of the pair alone.
- **Behind a crystal** a specimen works with the power that the crystal leaves. A beam that
  is used up is no partner.
- **Light made in the sketch** that crosses a specimen is a beam as well, with the axis
  and width of all its rays. Where it runs is settled together with the shares of the
  crystals (`planMixing`). It drives a pair, but is not taken as the longer wavelength
  of one, as before.

## Limits

- Pulses overlap as Gaussians of their FWHM, also sech² and filtered ones.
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

`test/arriving-pulse.test.js` compares the three processes with a direct sum over the two
arriving envelopes, for 60 random pairs with chirped lasers and dispersion in one arm and in
both, and the durations with those that a detector reads in the same place, behind glass and
behind the prism compressor of the examples. `test/fixtures/two-bands.js` does the same for the
two bands that a notch leaves.

## Sources

- G. D. Boyd and D. A. Kleinman, J. Appl. Phys. 39, 3597 (1968),
  [doi:10.1063/1.1656831](https://doi.org/10.1063/1.1656831): the interaction of
  focused Gaussian beams as an integral over their product.
- S. E. Harris, Proc. IEEE 57, 2096 (1969),
  [doi:10.1109/PROC.1969.7495](https://doi.org/10.1109/PROC.1969.7495): coupling
  factors of three Gaussian beams of different radii.

The form of G above is this project's own, derived from round Gaussian beams.
