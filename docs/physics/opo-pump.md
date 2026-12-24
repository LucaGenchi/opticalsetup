# The pump an OPO converts

The nonlinear crystal's OPO mode and the OPO element. Code: `recordOpoPump`,
`planOpoPumps`, `pumpBand` and `opoConversion` in
[`sketch/js/raytrace.js`](../../sketch/js/raytrace.js), `opoWaves` and
`opoPulse` in [`sketch/js/parametric.js`](../../sketch/js/parametric.js); tests
[`test/opo-pump.test.js`](../../test/opo-pump.test.js).

## Why the pump is gathered first

The tracer carries one pulse as many rays: positions across a wide beam and,
behind anything dispersive, wavelength samples that each stand for a slice of
the spectrum and have no width of their own. An oscillator does not convert
colours one by one. Its pump is the pulse, so the pump is gathered in a
planning pass, before the rays that are drawn and measured are traced, and
every ray then converts as its share of that pump.

A train is what one source and one pulse record send to the crystal in one
pass. A harmonic and the fundamental beside it are two trains, and so are a
pump and its return after a mirror, whether or not the first pass converted.

Two arms of one pulse that do not meet at the crystal are two pumps, one after
the other. Each is judged by its own centre and lasts as long as it does alone.
Whether they meet is the mixing crystal's rule: an overlap of their Gaussian
envelopes of 2 % or more. Arms that meet are one pump, also where each holds a
part of the spectrum. Arms are copies of a beam: the parts of one wide beam,
one of them through glass, are one pump without a single duration.

Light made from two beams at once (a sum or difference frequency, an amplifier's
signal or idler) belongs to that pair of beams. Two such beams are two trains
even where they share a laser and arrive together, and each is judged by its own
centre. They stay two through a fiber, however close their wavelengths, and what
an OPO makes of them reads as two trains on a detector and as two beams on a
probe, each with its own duration.

What an OPO makes can pump the next one, so planning repeats until no pump
changes. Light a specimen or a mixing crystal generates is planned last, once
what reaches those is known, and the crystals that mix beams are told of it
too: both beams of a pair must know of each other, or one gives power the other
never lost. A crystal's own light, and light made from it, is no partner in its
mixing. A partner's share is counted in power, so a beam drawn as many rays is
one beam. A beam gives only the pulses that the gates of both beams let through
together: a steady beam loses nothing to a pulse that a closed gate stops, and
such a pair takes no share from the others. A pair that a gate lets through part
of the time asks for its full share, so the others get theirs as if it were
always there. Mixed
light has the history of both its beams, so an OPO that made either does not
take it for a pump. One crystal can make a colour from two pairs, only one of
them with light of an earlier crystal: those are two beams, and only that one is
the earlier crystal's own light if it returns there.
A fiber keeps them apart too, and the arms of a split beam, and the parts a
filter cut. A gas-filled capillary computes one envelope of one light only: where
it receives several (two colours, two arms, two gate patterns), each goes on by
itself with the capillary's loss. What a fiber relaunches can be on its way back to
a crystal it has crossed, so a bench with a fiber and a mixing crystal is always
planned again.
The number of repeats is limited (four per OPO and
one more); an OPO whose pump was still changing at the limit says so in its
panel.

Some benches with mixing crystals have no answer. A partner takes its full share
however weak it is, so a mixed line can use up, in a second crystal or on its way
back through the first, the light it is made of: it exists only while it does
not. Planning then returns to a state it has been in. The crystals whose beams
changed in that cycle mix nothing, also one that only receives the changing
light, and planning goes on without them; their
second harmonics are drawn as usual, and no power is made or lost. The panels of
those crystals and every detector say that mixing was left out. The same happens
if no cycle closes within four repeats per mixing crystal and four more.

## One pump

