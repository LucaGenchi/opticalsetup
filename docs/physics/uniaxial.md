# Uniaxial crystals and the beam displacer

Step P3 of the Physics in 2D track ([issue #313](https://github.com/LucaGenchi/opticalsetup/issues/313)).
Code: [`sketch/js/uniaxial.js`](../../sketch/js/uniaxial.js) (the crystal),
the `'uniaxial'` case in [`sketch/js/raytrace.js`](../../sketch/js/raytrace.js)
(the element), reference [`validation/reference/uniaxial.py`](../../validation/reference/uniaxial.py).

## Model

A uniaxial crystal has an ordinary index n_o and an extraordinary index n_e
along its optic axis ĉ. A plane wave in it is described by its index vector
**N** = n k̂ (wave normal k̂, index n). At a face the component of **N**
along the face is conserved, so a face only solves for the component q along
its normal m̂.

The crystal's optic axis lies in the drawing plane or perpendicular to it.
In both orientations the drawing plane is a plane of symmetry, so s (out of
the plane) and p (in it) are the two waves at every face and never mix.

| Optic axis | s wave | p wave | walk-off |
| --- | --- | --- | --- |
| in the plane, at α to the face normal | ordinary, n_o | extraordinary, index surface below | in the plane, drawn |
| perpendicular to the plane | extraordinary, n_e | ordinary, n_o | none |

The extraordinary wave with the axis in the plane obeys the index surface

N_c² / n_o² + N_⊥² / n_e² = 1,

N_c the component of **N** along ĉ and N_⊥ the in-plane component across it;
for a wave normal at θ to ĉ this is 1/n(θ)² = cos²θ / n_o² + sin²θ / n_e².
With **N** = N_t t̂ + q m̂ it is a quadratic a q² + b q + c = 0 (J. Lekner,
J. Phys.: Condens. Matter 3, 6121 (1991)):

- a = (m̂·ĉ)² / n_o² + (m̂·ĉ⊥)² / n_e²
- b = 2 N_t [ (t̂·ĉ)(m̂·ĉ) / n_o² + (t̂·ĉ⊥)(m̂·ĉ⊥) / n_e² ]
- c = N_t² [ (t̂·ĉ)² / n_o² + (t̂·ĉ⊥)² / n_e² ] − 1

The energy (Poynting) direction is the normal to the index surface,
Ŝ ∝ (N_c / n_o²) ĉ + (N_⊥ / n_e²) ĉ⊥, and the wave that carries energy into
the side m̂ points to is the root with Ŝ·m̂ > 0, which is 2aq + b > 0:
q = (−b + √D) / 2a. The other root is the wave a face reflects back into
the crystal. D < 0 means the face cannot pass that wave: it is totally
reflected, as the same wave. The walk-off angle ρ between k̂ and Ŝ obeys

tan ρ = ½ n(θ)² (1/n_e² − 1/n_o²) sin 2θ.

**Sign convention:** ρ > 0 when Ŝ lies further from the optic axis than k̂
(a negative crystal, n_e < n_o, such as calcite), ρ < 0 when it lies nearer
(a positive crystal such as YVO₄). The largest walk-off, at tan θ = n_e/n_o,
is tan ρ_max = |n_o² − n_e²| / (2 n_o n_e).

Inside the crystal each beam is drawn along Ŝ and accumulates the phase
index **N**·Ŝ per unit length along it. Leaving into air the tangential
component is kept again; for a block with parallel faces both beams leave
parallel to the incoming light, a distance L tan ρ apart at normal
incidence.

## The beam displacer

`beamdisplacer`: a rectangular block of length L, calcite (Ghosh 1999,
204–2172 nm) or YVO₄ (Lomheim and DeShazer 1978, 488–3390 nm) from the
material catalogue, or custom n_o and n_e (the same at every wavelength,
1.0–3.0, the tracer's limit on an index). Light entering it splits into the ordinary and the extraordinary
wave: the p wave takes the share (1 + s₁)/2 of the Stokes vector (½ for
unpolarized light), the s wave the rest, and each leaves in a pure linear
state. A switching EOM's two states are passed as a polarizing
beamsplitter's ports pass them. Each face applies the element's
per-surface transmission. A broadband ray through a catalogue crystal is
sampled across its band, so each wavelength walks off by its own angle.

The inspector gives, for each wavelength that enters, n_o, n_e, the walk-off
and the displacement at normal incidence, and which output is s and which p.

## Split beams (decision 6)

The two beams are traced as mutually incoherent: their powers add, which is
exact as long as they stay orthogonal where they overlap. Each beam carries
the split it came from and whether it is the ordinary or the extraordinary
beam (`ray.crystalBranches`: the crystal, the incoming light's route, `o`
or `e`), and keeps it through every later element:

| Interaction | What a child inherits |
| --- | --- |
| a split (beamsplitter, PBS, dichroic, grating order, ...) | both children keep the record |
| a recombination (two beams meeting at a beamsplitter) | each output keeps the record of the beam it came from |
| a wavelength conversion (crystal, specimen) | the generated light keeps the record of the light that made it |
| a fiber | the relaunched light keeps it, and the elements met before the fiber; couplings merged in one state carry both records |
| a second crystal | the record grows by the second split |

Each beam's state and the place it arrives are recorded at every element
it reaches, before the element acts (a fiber's input included). After the
trace, from those records and the arrival states — not from the order in
which the tracer met the rays — a reading:

- warns that its **power** can be off by the two beams' interference term
  where both beams of one split meet at it in states that are not
  orthogonal, or where either reached it past an element at which both met
  so. Two beams *meet* where rays of both arrive within 0.1 mm of each
  other (`CRYSTAL_MEET_MM`; at a probe, anywhere along the stretches inside
  its circle) and share wavelengths: beams side by side on one element or
  one detector do not overlap and do not interfere there, nor do beams at
  wavelengths that do not overlap (their cross term averages out of the
  power), while a beamsplitter that recombines them, or a lens that focuses
  both to one point, does;
- warns that its **polarization** is a power-weighted average wherever both
  beams of one split reach it.

Because both beams leave the crystal in s and p, and every crystal in this
2D model has s and p as its waves, a second crystal or a pair of displacers
cannot make them non-orthogonal; a polarizer at an angle, or a half-wave
plate in one beam only, can.

The beams' carrier phase is marked unavailable (`phaseValid` false), so a
camera does not interfere them; it adds their powers.

## Dispersion inside the crystal

A pulse's spectral phase along a straight stretch Δr inside the crystal is
that of the plane wave the ray carries,

ψ(ω) = (ω/c) **N**(ω)·Δr,

where **N**(ω) is that wave at frequency ω: the same tangential index at the
face it entered by (light from air keeps it at every frequency), and at each
face that has reflected it since, the tangential component of the wave
before; its normal component is the root of the face's quadratic with the
principal indices at ω (`waveAtWavelength`). The group delay and the GDD of
the stretch are ψ′ and ψ″ (`crystalStretchDispersion`, central differences
with a step of 2·10⁻⁴ ω). This includes the extraordinary wave's change of
direction with frequency, which changes its index: at oblique incidence that
term is not small (10 mm of calcite cut at 45°, 800 nm, 20° incidence:
624.5 fs² exactly, where the material's GVD along the ray at fixed direction
would give 639.6 fs², 2.4 % more). For a plate it is the exact transfer
function of the plane wave. Each stretch adds its GDD to the ray's
(`ray.gdd`) and the difference of the group delays at the pulse band's edges
to its delay spread, as glass does. Each ray is
dispersed at the wavelength it carries, as in glass: the samples of a pulse
each at their own, a harmonic at the harmonic's. A pulse's GDD is the one of
its centre sample, which a detector and the probe both read, whichever
sample the probe lands on. Where the band that enters (what filters before
the crystal left of the pulse) reaches past the crystal's data, the duration
past it is declared unavailable; so is that of light a crystal or specimen
generated that still carries the record of the pulse that made it (a fixed
line, a specimen's CARS or Raman light), since its own duration is not
modelled. A second or third harmonic has a pulse of its own
(harmonic-pulses.md) and is timed past the crystal like any other. Custom indices are the same at
every wavelength, so they add none.

The probe's optical path and group delay follow the same phase: along a
stretch Δr they grow by **N**·Δr and c dψ/dω, so the extraordinary beam's
index goes with its direction and its walk-off is counted. Past the crystal's
data both are declared unavailable; at their very edge, where only the
derivative needs data that are missing, only the group delay is. Custom
indices give n_g = n. Light that starts inside the block, or crosses a
face within 0.05 mm of its source or of the last element it met (where the
tracer meets no surface), has neither from there on.

The pulse's arrival time is still timed by the optical path (phase index), as
everywhere in the tracer.

## The Gaussian beam inside the crystal

A paraxial beam's spread is set by how the phase per unit length of its
plane-wave components varies across them. With **N** = N_t t̂ + q m̂, over a
normal depth z the beam parameter in the face's coordinates (air units)
grows by −q″ z, where q″ = d²q/dN_t², as it grows by z over z of air at
normal incidence. Measured across the energy direction Ŝ (widths × cos β, β
the angle of Ŝ from the face normal) and along it (distance z / cos β), this
is the isotropic law q(s) = q₀ + s in a medium of index

n_beam = 1 / (−q″ cos³β),

which is the radius of curvature of the index curve at **N**, whatever the
face: for the ordinary wave n_o; for the extraordinary wave
n_o² n_e² (N_c²/n_o⁴ + N_⊥²/n_e⁴)^{3/2} (`beamIndex`). The tracer gives
the Gaussian beam this index inside the crystal. Its companion rays (step G1)
each read their own wave from their own direction (`waveFromDirection`), and
are paired with the central ray by beam (o or e), so the matrix they measure
is that of the crystal; it stays lossless (determinant 1). Past a plate the
beam is that of air over an equivalent length −q″ d cos²i along the beam
(i the angle of incidence), and the waist is unchanged.

This is exact for the paraxial beam in the drawing plane, the only plane the
beam parameter describes (step G1). Out of the plane the extraordinary
beam's spread differs again; that belongs to step G3.

## Not modelled

- Optic axes in other orientations; walk-off out of the drawing plane.
- The Fresnel coefficients of an anisotropic face.
- The two beams' relative phase: their interference and the polarization of
  their overlap (warned where it matters, as above).
- Dispersion past the crystal's data (the duration is then declared
  unavailable), and from a dispersive medium touching the entrance face (the
  tangential index is taken as the same at every frequency).
- The extraordinary beam's spread out of the drawing plane (step G3).
- Absorption, temperature.
- Light that starts inside the block is traced as its ordinary wave (also
  through a total reflection).
- The probe's power and polarization cards add a short line where these
  warnings apply; the full text is the reading's caveat.

## Validation

`validation/reference/uniaxial.py` solves the plane waves in three
dimensions from Maxwell's equations, det(**N****N**ᵀ − |**N**|² I + ε) = 0,
by scanning and bisection, takes the field as the matrix's null vector and
the energy direction as **E** × **H**. It checks the closed form for 72
refraction cases (calcite, YVO₄ and a custom positive crystal; four axes,
three incidences, both waves), the walk-off against the analytic maximum,
and six traced displacers (normal and oblique incidence, both
orientations), all to 1e-7 (the two agree to about 1e-11; the expected file stores nine figures so it regenerates identically on every platform). `test/uniaxial.test.js` covers the element, the
power split, total reflection, light outside the data, broadband sampling,
the record a child inherits and the warnings, including the issue's case: a
half-wave plate at 45° in the s beam only, then a non-polarizing
beamsplitter that overlaps the two, in both arrival orders.
