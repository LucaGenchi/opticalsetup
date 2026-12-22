# OpticalSetup — feature and model details

The detailed reference that used to live in the README, last checked against the
app on 2026-09-29. For the overview, see [the README](../README.md).

## Highlights

- **Progressive workbench detail**: continuous zoom reaches 64×. The 25 mm
  optical-table holes remain visible at overview, then 5 mm and 1 mm sketch
  subdivisions and matching snap precision appear as you zoom in. Optical
  strokes stay fine on screen at close inspection while shapes retain their
  underlying geometry.
- **Direct manipulation**: selecting any component reveals size-backed blue
  edge/corner handles, a rotation handle, and a component-specific purple tuning
  knob. Freeform glass also exposes its blue boundary anchors and purple circular-arc
  nodes. Text annotations render headings, lists, emphasis, code, and links from
  Markdown; place one or double-click it to edit directly on the canvas. Right-click
  offers duplicate, rotate, and delete without leaving the canvas.
- **Instrument-grade inspector**: the panel leads with the selected element's own
  settings, with bounded numeric ranges getting a slider synced to an exact-entry
  field; position and label controls collapse into their own disclosure sections.
- **Light or dark workbench**: follows your system appearance by default, with a
  persistent toggle; the toolbar, palette, canvas, and inspector restyle together
  while exported SVG/PNG keep their original colors regardless of theme.
- **Element palette**: CW and pulsed lasers (line or sized beam, monochromatic /
  broadband / supercontinuum), a dedicated pulsed supercontinuum laser, a point
  source that is either a point emitter or a gas-discharge lamp with its spectral
  lines, and imaging objects; mirrors (flat with reflectivity, convex/concave,
  true parabolic, conic, galvo, polygon scanner, retroreflector); thin lenses,
  conjugated lens pairs, wavelength-aware flat metalenses, thick spherical
  singlets, exact conic/even-polynomial aspheric singlets, editable surface-table
  lens groups (including traced crown–flint achromats), telescopes and
  objectives; dichroics, filters, beamsplitters, Fabry–Pérot etalons and a VIPA;
  polarization optics (polarizers, waveplates, PBS, isolator); gratings, prisms,
  diffusers, glass rods, windows, gas cells and freeform glass/prisms with
  straight or circular-arc sides; wavefront shapers (SLM, DMD, deformable mirror,
  metasurface) with composable optical functions; modulators
  (AOM/AOD/AOTF/EOM/phase modulator/chopper); mechanical pulse-delay lines and a
  signed-GDD pulse compressor; nonlinear crystals (SHG/SFG, THG, supercontinuum,
  OPO), a packaged OPO and a seeded OPA (pump and seed in; amplified signal,
  idler and residual pump out, cascadable into several stages); fibers drawn as
  patch cables, with per-end output specs, physical length and a signed β₂;
  samples, a sample on a piezo stage and phase objects; beam dumps, slits and
  invisible blockers; detectors (photodetector, PMT, camera, power meter,
  spectrometer, polarimeter, wavefront detector, autocorrelator, general
  detector, a focusing human eye, and a linked sensor display); and annotations
  (arrows, text labels, highlights, beam probes, custom boxes, and a canvas-only
  figure frame).
- **Honest capability states**: the component library and inspector distinguish
  simulated elements, elements that need setup, and intentionally diagram-only
  annotations. An unset EOM, nonlinear crystal, or SLM is labeled as needing setup;
  arrows and text labels never affect rays.
- **Pulsed timing**: pulsed lasers animate wavelength-colored packets along the
  traced path. Physical mode uses optical-path delay and the configured repetition
  rate; schematic mode keeps packets visible at workbench scale while detector
  delays remain physical. Gaussian and sech² packet envelopes follow the GDD
  accumulated at their current position, including an authored input-chirp sign;
  flat-top supercontinua use the Sellmeier endpoint group-delay spread. Glass can
  therefore stretch or compress a pulse, and an opposite-GDD pulse compressor can
  return it toward its bandwidth-limited duration.
  Mechanical delay lines add folded optical path, while AOMs
  support square, sine, or sawtooth RF modulation — the square drive by its duty
  cycle, the two continuous ones by a modulation depth. A ramp's rise fraction
  sweeps it from a falling sawtooth through a triangle to a rising one. A square-gated AOM can
  also draw both diffraction orders chunked in opposition, so the switching stays
  visible on a beam drawn as a steady line; it is a drawing choice only, and
  detector readings are identical either way. Detector time traces use an
  absolute vertical axis — full height is one whole source beam — so modulation
  efficiency reads as the contrast it sets: at 0.5 the diffracted order peaks
  halfway while the undiffracted one only falls halfway, in opposition. Playback can be
  paused, reset, and time-scaled. A chopper gates pulse trains in time and draws
  CW light as a chunked on/off pattern matching its duty cycle (in Hz, matching a
  real mechanical wheel), visible identically on the live canvas and in exports.
