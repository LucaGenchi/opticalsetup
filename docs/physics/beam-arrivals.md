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
the place where it met it, and each ray once. That is only so for what the others come to in
the same direction, with no turn before it that this ray has not made: what a mirror sends
back, or round, to an optic says nothing about the way out. Light that comes through the probe
again counts with the light on its way out.

The steps add up to how late each ray is. In the order of time, what comes within one pulse
length of the first light of an arrival belongs to it, with the length the pulse has where it
arrives; what is later belongs to the next. The beam is then recorded as one beam for each
arrival, each with its own rays and power. A delay of a whole period of the pulse train counts as well: a modulator tells one pulse from
the next.

At a crystal, a specimen or an OPA port each part is timed by its own rays, as any beam is.
On a tilted element its side of the beam comes earlier or later than the other, and so does
the partner there: the two are compared where they meet
([overlap in space](beam-overlap.md)), so a tilt changes nothing. A fiber and a probe have no
such place, and there a part comes with the whole beam plus its own delay.

Light made of two beams exists while both are there, and each ray makes it where it crosses
the element: on a tilted one, the later it gets there the later the light leaves. So the new
light runs beside the pulse that made it, and still meets it in the next crystal, whichever of
the two beams comes in pulses. Its pulses carry an offset that makes
up for each ray's own way, so its arrival is path and offset together, whole periods
included: a delay in part of a steady beam does not divide the light it makes with a pulse.
What is made of a pulse in several parts says which of them it came from, also where one ray
emits it for the whole beam, and keeps that through crystals, specimens and fibers.

## Limits

- Which arrivals there are is told with the arriving duration, from the glass, filters and
  compressors on the way; the path phase of a prism or grating compressor is left out there. How
  much two pulses overlap follows from [the pulses as they arrive](beam-overlap.md), for parts of
  a beam as for whole ones.
- The beam has to be sampled there by five rays or more, and three pairs of neighbours have
  to share a history. Otherwise, and for a beam drawn as a line, there is one arrival, the
  mean. Glass names a route of its own, and each route counts by itself.
  For an argon capillary behind a fiber, light with too few rays to tell is not one pulse
  where rays that met different things are apart by more than the pulse is long
  (`mayArriveApart`): its Kerr model declines it, on the safe side.
- Beside a wide gap of missing rays, or behind a strong lens, a delay not much longer than
  the pulse can go unseen, or be off by a few micrometres.
- Neighbouring rays that leave an optic at an angle, one through a lens and one beside
  it, are apart in time by less than is known here. Only a delay larger than that
  counts there.
- In a fiber, parts of a beam that come by routes of their own (glass in half of it) and
  less than about a millimetre apart can still be sent on as one.
- Steady light and scattered light have no arrival to tell apart.
- The time view of a probe compares whole trains. Where two of them have come through a modulator
  it says that their gates are not compared: they can alternate, although it reads *synced*.
- Anti-Stokes light (CARS) has the pulses of its pump. With a steady pump it is steady, also
  beside a pulsed Stokes beam, in one part or in two.
- An arrival counts as a beam of its own in every way. Steady light gives its share to
  each, as it does to two arms of a beamsplitter, an OPA refuses two pumps, and the axis,
  width and focus of each part are those of its own rays: half of a beam fills half of the
  lens, and stands beside a partner on the axis. With a steady partner, for which the delay
  itself does not matter, the two parts can therefore make less or more light than the whole
  pulse, exactly as where glass in half of the beam sets them apart.
