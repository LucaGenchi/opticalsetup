# When a pulsed beam arrives

A crystal, a specimen and an OPA port treat the rays that sample one beam as one beam
with one arrival; so does a fiber, for what it sends on. Code:
[`sketch/js/arrival-split.js`](../../sketch/js/arrival-split.js), `arrivalsOf`,
`ownArrival` and `pulseArms` in [`sketch/js/raytrace.js`](../../sketch/js/raytrace.js);
tests [`test/arrival-split.test.js`](../../test/arrival-split.test.js).

## One arrival or two

The arrival is the mean over the rays, weighted by their light. That is right where
the paths differ smoothly over the beam, as on a tilted crystal or in a focused cone.
It is wrong where a delay stands in part of the beam: 10 mm of delay in half of it is
two pulses, 10 mm apart, and none at the mean.

The spread of the paths cannot tell the two cases apart, as a tilt alone can spread
them more than a delay does. Along one wavefront, though, the path between two
neighbouring rays with directions d₁ and d₂, which cross the element at p₁ and p₂, is

    L₂ − L₁ = n (d₁ + d₂)·(p₂ − p₁) / (1 + d₁·d₂)

exactly where the rays are parallel or meet in one point. What is left over is the
delay between the two rays, and what an ideal lens leaves out of its path, which
changes smoothly. A delay in part of the beam is a step in it: larger than the pulse is
long where it arrives, and outside of the values on both of its sides. The beam is then
recorded as one beam for each arrival, each with its own rays and power. A delay
of a whole period of the pulse train counts as well: a modulator tells one pulse from the
next.

Where it is known which surfaces each ray met, a step can only stand between two
neighbours that met different ones; the other pairs show the beam without a step. Behind a
phase object, which can delay neighbours differently at one surface, any pair can have one.
Surfaces of one element that lie apart, as the two faces of a VIPA, therefore need names of
their own (`topologyKey`).

Each part is timed as the mean over the whole beam plus the part's own delay, so that a
tilt of the element moves both parts and their partner alike.

## Limits

- Where rays are missing, a step has to stand out over the whole gap: a delay beside a
  wide gap can go unseen in a strongly curved beam.
- The beam has to be sampled there by five rays or more. Behind a phase object, or where
  fewer than three pairs of neighbours met the same surfaces, a step at the edge takes
  eight rays, and only up to three steps can follow each other from ray to ray. What
  is not told apart, and a beam drawn as a line, has one arrival, the mean.
- Neighbouring rays that leave an optic at an angle, one through a lens and one beside
  it, are apart in time by less than is known here. Only a delay larger than that
  counts there.
- A fiber looks for a delay within each route, not between two routes that carry different
  parts of one beam, such as two lenslets or a beamsplitter that covers half of it. Two such
  parts less than a millimetre apart leave it as one arrival or as two, depending on which
  side of a whole millimetre each of them falls.
- Steady light and scattered light have no arrival to tell apart.
- An arrival counts as a beam of its own in every way. Steady light gives its share to
  each, as it does to two arms of a beamsplitter, an OPA refuses two pumps, and the focus
  of each part is that of its own rays: half of a beam fills half of the lens.