- **2PP write preview**: a sample holder can be set to photocurable resin. Pulsed
  arrivals leave bounded voxel markers at the traced sample hit while an optional
  2D Y-stage scan translates the mounted sample. It is a visual writing preview,
  not a dose, threshold, curing, or 3D fabrication model. An illuminated resin
  sample can continue into the dedicated Two-Photon Lithography Lab with the
  compatible pulsed-laser settings prefilled. When one objective is
  unambiguously present on the traced path, its NA is transferred too.
- **Detector readouts**: photodetectors, PMTs, cameras, power meters,
  spectrometers, polarimeters, autocorrelators and the eye report signal,
  spectrum, polarization, spot span and pulse timing at their active surface;
  pulsed paths add optical-path delay and path spread. Power is shown in watts
  (W/mW/µW) when the sources that reach the detector carry a configured power,
  and in relative units otherwise, marked partial when only some of them do. A
  spectrometer weighs light from several sources by its watts and plots it per
  nm, or with each source scaled to its own peak in its relative view. A
  data-only sensor display can be linked to any detector and mirrors the live
  output directly on the canvas; its information density adapts to its drawn
  size, while power, sensor-input and view controls live on the instrument
  itself. PMTs include qualitative gain/saturation; cameras conservatively
  integrate continuous traced ray tubes into finite 1D sensor pixels, and can
  resolve supported same-source interference without changing the power when
  the sensor bin count changes. Profile colors show the qualitative wavelength
  mixture at each position.
- **Beam probes**: a probe placed on the canvas reads every beam inside its
  sampling circle — spectrum, wavelength, polarization, power, pulse duration and
  arrival time — without affecting the light.
- **Weak light and leaks**: weak beams are traced and drawn (at a minimum
  visible strength) instead of being dropped. A partial mirror's transmitted
  leak is traced only when its "Trace transmitted beam" option is on; otherwise
  that light is lost. When light runs past the tracer's weak-branch budget or
  its 60-interaction depth limit, affected readings say they are incomplete.
- **Physics that responds**: thin-lens/paraxial transfer, thick spherical singlets,
  conic-plus-A₄/A₆/A₈ aspheric singlets, and multi-element surface tables with
  aperture stops and emergent axial colour, with ray intersections and surface
  normals computed on the true curved surface, and catalogue-glass dispersion,
  spectral band arithmetic at filters, Malus's law, grating equation,
  Sellmeier glass/prism dispersion and second-order pulse GDD, Fresnel
  transmission and polarization at prism faces
  ([docs/physics/prism-fresnel.md](physics/prism-fresnel.md)), cavity round trips
  with partial mirrors (a passive loop's remaining round trips summed in closed
  form), optical parametric oscillation and seeded amplification with photon
  accounting (a stretched seed amplified colour by colour where the pump meets
  it, OPCPA), fiber coupling that relaunches all the power coupled into a fiber
  end, image formation with magnification (arrow / letter F / tree
  objects and their computed images).
- **Examples menu**: pedagogical image-formation setups (telescope, microscope,
  camera + depth of field, Scheimpflug, vignetting...) and laboratory sketches
  (Michelson, Mach–Zehnder, laser cavity, OPO, hollow-core pulse compression,
  OPCPA...).
- **Community section**: propose your own setup for review directly from the
  toolbar; accepted submissions get their own page with a locked, click-to-inspect
  canvas embed, and a "From the community" menu loads them straight into the editor.
- **Paper-ready and animated export**: sketches save/load as `.json` files; figures
  export as SVG/PNG, while pulse and mechanical playback can be captured as a looping
  GIF with a chosen acquisition time, frame rate, and size. An optional resizable
  Figure frame sets the exact export crop and never appears in the exported artwork.