| Quantity | Read from |
| --- | --- |
| centre, for the acceptance and the idler | the arriving spectrum: the profile's own centre while the samples still share out its power as it does (5 % of the power may have moved), otherwise the power-weighted centre of what arrives |
| width, for the output linewidths | the same spectrum's full width at half maximum |
| duration, for the two *Duration set* choices | what a detector in the crystal's place reads of the train: after the glass, compressors and filters on the way, one value for every ray |
| power | the sum of the samples behind their gates: reflection losses and closed gates lower it, nothing else |

The output is a wave of the cavity, not of the pump's colours. At each position
across the beam, the sample nearest the pump's centre launches the whole
output with the power of all the samples there. The output is therefore not
spread like the pump, its dispersion is counted from the crystal, and it
carries none of the pump's delays.

`Transform-limited` outputs take their duration from their own bandwidth and
do not ask for the pump's. An output of zero linewidth has no such limit and
keeps a set duration, so there the pump's counts.

A gate (an AOM, a chopper) can fall on a stretched pulse so that some of its
colours pass and others do not. Each sample then counts with the average power
its own gates let through, for the centre, the width and the power, and a
sample a gate shuts out is no part of the pump. The gates keep the share they
let through of the pump (`metWidthFs` in the output's gates), also when the
output lasts longer than the pump did. Along a chain of OPOs each generation of
light keeps its own gates (`metStage`), also when two generations last equally
long.

The output has one gate pattern, that of the sample that launches it, with the
average power of all of them. Where two gates pass some colours on one set of
pulses and the others on another, the average is right but which pulses carry
it is not: do not read pulse picking or pulse-by-pulse timing behind such an
OPO.

A metalens and a fiber hand a sample on as a single wavelength, which the
elements behind them treat as a line. The slice of the spectrum it stands for
stays with it for the OPO, cut where a filter's edge falls inside it. A crystal
that doubles such a sample hands the slice on to the harmonic, and the samples
of one pulse do not mix with each other there.

What such samples make with another beam (a sum or difference frequency, a
specimen's anti-Stokes line) is one pump too. Each mixed line keeps the slice of
the mixed band it stands for: the sample's own, each frequency added to the
partner's or taken from it. The partner's width adds in quadrature, as it does
without the glass. A mixing crystal does not share its light over the samples as
the spectrum does, so the centre and width come from the slices and from what
the elements behind the crystal let through, not from the lines' powers. The
duration is the lines' where all of them read the same and the whole band
arrives; behind a filter that cut the band, or behind glass, it is unavailable. The
signal and idler an OPO makes are whole new spectra: a filter cuts them into
bands, which mix, as it does a laser's.

## Cut and spread bands

- **A band-pass, long-pass or dichroic** leaves one band, with the centre and
  width that are left.
- **A notch** leaves one pump with a hole in it, as long as the hole is no
  wider than the wider of the two bands right beside it. The limit is a convention.
  Its reason is continuity: a hole of vanishing width must not turn one pump
  into two of twice the duration.
- **Bands further apart** (two lines an AOTF picks from a continuum) are
  separate pumps, each judged by the acceptance and each making a train of its
  own. The panel shows the strongest that converts.
- **Colours a grating or prism has spread apart** still make one output if the
  crystal catches them. The pump has no single duration there, so neither has
  an output whose duration is set as a multiple of it. A crystal that catches
  part of the fan is pumped by that part.
- **An etalon's comb** is not timed, so it sets no duration. Behind glass the
  comb is known sample by sample only, and the width is that of its envelope:
  an output *as wide as the pump* is wider there than in front of the glass.
- **Behind a metalens** a pulse is five lines, and a filter passes or stops each
  whole. The centre and width of a band cut there are as coarse as that.

Where the pump has no duration, the panel, a probe and a detector all give the
output's as unavailable, with the reason.

## Not modelled

Threshold, gain, synchronous pumping and phase matching across the pump's
spectrum: the authored depletion applies to the whole accepted pump, also when
it is chirped or spread out. The output's spectrum follows the pump's width
only, as before.
