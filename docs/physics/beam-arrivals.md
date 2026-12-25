# When a pulsed beam arrives

A crystal, a specimen and an OPA port treat the rays that sample one beam as one beam
with one arrival; so does a fiber, for what it sends on, and a beam probe. Code:
[`sketch/js/arrival-split.js`](../../sketch/js/arrival-split.js), `arrivalsOf`,
`ownArrival`, `pulseArms` and `arrivalsAtProbe` in [`sketch/js/raytrace.js`](../../sketch/js/raytrace.js);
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

exactly where the rays are parallel, leave one point or run to one.
What is left over is the delay between the two rays, and what an ideal lens leaves out of
its path, which changes smoothly.

A delay in part of the beam is a step in it, and it can only stand between two neighbours
that met different things on their way. Each ray keeps that history: the surfaces it met in
their order, the way it left each of them, and on which side of the edge it crossed a phase
object with the profile *step* or *bar*. All other pairs of neighbours show how the beam
changes without a step. Where histories differ, the step is what the delay has more than the
pairs on both sides foretell, if it is more than they can be off. A different history alone
makes none.

A beam probe beside a mirror takes in some rays before it, some after it, and some twice. The
mirror is on the way of all and delays none of them, so a ray that has passed it is compared at
the place where it met it, and each ray once. That holds only where the mirror comes next for
another ray, and what lies between has been met by the first as often: what light meets when it
is sent back, or meets again, says nothing about its way out. At a corner or a retroreflector
the halves of a beam cross, and meet the two mirrors in opposite orders; they are compared
before both. Light that a mirror sends back through the probe counts with the light on its way
out.

A mirror in part of the beam can turn it across the rest. A probe takes in light anywhere in its
circle, so that two such rays need not meet, and no delay is told: the time view says so instead
of giving one, and draws no pulse of that beam beside those of others. Neighbours are taken for
turned apart where a mirror sent back only one of them, or in another order, and they part more
than twice as fast as the rays beside them do. Where a lens or a curved mirror brings a beam
together, they part about alike.

The steps add up to how late each ray is. In the order of time, what comes within one pulse
length of the first light of an arrival belongs to it, with the length the pulse has where it
arrives; what is later belongs to the next. The beam is then recorded as one beam for each
arrival, each with its own rays and power. A delay of a whole period of the pulse train counts as well: a modulator tells one pulse from
the next. Each part is timed as the mean over the whole beam plus the part's own delay, so
that a tilt of the element moves both parts and their partner alike.

Light made of two beams exists while both are there. Its pulses carry an offset that makes
up for each ray's own way, so its arrival is path and offset together, whole periods
included: a delay in part of a steady beam does not divide the light it makes with a pulse.
What is made of a pulse in several parts says which of them it came from, also where one ray
emits it for the whole beam, and keeps that through crystals, specimens and fibers.

## Limits

- **How much two pulses overlap is worked out from the duration at the laser**, for parts of
  a beam as for whole ones. Two pulses that a compressor has shortened, or glass has
  stretched, overlap as if it had not. Which arrivals there are is told with the arriving
  duration.
- The beam has to be sampled there by five rays or more, and three pairs of neighbours have
  to share a history. Otherwise, and for a beam drawn as a line, there is one arrival, the
  mean. Glass names a route of its own, and each route counts by itself.
- Beside a wide gap of missing rays, or behind a strong lens, a delay not much longer than
  the pulse can go unseen, or be off by a few micrometres.
- Neighbouring rays that leave an optic at an angle, one through a lens and one beside
  it, are apart in time by less than is known here. Only a delay larger than that
  counts there.
- In a fiber, parts of a beam that come by routes of their own (glass in half of it) and
  less than about a millimetre apart can still be sent on as one.
- Steady light and scattered light have no arrival to tell apart.
- Beams at a specimen are told apart by their gates, with the way to the modulator. Behind one
  that stands after the delay, or at a slant, only the arrival that holds the first ray makes
  sum-frequency light there; a partner beam behind a slanted one counts once for each of its rays.
- The time view of a probe compares whole trains. Where two of them have come through a modulator
  it says that their gates are not compared: they can alternate, although it reads *synced*.
- Anti-Stokes light (CARS) has the pulses of its pump. With a steady pump it is steady, also
  beside a pulsed Stokes beam, in one part or in two.
- An arrival counts as a beam of its own in every way. Steady light gives its share to
  each, as it does to two arms of a beamsplitter, an OPA refuses two pumps, and the focus
  of each part is that of its own rays: half of a beam fills half of the lens.