- **Self-contained share links and QR codes**: the Share action compresses the
  current sketch into the URL fragment and copies the link. When the complete URL fits
  in one QR code it also generates a downloadable QR; larger setups keep the link and
  offer a `.json` download instead. Opening a link restores the setup without an account
  or server-side scene storage.
- **Installable and offline-ready**: add OpticalSetup to a desktop or mobile home
  screen as a standalone app. After the first online visit, the workbench and its
  bundled examples continue to load without a network connection; sketches still
  autosave locally in the browser.

## Reflective imaging systems, element by element

**Examples → Reflective Imaging Systems → IR Cassegrain objective — element by element**
opens an editable reflective objective with separate conic primary and secondary,
a real central opening, pupil stops, and a sensor at the computed focus. Its
companion example page explains the illustrative prescription and four control
experiments. The **Conic mirror** palette element supports spherical,
parabolic, elliptical and hyperbolic profiles with exact intersections/normals,
a bounded opening, a selectable coated side, and absorptive reflectivity losses.
It models a 2D surface, not diffraction, a coating spectrum or a commercial
Schwarzschild prescription.

Two telescopes share that category and one geometry, so the only thing
separating them is the shape of two surfaces. The **Gregorian** pairs a
parabolic primary with a concave elliptical secondary beyond the prime focus:
each surface images the one pair of points its own shape images exactly, so the
pair is exact too. The **Ritchey–Chrétien** makes both mirrors hyperbolic and
gives up a perfect axis to cancel coma across the field — the trade behind
nearly every large research telescope. Its example page measures both against a
classical Cassegrain on and off axis.

## Simulation scope

OpticalSetup computes what it shows: rays are traced from the surfaces on the
canvas, dispersion comes from catalogue glass data, and detector readouts are
computed from traced light and the detector model. Every model has stated limits, listed below and on
each component's wiki page, and selected calculations are checked against
independent references (see [validation.md](validation.md)). It is built for designing,
understanding and communicating setups, not as a replacement for dedicated
optical design software: it does not do tolerancing, full lens optimization or
3D analysis. A power reading combines the configured source powers weighted by
the modelled transmission, collection and conversion; it is relative, or marked
partial, when a source has no power set, and it is not a calibrated
measurement. It models ray paths,
power (in watts where sources carry a power figure, relative otherwise), spectral bands, Stokes polarization, thin-lens elements, refractive boundaries, timed pulse trains,
second-order material and compensator GDD, and simple detector responses. Thick
spherical singlets and lens groups use a 2D meridional section with spherical or flat faces;
lens-group readouts follow the same aperture-aware realized prescription as the trace,
including the tracer-safe 0.06 mm air gap used at nominally cemented interfaces. They
do not apply aspheric terms. The dedicated aspheric singlet uses the standard conic sag
plus even A₄, A₆, and A₈ coefficients on either face, with intersections solved
numerically on that surface equation and analytic normals; its paraxial readouts still depend only on vertex curvature. It does not model
  skew rays, diffraction, coatings, cement index, manufacturing tolerances, or
  calibrated off-axis aberrations. Outside the bounded coherent cases below,
  the app does not model carrier
phase or interference; it also does not model diffraction-limited propagation,
higher-order pulse dispersion, arbitrary spectral phase or pulse-shape distortion, or
laboratory-specific calibration. Input chirp is a signed quadratic-phase estimate derived
from duration and bandwidth when its sign is authored; broad flat-top supercontinua instead
use endpoint group-delay spread. A pulse a filter has reshaped is timed from the spectrum
that survives, transformed numerically with the source's quadratic phase plus the path's
GDD, while one effective quadratic phase describes the band (a broad band behind thick
glass, or an etalon's comb, reads unavailable); a filtered supercontinuum is an
assumed-sweep estimate that takes its duration as a linear sweep across its band. Where the phase is unknown, or paths of different dispersion meet at one
detector, the dispersed duration is reported as unavailable rather than derived. Where a
prism or grating turns a pulse's colours apart, the GDD a detector reads comes from the phase
of each colour's traced path (its optical path, a grating's added phase, an ideal lens's
paraxial path), so prism and grating compressors and grating stretchers give their GDD; the
colours must reach the detector through elements whose phase is modelled, or each ray keeps
its glass GDD, and where they still diverge the duration is unavailable
([docs/physics/ray-path-phase.md](physics/ray-path-phase.md)). The pulse compressor box is a
signed lumped-GDD proxy, not a traced grating/prism/chirped-mirror layout.

