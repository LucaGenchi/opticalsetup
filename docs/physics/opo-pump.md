# The pump an OPO converts

The nonlinear crystal's OPO mode and the OPO element. Code: `nextPulseRoute`,
`recordOpoArrival`, `planOpoPumps`, `onePump` and `opoConversion` in
[`sketch/js/raytrace.js`](../../sketch/js/raytrace.js), `opoWaves` and
`opoPulse` in [`sketch/js/parametric.js`](../../sketch/js/parametric.js); tests
[`test/opo-pump.test.js`](../../test/opo-pump.test.js).

## One pulse behind glass

The tracer carries a pulse behind dispersive glass as wavelength samples. Each
stands for a slice of the spectrum, has no width of its own, and converts as a
pump of its own: most samples fall outside a narrow acceptance, and each has
the duration the laser emitted. An oscillator is pumped by the pulse.

A laser's pulse that reaches an OPO by one path is therefore converted as one
pump:

| Quantity | Read from |
| --- | --- |
| centre, for the acceptance and the idler | the spectrum that arrives |
| width, for the output linewidths | the same spectrum's full width at half maximum |
| duration, for the two *Duration set* choices | what a detector in the crystal's place reads: one value for the whole pulse; where a detector reads none, the output has none |
| power | the sum of the samples |
| polarization | the samples' average in power, marked as varying across the spectrum where a Faraday element turned them apart |

At each position across the beam, the sample nearest the centre launches the
whole output with the power of all the samples there. The output is a wave of
the cavity: it is not spread like the pump, and its dispersion is counted from
the crystal.

The scene is traced beforehand to see what reaches each OPO, and again with the
pumps found, until they no longer change: what an OPO leaves for the next one
depends on whether it took the pulse as one. Pumps that do not settle are read
ray by ray. Only scenes with a pulsed laser and an OPO pay for the first trace,
and only those with such a pump for more.

## When it applies

Every one of these must hold. Otherwise each ray converts by itself, as a pump
of its own.

- The light is one laser's own pulse, or the harmonic a crystal made of it. A
  crystal that also mixes two beams there does not count.
- All of it came by the same surfaces, leaving each on the same side, and
  arrives once. The two lenses of a telescope are two surfaces; the pieces a
  parabolic mirror is drawn from are one.
- Those surfaces are glass, lenses, mirrors, filters, dichroics, beamsplitters,
  polarizers, wave plates, isolators, Faraday rotators or ideal compressors.
- It has met dispersion. An unstretched pulse is one ray, or one beam of equal
  rays, already.
- No other light in the band the laser emits reaches the same OPO.
- The samples lie side by side and share the power as their spectrum does; 5 %
  of it may have moved.
- At each position across the beam the colours land within 0.1 mm of one
  another, or within 5 % of the beam's width where that is more. A lens parts
  them by less; a prism parts them within a few centimetres.

## Limits

These convert ray by ray, sample by sample:

- light mixed from two beams (a sum or difference frequency, an amplifier's
  signal or idler), also behind glass, and the harmonic from a crystal that is
  mixing;
- what another OPO made, and the light a crystal or an OPO left unconverted;
- a pulse split in two that meets again at the crystal, and a pump that returns
  to it from a mirror;
- a pulse behind a fiber, also in one arm only;
- a pulse behind an acousto-optic modulator, deflector or tunable filter, a
  switching electro-optic modulator, a chopper, a spatial light modulator, a phase
  plate or phase modulator, a delay line, a grating, a metalens, an etalon, a
  beam displacer, a diffuser or a specimen. The orders and ports of one element
  are different paths;
- colours a prism has spread apart;
- a band with a hole in it, behind a notch or an optic that weakens a part;
- a beam only partly covered by the glass, or whose parts take different
  surfaces, as on the two mirrors of a retroreflector;
- two lasers with overlapping spectra;
- continuous light.

There a narrow acceptance still converts only the samples inside it, and a set
duration is a multiple of the one the laser emitted.

A pulse cut by a filter without any dispersion keeps the duration of its record
for a set output duration.

## Not modelled

Threshold, gain, synchronous pumping and phase matching across the pump's
spectrum: the authored depletion applies to the whole accepted pump, also when
it is chirped. The output's spectrum follows the pump's width only.