Fibers also offer an opt-in **Hollow core · argon** model: a bounded scalar
Fourier-envelope calculation with capillary/gas β₂, Kerr self-phase modulation
and loss. Pressure, core diameter and captured laser pulse energy change the
calculated spectrum and temporal field; a downstream GDD compressor can then
shorten the pulse. Open **Ultrashort Pulses → Hollow-core pulse compressor**
for the 100 fs → approximately 47 fs example; its loss is computed from the core by default (ideal smooth silica capillary, Marcatili–Schmeltzer). Outside the solver's bounds the
light continues with argon's linear dispersion only and every downstream
readout is labelled a linear-only approximation; outside the argon data
(468–2059 nm) it continues geometrically with its own caveat. See
[the physics, limits and validation note](physics/hollow-core.md).

Its bounded coherent model applies to sized monochromatic CW sources and,
when enabled on the source, sized pulsed and supercontinuum sources through
explicitly supported ideal surfaces. Broadband fields are combined across their
actual wavelength spectrum, preserving the changed spectrum and integrated
power downstream. Camera pixels and scalar detector apertures integrate supported
broadband overlap with the same spectral model. A combined temporal field is not
reconstructed: pulse duration, autocorrelation and time traces after recombination
are unavailable, and pulse animation stops there. Nonlinear conversion downstream
uses a labelled unconverted fallback; static modulators and a specimen's linear
channels act on the recombined power as on any other beam, and a time gate applies
its labelled average transmission. See
[the model and bounds](physics/broadband-interference.md). Old saved sources
without the new Interference setting load with it off, retaining their results.

The coherent model carries optical path plus the unitary phase of
ideal non-polarizing beamsplitters and fully reflective flat mirrors, groups compatible
fields at a shared recombination surface, and propagates the resulting port intensity
downstream before drawing or measuring it. Camera pixels additionally integrate any
remaining same-source cross terms over their finite aperture, with a limit of eight
overlapping camera-local branches per source and wavelength. Independent sources add
as intensities. An incomplete trace or a route through an optic whose carrier phase is
not represented falls back to conservative deposited intensity rather than inventing a
phase.

**Polarization basis.** Every polarization state, element axis and readout uses one
basis. k̂ points along the ray; ŝ = +ẑ points out of the screen (the canvas's y axis
points down, so the physical axes are x right, y up and z out of the screen);
p̂ = ŝ × k̂ lies in the drawing plane, perpendicular to the ray, so that (p̂, ŝ, k̂)
is right-handed. A linear angle is measured from p̂ towards ŝ: 0° is p, 90° is s. The
field is E(t) = Re{J exp(−iωt)}, the time dependence the optical-path phase already
uses, so a longer optical path adds the phase e^(+ikL). Stokes parameters are
S1 = |E_p|² − |E_s|², S2 = 2 Re(E_p E_s*) and S3 = 2 Im(E_p E_s*). Handedness follows
Born and Wolf: S3 > 0 is right circular, the field turning clockwise as seen looking
towards the source. A waveplate's angle marks its fast axis, the direction of the lower
index; its slow axis lags by e^(+iδ), Goldstein's published retarder matrix, so a
quarter-wave plate with its fast axis at 45° turns linear 0° light into right circular
light. Before step A2 of the Physics in 2D track the app used the opposite sign of δ,
which made the set angle behave as the slow axis and swapped every circular label;
powers through polarizers never changed.

Every specular reflection (plane, curved, conic and D-shaped mirrors, galvo and polygon
facets, DMD, deformable and SLM surfaces, dichroic, beamsplitter and etalon
reflections, reflective grating orders, total internal reflection at faces that do not
follow Fresnel, and the two mirrors of a retroreflector) applies the ideal mirror,
diag(1, 1, −1, −1) on (S0, S1, S2, S3):
ŝ stays out of the screen while p̂ turns over with the ray, so S1 is kept and S2 and S3
change sign. A reflection therefore turns right circular light into left circular light
and one diagonal into the other. Elements that state the outgoing state themselves (a
polarizing beamsplitter's ports, generated light) and diffuse scattering keep their own
rule. The mirror is ideal: the retardance of real coatings and metals (step P8) is not
modelled yet.

Total internal reflection at a face that follows Fresnel (every prism face, and the faces
of a thick lens, aspheric lens, lens group, freeform glass or glass rod set to *Surfaces:
Bare glass (Fresnel)*) uses the Fresnel reflection matrix of step A1 in place of the
ideal mirror (`fresnelReflectionMueller` in `sketch/js/mueller.js`, step P1). No power is
lost, but s and p come back with different phases: p and s, and their incoherent
mixtures (unpolarized light included), remain unchanged; states with nonzero S2 or S3
undergo a retardance, so two reflections at 54.6° in glass of index 1.51 (a Fresnel rhomb) turn
linear 45° into circular light. Glass on per-surface transmission keeps the ideal mirror.
Glass carries no coherent carrier phase in the tracer, so only the polarization state
changes. The model, its sign conventions and its references are in
[docs/physics/prism-fresnel.md](physics/prism-fresnel.md).

An element's axis angle is fixed to the element and set for light crossing it along its
forward direction (left to right before the element is rotated), as the inspector
says. Light crossing it the other way sees the reciprocal element, J_back = Q·Jᵀ·Q with
Q = diag(1, −1) (R. Bhandari, Opt. Lett. 33, 854 (2008)): for a retarder or a
polarizer, the same element at −θ. A round trip through an element and a mirror at
normal incidence therefore has the Jones matrix Q·Jᵀ·J, which is not the inverse of
the forward pass: a quarter-wave plate at 45° returns p light as s light, which is how
a polarizing beamsplitter and a quarter-wave plate send the returning beam to the other
port. The ideal isolator gate is non-reciprocal by construction; it leaves the state
unchanged in its forward direction and blocks the other.

Coherent fields that meet at a beamsplitter are combined only with fields that leave
the same port in the same polarization state. Orthogonal states (two pure states at
opposite points of the Poincaré sphere) add their powers exactly; the polarization of
their sum depends on their relative phase, which the ray does not carry, so the reading
shows their power-weighted average and says so. States that are neither identical nor
orthogonal would interfere in part: the beamsplitter adds their powers, but each field
carries on with its own state and phase, so a reading that rebuilds the fields of every
path it integrates (a camera with interference on, a broadband source's spectral
reconstruction) still weights their cross term by the overlap of the two states; a
reading that does not keeps the added powers and says so.

The Stokes vector does not carry the field's overall phase, and the mirror does not
keep it for every state: diag(1, −1) leaves p alone and turns s over. A reflection
therefore also adds that sign to the coherent phase (π for every linear state except
p, in the representation (cos θ, sin θ) with θ in [0°, 180°) that cameras use), and a
fully reflecting mirror no longer adds a separate π for every state. Between arms with
the same number of reflections nothing changes; between arms that differ by one, s
light keeps the fringe it had before step A2 and p light now has the opposite one, as
the reflected field vectors require. Two
arms that differ by one reflection (a flat fold in one, a two-mirror fold in the other)
return diagonal or circular light in orthogonal states, so such light makes no fringes
there, while p or s light does.

A point source's rays are caught within its capture range (1 m by default, 110
mm to 100 m; 165 mm for a sketch saved before the control existed). What catches
them is set on the source ("Caught by"). By default ("Any optic") it is every
optical element: the first traced surface a ray meets within the range acts on
it as on any light, so glass refracts it, a filter filters it and a bare
detector reads it. A lens, a mirror, a detector (every element of those three
palette groups) or a fiber tip collects the light, and what leaves a lens or
mirror is ordinary light at any distance. Any other optic hands on light that is
still the source's diverging emission: every branch leaving it keeps only the
range that is left, as the light leaking through a partial mirror does. The
housing of another light source does not catch the rays. Light that nothing
catches is drawn as a glow fading within 110 mm (never further than the range
left) and reaches no detector. "Collectors" lets only those collectors catch: an
optic in front of one acts on the light, and an opaque one hides it. Sketches
saved before this choice existed open with the rule they were drawn with, shown
as "Lenses & mirrors": the same, except that a detector does not collect. Either
way the range is a drawing convention for how far an isotropic emitter stays
visible, not attenuation or an inverse-square law: caught light arrives at full
ray weight.

The metalens is a zero-thickness paraxial phase-gradient proxy rather than an
electromagnetic metasurface solver. In chromatic mode its focal length follows the
ordinary diffractive relation `f(λ) = f₀λ₀/λ`; broadband light is sampled into the
same wavelength rays used by gratings and prisms, so the axial color appears in the
traced geometry. Idealized achromatic mode holds one focus inside a configured band
and returns continuously to diffractive behavior outside it. Focusing efficiency is a
user-set power fraction. The model does not derive efficiency, nanopillar geometry,
group-delay feasibility, polarization conversion, PSF, MTF, Strehl ratio, diffraction-
limited spot size, field angle, aberrations, or fabrication tolerances.

The AOM, AOD, and AOTF are separate user-facing tools built around a shared
qualitative acousto-optic interaction. The AOD couples RF frequency to a calibrated
angular scan range, scales that deflection with wavelength, and can animate triangle
or sawtooth scans. Neither it nor the AOM applies the optical frequency shift: at
7.6e-5 nm for 80 MHz at 532 nm it is far finer than the nearest-nanometre resolution
every wavelength readout here uses, so the AOM has no drive-frequency control. Light that
returns through an AOM or AOD it has already passed is diffracted in reverse: a first order
sent back leaves along the incident line, a zeroth order sent back along the first order's.
Light going forward is always turned by the angle set, also after such a return.
The AOD's centre
angle and scan range are user-supplied device specifications; the model does not
derive them from a crystal cut, acoustic velocity, transducer geometry, RF power,
or Bragg-efficiency curve.

Paraxial image markers do not account
for downstream clipping. Animated pulse packets are qualitative playback aids. SVG
and PNG exports remain static and deterministic; GIF exports capture that illustrative
playback rather than claiming a calibrated high-speed recording.

The 2PP resin preview records pulsed ray arrivals at the stage sample plane and
shows their positions in the moving 2D sample. It does not calculate focal volume,
two-photon absorption, threshold dose, cure kinetics, voxel overlap, or a hidden
third axis. Photocurable resin can optionally generate a two-photon fluorescence
channel without disabling the write preview. It is off for existing saved resins,
and fluorescence does not create extra voxel marks or measure polymerization.

Incoherent specimen signals (fluorescence and spontaneous Raman) emit one fan
per arriving excitation branch, placed on a surviving sampling ray nearest the
beam centre and weighted by the combined excitation that reached the specimen.
Clipping a pump edge does not extinguish a still-illuminated specimen. Each
channel offers 12–48 emission rays over 360° (per line for Raman), sharing a fixed
emitted weight across the fan. The legacy defaults are 20 for fluorescence and
14 per Raman line. Angular sampling is denser near the excitation axis, so
collection readings can change with resolution; this is not calibrated isotropic
radiometry. The two-photon label imposes the photon-energy/wavelength rule,
not a cross-section, lifetime, bleaching, or curing model; its focal response is
the optional thin-layer estimate below.

In a tightly focused microscope, linear signals (fluorescence, spontaneous Raman)
come from the whole illuminated cone, while nonlinear ones (multiphoton
fluorescence, harmonics, CARS, SRS) are concentrated near the focal region,
because they scale with a power of the intensity. Nonlinear generation does not
itself need a focus; an intense unfocused or speckle beam also drives it.

Specimens are layered (`sampleLayout`, `sampleLayers` in `sketch/js/elements.js`):
a sandwich (glass, active layer, glass; the default, 1.5 / 2 / 1.5 mm), a sample on
a slide (the active layer on the top or bottom face of one glass) or a cuvette
(glass all round, the inside active); the stage offers slides and sandwiches.
Glass thickness is 0.1–10 mm and the active layer 0.1–20 mm. The glass is
passive: no emission and no refraction. A specimen saved before layouts (a thin
sheet `thickness` thick, emitting where the beam crossed its mid-line) loads as
a sandwich of the same total thickness, a third glass on each side and a third
active (`migrateThinSpecimen`, through the definition's `migrateParams` hook in
`sketch/js/state.js`); each linear channel's efficiency becomes the
per-millimetre value 1 − (1 − eff)^(1/L) that gives the old total over that
layer at normal incidence, and nonlinear efficiencies are kept. A
per-millimetre efficiency cannot pass 1, so a very high old efficiency on a
very thin old specimen rounds up: above about 0.975 at the thinnest, 0.3 mm
(a 0.1 mm active layer), the converted total is 1 rather than the saved value. The specimen's
surfaces are its active layer's mid-line and its two side edges, so a ray
crossing the layer through a side is seen too; a ray already inside the
specimen (its branch last went through it and it starts within the active
layer) passes its other surfaces without interacting again; light that left
and comes back, off a mirror, interacts again, and its returning beam is
recorded as a separate crossing. It emits along each ray's straight path through that layer
(`volumeCrossing` in `sketch/js/raytrace.js`):

- Linear channels: evenly along the path, spots aimed at 0.5 mm apart
  (`SPOT_SPACING_MM`; one spot for a path no longer than that). A crossing
  never has more than `MAX_SPOTS` = 16, so a longer path has them further
  apart: a 20 mm path with the focus in its middle gets 15, 1.33 mm apart.
  When the beam's focus lies on
  the path, the spots are placed so that one sits exactly at the focus (what a
  confocal pinhole images), each carrying the stretch of path nearest to it.
  Their efficiency is per millimetre: the path converts 1 − (1 − eff)^L
  (`linearPathFraction`).
- Nonlinear channels follow the beam's focus. The probe pass records where
  each sampling ray of a beam crosses the specimen; `bundleFocus` in
  `sketch/js/sectioning.js` finds the plane of least spread along the beam
  axis, the convergence NA from the rays' angular spread, and an ideal
  Gaussian focus in air: w0 = λ/(π NA), zR = π w0²/λ. Only the part of the
  path where the intensity is at least 1/1000 of the focus's (|z| ≤ 31.6 zR)
  emits (`volumeEmissionPoints`); each piece is weighted by the exact
  integral of (1 + (z/zR)²)^−(n−1) over it, divided by the integral over
  |z| ≤ 31.6 zR, so the shares add up to the part of the focal signal the
  layer holds: exactly 1 for a focal region inside a thicker layer, less for
  a thinner layer or a focus just outside it, 0 for a focus more than
  31.6 zR from the layer. Orders: 2PEF, χ⁽²⁾ (SHG
  and SFG) and SRS 2; 3PEF, THG and CARS 3. Coherent forward and backward
  signals and the SRS transfer depth are scaled by the same share and leave
  from the point of each path nearest the focus; their optical path is the
  hit's shifted to that point (`oplShift`).
- Without a focus — a collimated or one-ray beam, or speckle (rays marked by
  a diffuser) — nonlinear channels emit evenly along the path, at the same
  spacing, with their full efficiency, and coherent signals leave from the
  exit and entry faces.

Incoherent light (fluorescence, Raman) is never marked as speckle, even
behind a diffuser or driven by a speckled beam. The *Focus inside* readout lists
each beam whose focus lies inside the active
layer (wavelength, distance into the layer from the entry face, zR) and is
hidden otherwise. The glow drawn from each spot is in proportion to its
strength. The 1/1000 limit is illustrative. Not included: aberrations, the
specimen's index and refraction, scattering, excitation absorbed along the
path, high-NA vector effects and the Gouy phase of coherent signals.

Standalone objectives are set by effective focal length (EFL) — the focal length of
the whole assembly as one equivalent lens — plus a working distance
(up to 40 mm, or the EFL if that is longer — long-working-distance designs genuinely
have a working distance longer than their EFL),
a front aperture, and a rated NA. The inspector offers a list of starting points from
5× to 100× in dry, water-immersion, oil-immersion and long-working-distance groups;
exact values live in a collapsed Advanced parameters section. These are plausible
catalogue-shaped specs, not manufacturer prescriptions, and EFL is not an unrestricted
canvas-drag control. Magnification is reported from EFL against a 200 mm
reference tube lens rather than typed in, because it belongs to the objective plus
whichever tube lens is actually in the sketch. The equivalent refracting plane sits at
`front tip + WD − EFL` and can lie outside the drawn barrel for long-working-distance
designs. It is an equivalent plane, not a physical glass surface. Collimated light focuses exactly
one working distance past the tip, an external tube lens produces the reported
magnification, and the back focal plane one EFL behind the plane is a real traced
conjugate that light focused on leaves collimated. Nothing is drawn at that plane; an
objective is an opaque barrel. Rated NA is the back pupil (2·f·NA) and is the aperture
stop, placed at the back focal plane where an infinity objective's entrance pupil
belongs: a beam that fills it converges at the rated angle, a beam that overfills it
loses the overflow to the barrel, and the inspector reports both the pupil fill and the
smaller effective NA an underfilled pupil actually delivers. The designed front medium
(dry/air capped at NA 0.85, water 1.27, oil 1.49, or a custom index) sets the index and
the NA ceiling, and gives the object-side acceptance half-angle `asin(NA/n)`; it never
rewrites working distance. The pupil is a paraxial stop in a thin-lens tracer, so a beam
filling it converges at `atan(NA)` rather than the sine-condition `asin(NA/n)` the rated
half-angle quotes — close at moderate NA, separating near the ceiling — and the single
plane is a first-order stand-in for a compound prescription, not the real internal
conjugates.

A non-air objective derives an exported immersion bridge to the nearest compatible
sample, stage-mounted sample, or facing fiber end; a moving stage carries that same
target while it remains aligned and in range, then disconnects rather than jumping
elsewhere. Cubic Bézier sides join the objective's front-aperture edges to the contacted
face to suggest a meniscus. That boundary is deliberately schematic: it does not move
components, solve wetting or surface tension, refract rays at the liquid boundary, or
model cover glass, index mismatch, focal shift, or immersion aberrations.

Freeform glass is a directly editable boundary of straight segments and exact
three-point circular arcs with constant index or selectable catalogue-glass
Sellmeier dispersion. Catalogue glass accumulates GDD from the actual traced distance;
the curves do not add absorption, temperature, or coating behavior. The model also
supports a choice of surfaces, per-surface transmission (a percentage, like every other
optic's transmission efficiency) or bare glass (Fresnel transmission for s and p at the
traced angle), source-inside handling, and total internal reflection. Two glass bodies
must not be placed in contact: the tracer cannot resolve interfaces closer than
0.05 mm and silently skips one of them, so leave at least 0.06 mm between them — the
inspector warns when anything is closer.
Clicking adds a straight anchor; pressing, dragging, and releasing adds a point on
an arc plus its next anchor. Exact corner hits stop safely because their surface
normal is ambiguous. Nested or overlapping glass bodies are not surface-merged,
and the model does not trace the light a face reflects, coatings, stress birefringence,
phase, or manufacturing tolerances.

## Site structure

The repo root is a static marketing/SEO landing page (`index.html`,
`robots.txt`, `sitemap.xml`); the actual app lives under `sketch/`
(`sketch/index.html`, `sketch/js/`, `sketch/css/`). Both are plain static
files with no build step.

Four more static sections live alongside the app, each generated from a
content file rather than hand-written HTML:

- `wiki/` — one page per component covering its real-world physics and
  exactly how OpticalSetup simplifies it, generated by
  `tools/build-wiki.mjs` from `tools/wiki-content.mjs`. Every visible registry
  component has an article; new components must include one before rebuilding.
  Keep each article's `summary` to a complete 10–28 word introduction (at most
  190 characters). The index cards, page introductions, and social previews
  share this copy; detailed behavior belongs in the article sections. Icons,
  palette order, and categories continue to follow the component registry.
- `example-setups/` — one page per curated Example with real-world
  background, a plain statement of what the model does and does not compute, and
  references, generated by `tools/build-examples-pages.mjs` from
  `tools/examples-content.mjs`. (Named `example-setups/`, not `examples/` —
  the source scene files live in `Examples/`, and the two names collide on
  any case-insensitive filesystem, macOS included.)
- `community/` — one page per approved community submission, generated by
  `tools/build-community.mjs` from `community-submissions/*.json`; the only
  section with an automated publish pipeline (see
  `docs/community-setup-review.md`), since it's the only one accepting
  outside submissions.
- `calculators/` — one interactive page per physical model (the first is the
  optical parametric amplifier), generated by `tools/build-calculators.mjs`
  from `tools/calculators-content.mjs`. Each page's inputs, results and
  graphs come from a DOM-free module next to it (`calculators/<slug>/`) that
  calls the app's own functions, so a number checked there is the number the
  app computes; the text below states the model, the formulas, the precision
  and the references. `calculators/assets/calculator-kit.js` holds the shared
  form and chart code for the next calculators. After editing the content,
  run `node tools/build-calculators.mjs`; the test suite (and CI) fails if a
  committed page is out of date.

Every wiki, example and community page links to a locked, click-to-inspect embed of the
actual live canvas (`sketch/?demo=`, `?example=`, or `?community=`). After
editing any of the content files, or adding/removing an `Examples/`
or `community-submissions/` entry, rebuild the relevant generator(s) and
finish with `node tools/build-sitemap.mjs`, which assembles the combined
`sitemap.xml` from the wiki, calculators, community and example sources.
