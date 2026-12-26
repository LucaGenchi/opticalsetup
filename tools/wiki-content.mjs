// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Structured content for the OpticalSetup wiki. One entry per visible
// component. `tools/build-wiki.mjs` turns this into static pages, pulling
// the live icon and current defaults straight from the component registry
// so the wiki can never silently drift from what the app actually ships.
//
// Every claim under `inOpticalSetup` must be verified against the actual
// implementation (js/raytrace.js, js/polarization.js) before it's written
// here — see the physics verification pass in the branch's history.
//
// Citations: whenever a factual claim in the prose needs a source, cite it
// inline, academic-style, with `cite(n)` or `cite(n, m, ...)` at the point
// the claim is made, e.g. `...sub-arcsecond alignment tolerance${cite(1, 2)}.`
// The numbers are 1-indexed positions into that entry's own `citations`
// array; each renders as a clickable [n] linking to the matching numbered
// entry in the page's "References" section (built by build-wiki.mjs). Use
// `resources` instead for general further-reading links not tied to one
// specific claim.
function cite(...nums) {
  return `<sup class="cite">[${nums.map(n => `<a href="#ref-${n}">${n}</a>`).join(',')}]</sup>`;
}


// Wiki subjects that are drawing tools rather than registry components. A
// fiber is a path in state.beams, so it has no registry svg() or metadata to
// read — it supplies its own icon and tagline here instead.
export const wikiToolSubjects = [
  {
    type: 'fiber',
    label: 'Optical fiber',
    tagline: 'Routes light along a drawn path between two connectorized ends, with its own acceptance angle, loss, and output cone.',
    icon: `<path d="M -20,6 Q -4,6 0,0 Q 4,-6 20,-6" fill="none" stroke="#e8a800" stroke-width="4" stroke-linecap="round"/>`
      + `<g transform="translate(-20 6) rotate(-20)"><rect x="-11" y="-5" width="11" height="10" rx="1.5" fill="#4d565f"/><rect x="-15" y="-2.5" width="4" height="5" fill="#8d98a5"/></g>`
      + `<g transform="translate(20 -6) rotate(160)"><rect x="-11" y="-5" width="11" height="10" rx="1.5" fill="#4d565f"/><rect x="-15" y="-2.5" width="4" height="5" fill="#8d98a5"/></g>`,
  },
  {
    type: 'barefiber',
    label: 'Bare fiber',
    tagline: 'The same guided path with the connector plugs omitted and flat-cleaved ends, for custom laboratory assemblies.',
    icon: `<path d="M -20,6 Q -4,6 0,0 Q 4,-6 20,-6" fill="none" stroke="#e8a800" stroke-width="4" stroke-linecap="butt"/>`,
  },
];

export const wikiEntries = [
  {
    type: 'cwlaser',
    summary: "Emits a steady, collimated beam with a chosen wavelength and power, for tracing continuous illumination through an optical setup.",
    title: 'CW Laser',
    category: 'Sources',
    realWorld: {
      html: `
        <p>Laser technology occupies a central position within photonics because laser
        light exhibits several properties that distinguish it from conventional light
        sources, beyond simple monochromaticity. A laser beam is characterized by high
        spatial coherence, which permits propagation over considerable distances with
        minimal divergence — frequently limited only by diffraction — and allows the beam
        to be focused to a very small spot, yielding a correspondingly high intensity.</p>
        <p>This coherence typically extends to the temporal domain as well: a
        continuous-wave laser emits within a very narrow spectral bandwidth, in contrast
        to sources such as incandescent or gas-discharge lamps, which radiate across a
        broad spectral range. Emission is steady rather than pulsed: the output power a
        detector reads is the same at every instant.</p>
        <p>The theoretical foundation for the laser predates its experimental realization:
        Townes, Schawlow, Basov, and Prokhorov independently developed the theory of
        stimulated emission as a mechanism for light amplification, building on the
        microwave maser Townes had demonstrated in 1953 — the concept was initially termed
        the "optical maser" before "laser" became standard usage. Theodore Maiman first
        realized this theory experimentally in 1960, constructing the first laser: a
        pulsed, lamp-pumped ruby crystal. The same year saw two further milestones: the
        helium–neon laser, the first to operate with a gaseous gain medium, and the first
        semiconductor laser diode.</p>
        <p>Real laser beams are not perfectly collimated: they exhibit Gaussian
        propagation and diverge with distance. For a beam of waist radius
        <span class="w">w₀</span>, the far-field half-angle divergence is given by</p>`,
      formulas: [
        { tex: '\\theta \\approx \\frac{\\lambda}{\\pi w_0}', caption: 'Far-field divergence half-angle of a Gaussian beam (small-angle, TEM₀₀ mode).' },
        { tex: 'E_{\\text{photon}} = \\frac{hc}{\\lambda}', caption: 'Photon energy — why shorter wavelengths (blue, UV) carry more energy per photon than longer ones (red, IR).' },
      ],
      html2: `
        <p>These properties originate from stimulated emission within a resonant cavity:
        a gain medium bounded by two mirrors amplifies a specific wavelength on each round
        trip, while losses — mirror transmission, absorption, scattering — deplete it.
        Above threshold, the pump rate at which round-trip gain first equals round-trip
        loss, the cavity sustains the stable, highly monochromatic, spatially coherent
        beam described above.</p>
        <h3>Coherence length</h3>
        <p>No real laser is perfectly monochromatic. The emission occupies a finite
        linewidth, and the physical meaning of that linewidth is that the optical phase
        drifts: predict the phase far enough ahead and the prediction stops being right.
        <em>Coherence length</em> is the distance over which the phase stays predictable —
        formally the coherence time times the vacuum speed of light${cite(1)}.</p>
        <p>It matters because it decides whether an experiment sees fringes. Split a beam,
        send the halves down two arms and recombine them: the two waves can only interfere
        if the one arriving from the long arm still remembers the phase of the one from the
        short arm. Make the arms differ by much more than the coherence length and the
        fringes vanish, leaving the ports simply to add their powers${cite(1)}. The same
        constraint sets how deep a hologram can be recorded, and how far apart the two arms
        of an interferometric sensor may be.</p>
        <p>Linewidth and coherence length are inversely related, though the exact prefactor
        depends on the lineshape and is not universal${cite(1, 2)}. For the Lorentzian spectrum produced
        by a random walk of the optical phase, the expression is${cite(1)}</p>`,
      formulas2: [
        { tex: 'L_{\\text{coh}} = c\\,\\tau_{\\text{coh}} = \\frac{c}{\\pi\\,\\Delta\\nu}', caption: 'Lorentzian lineshape: the distance at which the coherence function falls to 1/e, for a FWHM linewidth Δν. The literature often quotes this without the π when only an order of magnitude is wanted.' },
      ],
      html3: `
        <p>The span across real sources is enormous. A stabilised single-frequency
        solid-state laser at 10&nbsp;kHz linewidth reaches roughly 9.5&nbsp;km; systems
        built for optical clocks, stabilised below 1&nbsp;Hz, exceed 300 000&nbsp;km. A
        laser diode is far shorter, limited by phase noise from spontaneous emission in a
        short, strongly out-coupled resonator. At the opposite extreme, the superluminescent
        diodes used for optical coherence tomography are made <em>deliberately</em>
        broadband — tens of nanometres — precisely because a coherence length of a few
        micrometres is what gives that technique its axial resolution: only light returning
        from one narrow depth can still interfere with the reference${cite(1)}.</p>
        <p>Two cautions are worth carrying. The shape and width of a spectrum do not by
        themselves fully determine coherence: a frequency comb has a broad spectrum and
        excellent long-range coherence, and no single-number coherence length describes
        it${cite(1)}. And “coherence length” is not one quantity but a family of them —
        several inequivalent definitions are in use, and which is meant matters as soon as
        a real source departs from an idealised lineshape${cite(2)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The CW Laser emits either a single collimated ray or, in <em>Beam with
        size</em> mode, a fan of 25 parallel rays sampling a finite beam width — this is
        what lets the tracer show a lens actually focusing a beam of nonzero extent,
        rather than a single infinitesimal ray that can never miss an aperture.</p>
        <p>Its spectrum is monochromatic by construction: the beam carries one wavelength
        and is drawn and detected as one colour. That is the point of the split between the
        three laser sources — a bench that needs real spectral <em>width</em>, with distinct
        wavelengths propagating and dispersing separately, needs the Pulsed Laser or the
        Supercontinuum laser instead, both of which model where that width comes from.
        Polarization is set directly as a Stokes vector rather than emerging from a modeled
        cavity.</p>
        <p>What the CW Laser does carry is a <strong>coherence length</strong>, and it is
        the one place a linewidth enters this source. It changes no ray and no colour; it
        decides how far the two arms of an interferometer may differ before their fringes
        fade. Fields recombining at a beamsplitter are weighted, pair by pair, by a Gaussian
        visibility in their path difference.</p>
        <h3>Gaussian beam</h3>
        <p>A laser drawn with a size also starts a Gaussian beam: a 1/e² radius
        <span class="w">w</span> of half its Beam width (the Beam width is the 1/e² diameter),
        with the waist at its output. The collapsed <em>Gaussian beam</em> section adds the
        beam quality M² (1 for an ideal beam; a larger value spreads faster, as a multimode or
        diode laser does) and how the beam is drawn (below). A laser drawn as a simple line starts no
        Gaussian beam. The tracer follows the beam parameter <span class="w">q</span> through
        every optic with a paraxial model: two companion rays, one displaced and one tilted by
        a hair, follow the central ray through the same surfaces, and their offsets give each
        element's in-plane ray-transfer matrix, so the beam passes every optic as the drawn
        rays do. The drawn rays leave out diffraction, though, which a narrow beam cannot: a
        beam whose Rayleigh range is short beside the distances it travels spreads faster than
        its drawn rays, and a lens focuses it where it images the laser's waist, not at its
        focal point. For a 0.1&nbsp;mm beam at 633&nbsp;nm, 148&nbsp;mm before an
        f&nbsp;=&nbsp;100&nbsp;mm lens, the drawn rays cross at the focal point while the beam's
        waist lies 295&nbsp;mm past the lens; where that matters, the readouts say so with both
        places. The beam probe, the general detector and the zoom then report its radius, the
        wavefront's radius of curvature, the waist, the Rayleigh range and M², in the drawing
        plane; a camera shows the beam's size and a wavefront detector its size and wavefront.
        Where filters or dispersive glass separate the spectrum, each part keeps the beam at
        its own centre wavelength. Where an ideal lens is met far from its axis the beam follows
        the drawn rays, and the readout says its values are an estimate, because an ideal lens
        met that far off its axis does not keep the beam quality. The beam stops, and the readout names the element and the
        reason, at an optic with no paraxial model (a diffuser, a specimen), where an edge
        comes within 1.5&nbsp;<span class="w">w</span> of the beam's centre (it clips the beam,
        which is then no longer Gaussian), where the far-field half-angle exceeds
        0.2&nbsp;rad, at a wavelength conversion, and where branches of the same light overlap
        again.</p>
        <h3>Drawing the Gaussian beam</h3>
        <p><em>Draw the beam as</em>, in the <em>Gaussian beam</em> section, chooses how this
        source's light is drawn: as its rays (the default) or as its Gaussian beam. The
        Gaussian beam is a band of half-width <span class="w">w</span>(<span class="w">z</span>),
        the 1/e² radius, around the central ray, in the beam's colour; the probe gives the place
        and size of its waist. Where the beam is collimated the band lies on the outermost rays. Near a focus the rays cross at
        a point while the band narrows to the waist, and a narrow beam's band shows where it
        really focuses, which its rays do not (see above). The band is the beam the readouts
        report, and it ends on each mirror or lens as the rays do. Where the beam stops (past a
        diffuser, an edge that clips it, a wavelength conversion, or where arms meet again)
        the rays are drawn instead, so no light disappears from the drawing; across a stretch
        where an edge clips the beam part-way, the band's edges are drawn dashed over the
        rays. Light a fibre relaunches is drawn as
        the source that sent it in. Exported figures draw the same.</p>`,
      formulas: [
        { tex: 'V(\\Delta L) = \\exp\\!\\left[-4\\ln 2\\left(\\frac{\\Delta L}{l_c}\\right)^{2}\\right]', caption: 'Fringe visibility against arm mismatch. The coherence length l_c is the full width at half maximum of this envelope, so ΔL = l_c/2 halves the contrast.' },
        { tex: 'l_c = \\frac{2\\ln 2}{\\pi}\\,\\frac{\\lambda^{2}}{\\Delta\\lambda}', caption: 'The linewidth the inspector reports as implied by a given coherence length — the Gaussian convention standard in optical coherence tomography, where l_c is the axial resolution.' },
      ],
      html2: `
        <p>Zero, the default, means the idealised source: the arms interfere perfectly
        however far apart they are, which is how every scene behaved before this parameter
        existed. Give it a finite value and the bench becomes a ruler — sweep the delay line
        and fringes appear only where the arms match, which is the measurement an
        interferometer is actually for. The inspector reports the linewidth that coherence
        length implies, so the two ways of describing the same source stay visible together:
        50&nbsp;nm at 840&nbsp;nm gives 6.2&nbsp;µm, the familiar axial resolution of a
        broadband OCT source.</p>
        <p>Note the convention. This model uses the Gaussian form standard in optical
        coherence tomography, in which <span class="w">l<sub>c</sub></span> is the
        <em>full width at half maximum</em> of the visibility envelope. The Lorentzian
        expression quoted above${cite(1)} is a different definition — the 1/e point of a
        differently shaped coherence function — and the two disagree by a numerical factor.
        Neither is more correct: they describe different lineshapes under different
        conventions, and real source spectra are non-Gaussian often enough that the choice
        of definition is itself a documented source of disagreement${cite(2)}.</p>
        <p>Energy is conserved at every visibility: the self-powers of the recombining
        fields always add, and only their cross term is scaled by
        <span class="w">V</span>. The two ports of an interferometer therefore always sum to
        the input, whether they are fringing hard or have washed out to a flat half
        each.</p>
        <p>Under <em>Label &amp; appearance</em>, every laser source sets its housing
        length, height and colour. The box grows backwards from its front face, so the
        exit port and the laser's own beam stay exactly where they were, and it is never
        drawn shorter than the beam needs. The housing is still a solid object: like the
        default box, it absorbs any light that strikes it where it is drawn, so a longer or
        taller housing can block another beam that crosses it.</p>`,
      limitations: `<p>There is no modeled gain medium, cavity round trip, or threshold —
        wavelength, polarization, and power are configured directly as source parameters,
        not derived from first principles. Divergence and M² are not modeled: a collimated
        beam stays perfectly parallel over any distance.</p>
        <p>Coherence length is a visibility envelope applied at recombination, not a
        simulated phase-noise process: the beam carries no actual linewidth, so the source
        stays exactly one wavelength for colour, dispersion, and every spectral readout, and
        the implied linewidth is reported rather than propagated. Spatial coherence is not
        modelled at all — only the temporal kind — and the envelope is Gaussian by
        assumption, so a lineshape that behaves differently, a frequency comb above all,
        cannot be represented by this single number.</p>`,
    },
    related: ['pulsedlaser', 'sclaser', 'pointsource', 'mirror'],
    citations: [
      { label: '“Coherence Length,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/coherence_length.html' },
      { label: 'C. Akcay, P. Parrein and J. P. Rolland, “Estimation of longitudinal resolution in optical coherence imaging,” Applied Optics 41(25), 5256–5262 (2002) — compares several definitions of coherence length and the limits of the Gaussian assumption for real source spectra', url: 'https://doi.org/10.1364/AO.41.005256' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Lasers', url: 'https://www.rp-photonics.com/lasers.html' },
      { label: 'RP Photonics Encyclopedia — Laser Light', url: 'https://www.rp-photonics.com/laser_light.html' },
    ],
  },

  {
    type: 'pulsedlaser',
    summary: "Emits a train of short laser pulses with adjustable duration and repetition rate, for exploring bandwidth, dispersion, and arrival timing.",
    title: 'Pulsed Laser',
    category: 'Sources',
    realWorld: {
      html: `
        <p>A pulsed laser concentrates its output into short bursts separated by a fixed
        repetition period, rather than emitting steadily. Concentrating a given pulse
        energy into a shorter duration — in addition to spatial concentration at a focus —
        enables substantially higher intensities than continuous-wave operation can
        achieve; the most extreme intensities produced this way are employed in high-field
        physics, and more modest ones drive the nonlinear processes behind multiphoton
        microscopy and two-photon polymerization.</p>
        <p>Pulse durations range from microseconds down to a few femtoseconds. The average
        power a power meter reads is the pulse energy divided by the repetition period; the
        peak power reached within a pulse is far larger, by roughly the ratio of the
        repetition period to the pulse duration.</p>
        <p>Ultrafast lasers are inherently broadband: a sufficiently short pulse duration
        necessarily corresponds to a correspondingly broad frequency spectrum. A pulse
        whose spectral width is exactly the minimum its duration allows is called
        transform-limited — it carries no residual chirp, and it is the shortest pulse
        that spectrum could possibly support. The dimensionless product below depends only
        on the envelope shape.</p>`,
      formulas: [
        { tex: '\\Delta\\nu \\, \\Delta t \\geq K', caption: 'Time–bandwidth product. K = 0.441 for a Gaussian envelope, 0.315 for a sech². Equality is the transform-limited case.' },
        { tex: 'P_{\\text{peak}} \\approx K_{s} \\, \\frac{P_{\\text{avg}}}{f_{\\text{rep}} \\, \\tau}', caption: 'Peak power: the pulse energy P_avg / f_rep delivered within one pulse duration τ, with a shape factor K_s (0.94 Gaussian, 0.88 sech²).' },
      ],
      html2: `
        <p>Short pulses are produced by mode locking: a fixed phase relationship is
        enforced across many longitudinal cavity modes, so that they interfere
        constructively for a brief instant on each cavity round trip and destructively the
        rest of the time. The repetition rate that results is set by the cavity round-trip
        time, which is why typical mode-locked oscillators sit in the tens of MHz.</p>`,
    },
    inOpticalSetup: {
      html: `
        <h3>Gaussian beam</h3>
        <p>Like the CW Laser, a pulsed laser drawn with a size also starts a Gaussian beam: a 1/e² radius
        <span class="w">w</span> of half its Beam width (the Beam width is the 1/e² diameter),
        with the waist at its output. The collapsed <em>Gaussian beam</em> section adds the
        beam quality M² (1 for an ideal beam; a larger value spreads faster, as a multimode or
        diode laser does) and how the beam is drawn (below). A laser drawn as a simple line starts no
        Gaussian beam. The tracer follows the beam parameter <span class="w">q</span> through
        every optic with a paraxial model: two companion rays, one displaced and one tilted by
        a hair, follow the central ray through the same surfaces, and their offsets give each
        element's in-plane ray-transfer matrix, so the beam passes every optic as the drawn
        rays do. The drawn rays leave out diffraction, though, which a narrow beam cannot: a
        beam whose Rayleigh range is short beside the distances it travels spreads faster than
        its drawn rays, and a lens focuses it where it images the laser's waist, not at its
        focal point. For a 0.1&nbsp;mm beam at 633&nbsp;nm, 148&nbsp;mm before an
        f&nbsp;=&nbsp;100&nbsp;mm lens, the drawn rays cross at the focal point while the beam's
        waist lies 295&nbsp;mm past the lens; where that matters, the readouts say so with both
        places. The beam probe, the general detector and the zoom then report its radius, the
        wavefront's radius of curvature, the waist, the Rayleigh range and M², in the drawing
        plane; a camera shows the beam's size and a wavefront detector its size and wavefront.
        Where filters or dispersive glass separate the spectrum, each part keeps the beam at
        its own centre wavelength. Where an ideal lens is met far from its axis the beam follows
        the drawn rays, and the readout says its values are an estimate, because an ideal lens
        met that far off its axis does not keep the beam quality. The beam stops, and the readout names the element and the
        reason, at an optic with no paraxial model (a diffuser, a specimen), where an edge
        comes within 1.5&nbsp;<span class="w">w</span> of the beam's centre (it clips the beam,
        which is then no longer Gaussian), where the far-field half-angle exceeds
        0.2&nbsp;rad, at a wavelength conversion, and where branches of the same light overlap
        again.</p>
        <h3>Drawing the Gaussian beam</h3>
        <p><em>Draw the beam as</em>, in the <em>Gaussian beam</em> section, chooses how this
        source's light is drawn: as its rays (the default) or as its Gaussian beam. The
        Gaussian beam is a band of half-width <span class="w">w</span>(<span class="w">z</span>),
        the 1/e² radius, around the central ray, in the beam's colour; the probe gives the place
        and size of its waist. Where the beam is collimated the band lies on the outermost rays. Near a focus the rays cross at
        a point while the band narrows to the waist, and a narrow beam's band shows where it
        really focuses, which its rays do not (see above). The band is the beam the readouts
        report, and it ends on each mirror or lens as the rays do. Where the beam stops (past a
        diffuser, an edge that clips it, a wavelength conversion, or where arms meet again)
        the rays are drawn instead, so no light disappears from the drawing; across a stretch
        where an edge clips the beam part-way, the band's edges are drawn dashed over the
        rays. Light a fibre relaunches is drawn as
        the source that sent it in. Exported figures draw the same.</p>
        <h3>Interference</h3>
        <p>With <strong>Beam with size</strong> and <strong>Interference</strong> enabled,
        split copies of this source interfere through ideal beamsplitters, fully reflective
        flat mirrors, delay lines and phase objects. The calculation integrates the actual
        spectrum: fringe contrast changes with arm mismatch, and the spectrometer sees
        the changed spectrum. Independent sources add as powers. New sources enable this;
        older saved sources keep it off until you enable it. The <strong>Coherence
        length</strong> readout gives the arm difference at which the fringes fall to half
        contrast for the spectrum as set.</p>
        <p>The combined temporal field is not reconstructed. After recombination,
        duration, autocorrelation and oscilloscope traces are unavailable; pulse animation
        stops at the recombination surface. Material and coating phase outside the supported
        ideal optics is not inferred. A spectral or path-budget limit is reported explicitly.
        See the <a href="../../docs/physics/broadband-interference.md">model and bounds</a>.</p>
        <p>The Pulsed Laser emits the same collimated ray or 25-ray sampled beam as the CW
        Laser, plus a pulse train: a repetition rate, a pulse duration, and an emission
        offset that shifts this source's pulses in time relative to any other. That timing
        is what drives the travelling packet overlay, the oscilloscope view on a
        photodetector, chopper and AOM/EOM gating, and the two-colour temporal overlap
        that CARS and SFG require.</p>
        <p><em>Transform-limited pulses</em> decides what you author. On, you set the pulse
        duration and envelope shape, and the bandwidth beneath is computed from them, so a
        shorter pulse automatically becomes a wider spectrum. Off, you set the bandwidth, the
        chirp's sign — <em>Positively</em> or <em>Negatively chirped (quadratic)</em> — and its
        GDD in fs²; the transform-limited duration and the emitted pulse duration beneath are
        computed. The duration is therefore always derived and can never fall below the limit
        the bandwidth sets. Switching to chirped initializes the bandwidth from the current
        transform-limited pulse and resets the GDD to zero, so the emitted pulse is unchanged;
        previous chirped settings are replaced. Switching to transform-limited restores the
        last transform-limited duration and can change the spectrum. Pulse
        energy (average power ÷ repetition rate) and peak power are readouts, never entered;
        for a chirped sech² pulse the peak power is an estimate, since a dispersed sech² pulse
        does not keep an exact sech² profile.</p>
        <p>The laser offers no “phase unknown”. That is a simplification of authoring, not a
        claim that every real laser carries a known quadratic phase: a multi-longitudinal-mode
        nanosecond laser, for instance, is far longer than its bandwidth's transform limit
        without being chirped, and cannot be described this way — author it transform-limited
        at its duration. Light generated on the bench can still have an unknown phase (see
        the crystal and OPO pages). A sketch saved before these controls opens with its
        bandwidth and the GDD that reproduces its saved duration, with the sign it was saved
        with or positive — provided that GDD fits the 10⁷&nbsp;fs² range; beyond it the GDD
        is clamped and the duration changes. A train saved at 0&nbsp;nm opens
        transform-limited at its duration. The bandwidth field's fixed bounds hold the
        transform-limited bandwidth of every authorable pulse (1&nbsp;fs to 1&nbsp;ms) at
        every allowed wavelength, so the spectrum a switch to chirped starts from is kept
        through a save and reload, and no wavelength or shape edit moves it. A chirped
        bandwidth can imply a transform limit outside the 1&nbsp;fs – 1&nbsp;ms the
        transform-limited field accepts; that is why switching to transform-limited does not
        derive a duration from it.</p>
        <p><em>Show pulse dynamics</em> is a drawing choice only — switching it off leaves
        the beam rendered as a steady CW line while every bit of the pulse physics above
        keeps running.</p>
        <h3>Dispersion and pulse stretching</h3>
        <p>Every pulsed detector reports accumulated group-delay dispersion (GDD) in
        fs². Catalogue-glass bodies add their traced distance through the selected
        Sellmeier material; zero-thickness lenses and objectives add the clearly marked
        estimates described on their own pages. A chirped laser's GDD is its own
        quadratic phase, added once to the path's: glass of the opposite sign therefore
        compresses the pulse to its transform limit before stretching it again. Light whose
        phase nobody authored — an OPO or crystal output declared “spectral phase unknown”,
        say — reports its configured duration only where the path's modeled dispersion adds
        up to zero (“Configured duration · zero net modeled dispersion”), and is shown as
        unavailable anywhere else. Unknown does not mean uncompressible; it means the phase
        that would decide it is not known.</p>
        <p>When a filter, dichroic, etalon or AOTF reshapes the pulse's spectrum, the
        duration is worked out from the spectrum that survives. An ideal filter changes the
        spectrum's amplitude and not its phase, so the pulse at a detector is the numerical
        transform of the surviving spectrum with the source's chirp plus every GDD on the
        path, wherever the filter stands; a slice cut from a band that glass has fanned out
        carries the glass's GDD at its own wavelength. One effective quadratic phase stands
        for the band, so where the glass's GDD varies across the surviving band enough to move
        its edge phase by more than half a radian — a broad band behind thick glass — the
        duration is unavailable rather than approximated. A hard-edged passband gives a
        sinc-like pulse with side lobes, and the reading is its full width at half maximum;
        an autocorrelator draws the shape it assumes at that width. An etalon's output keeps
        its power but not its fringe comb or its transfer phase, so it is not timed. A
        filtered supercontinuum, which has a duration but no phase, is an assumed-sweep
        estimate: its duration is taken as a sweep linear in frequency across its band, a
        slice keeps the share its width spans, and that share adds in quadrature to the
        slice's own dispersed duration as a source part no compressor removes — a stated
        convention, not a reconstruction of the continuum's phase. The model also
        declines, and says why on the detector's <em>Duration model</em> row, when parts of
        one beam reach a detector by paths whose dispersion differs — separate paths do not compensate each
        other the way glass and a compressor in sequence do, so equal and opposite GDD on two
        arms is not one transform-limited pulse. Small differences, within 0.1&nbsp;rad of
        quadratic phase across the bandwidth and 2&nbsp;% in duration, are treated as one path;
        that is a display tolerance, not a claim that distinct fields combine. The model also
        declines when an aperture catches only part of a pulse that a prism or grating has
        fanned out by wavelength: the arriving samples must carry at least 95&nbsp;% of the
        emitted spectral weight. Elements that transmit the pulse's whole band evenly, such
        as a neutral density filter or a dichroic far from its edge, leave the duration
        alone.</p>
        <p>Sech² pulses use the same signed-phase construction, but their dispersed FWHM is
        read from a deterministic numerical Fourier-propagation table rather than the
        Gaussian formula. Interpolation was checked against a denser calculation to 0.12%
        over |GDD|/τ₀² ≤ 20 and continues with the 2π·0.315 large-dispersion asymptote.
        Detector, autocorrelator, probe, scope, and travelling packet all consume this one
        duration model. GDD remains the
        primary number because it is additive and meaningful even when a 150&nbsp;fs pulse
        changes too little to notice.</p>`,
      formulas: [
        { tex: '\\tau_{out}=\\tau_0\\sqrt{1+\\left(4\\ln 2\\,(\\phi_{in}+\\mathrm{GDD})/\\tau_0^{2}\\right)^2}', caption: 'Gaussian duration from the bandwidth-limited width τ₀ and the signed sum of input and path GDD.' },
        { tex: '\\tau_0 = K\\,\\lambda^2/(c\\,\\Delta\\lambda)', caption: 'Transform-limited duration of the authored bandwidth, with K = 0.441 (Gaussian) or 0.315 (sech²). A chirped laser emits τ_out with φ_in its authored signed GDD and no path GDD.' },
      ],
      limitations: `<p>There is no modeled gain medium, cavity, or mode-locking mechanism —
        repetition rate, duration, and shape are configured directly. The duration estimate
        represents only quadratic phase for Gaussian and sech² inputs. It does not reconstruct
        arbitrary spectral phase, higher-order dispersion, self-phase modulation, pulse-shape
        distortion, or material absorption. Source GDD is bounded to ±10⁷&nbsp;fs², a range
        for input, not a physical validity threshold; a quadratic phase alone does not make a
        stretched pulse an accurate model of a real stretcher's output. A filtered pulse keeps
        only quadratic phase, evaluated at the wavelengths that pass. Spectral reshaping is detected from a filter's or dichroic's
        passband edges falling inside the pulse's emitted band, and, for smooth transmissions
        such as an etalon or AOTF, from the band sampled and cross-checked against the integrated
        transmission. Wavelength-dependent clipping inside one fanned-out sample is not
        detected, only samples that miss entirely. Divergence and
        M² are not modeled.</p>`,
    },
    related: ['cwlaser', 'sclaser', 'pulsecompressor', 'objective', 'stage'],
    citations: [
      { label: 'M. Karpiński et al., “Control and Measurement of Quantum Light Pulses for Quantum Information Science and Technology,” Advanced Quantum Technologies 4, 2000150 (2021) — quadratic spectral phase and dispersive pulse broadening', url: 'https://doi.org/10.1002/qute.202000150' },
      { label: 'P. Lazaridis, G. Debarge and P. Gallion, “Time–bandwidth product of chirped sech² pulses,” Optics Letters 20, 1160–1162 (1995) — exact sech² chirp/time-bandwidth relation', url: 'https://doi.org/10.1364/OL.20.001160' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mode Locking', url: 'https://www.rp-photonics.com/mode_locking.html' },
      { label: 'RP Photonics Encyclopedia — Time–Bandwidth Product', url: 'https://www.rp-photonics.com/time_bandwidth_product.html' },
    ],
  },

  {
    type: 'pulsecompressor',
    summary: "Adds positive or negative group-delay dispersion to a pulse, shortening it when the correction cancels dispersion accumulated earlier in the setup.",
    title: 'Pulse Compressor',
    category: 'Pulse Timing',
    realWorld: {
      html: `
        <p>An ultrashort pulse is shortest when its frequency components arrive with the
        spectral phase required by its transform limit. Material dispersion makes those
        components acquire different delays, producing chirp and a longer temporal
        envelope. A pulse compressor introduces the opposite spectral-phase curvature so
        the accumulated group-delay dispersion (GDD) approaches zero and the pulse becomes
        shorter again.</p>
        <p>Real compressors commonly use diffraction-grating pairs, prism pairs, chirped
        mirrors, or combinations of them. Their geometry determines not only second-order
        GDD but also third- and higher-order dispersion, throughput, spatial chirp, and
        alignment sensitivity. The useful setting therefore compensates the measured
        upstream dispersion rather than having a universally correct negative value.</p>`,
      formulas: [
        { tex: '\\mathrm{GDD}_{out}=\\mathrm{GDD}_{in}+\\mathrm{GDD}_{comp}', caption: 'Second-order compensation is additive; shortest duration occurs near zero net GDD for a transform-limited Gaussian input.' },
        { tex: '\\tau_{out}=\\tau_{0}\\sqrt{1+\\left(4\\ln 2\\,\\mathrm{GDD}_{out}/\\tau_{0}^{2}\\right)^2}', caption: 'Gaussian pulse duration under the second-order-only model used by OpticalSetup.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The Pulse Compressor is a straight-through, zero-thickness GDD element. Set
        <em>Applied GDD</em> positive or negative; the value is added to every pulsed ray
        crossing its clear aperture, while transmission efficiency applies the configured
        loss. A negative setting compresses only when it cancels positive GDD already on
        the path — placed before any glass, the same negative magnitude broadens a
        transform-limited pulse instead.</p>
        <p>For Gaussian and sech² sources, the travelling packet overlay reads the local
        accumulated GDD along each traced segment. A chirped source also carries a signed
        input GDD inferred from its bandwidth and duration, so a compressor can shorten it
        to the transform limit and further GDD stretches it again. Flat-top supercontinua
        use the endpoint group-delay difference across their full band. The true duration,
        model name, GDD, and stretch or compression factor remain available numerically at a
        downstream detector.</p>`,
      formulas: [],
      limitations: `<p>This is a lumped second-order phase proxy, not a physical compressor
        prescription. It does not trace the compressor's internal grating, prism, or
        chirped-mirror geometry; it does not model carrier phase, third-order dispersion,
        spatial chirp, pulse-front tilt, nonlinear phase, or arbitrary spectral phase. Input
        chirp is limited to the positive/negative quadratic-phase estimate implied by the
        authored duration and bandwidth; a pulse whose phase is unknown or whose paths
        disagree reads unavailable at a detector, and its packet keeps
        its configured length on the canvas as a glyph, not a prediction. On-screen packet length is a qualitative glyph;
        detector numbers retain the unclamped second-order result.</p>`,
    },
    related: ['pulsedlaser', 'glassrod', 'prism', 'detector'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Pulse Compression', url: 'https://www.rp-photonics.com/pulse_compression.html' },
      { label: 'RP Photonics Encyclopedia — Group Delay Dispersion', url: 'https://www.rp-photonics.com/group_delay_dispersion.html' },
    ],
  },

  {
    type: 'sclaser',
    summary: "Emits a pulsed beam across a configurable spectral band, for exploring wavelength separation, filtering, and broadband illumination in one setup.",
    title: 'Supercontinuum laser',
    category: 'Sources',
    realWorld: {
      html: `
        <p>A supercontinuum source produces light spanning hundreds of nanometres — often
        the whole visible range and beyond — while retaining the spatial coherence and
        collimation of a laser beam. It is, in effect, white light that behaves optically
        like a laser: it can be focused to a diffraction-limited spot and coupled into a
        single-mode fibre, neither of which a lamp of comparable bandwidth allows.</p>
        <p>The broadening is not produced by the gain medium. A pump laser — typically a
        mode-locked oscillator delivering high peak power — is launched into a strongly
        nonlinear medium, most often a photonic crystal fibre engineered so that its zero
        dispersion wavelength sits near the pump. Over a few centimetres, a cascade of
        nonlinear processes redistributes the pump energy across a vastly wider spectrum:
        self-phase modulation broadens it initially, then soliton fission, Raman
        self-frequency shift, and dispersive wave generation extend the edges.</p>
        <p>Because the process is pump-driven, the output inherits the pump's pulse train:
        a supercontinuum is emitted as pulses at the pump's repetition rate, not as steady
        light, even though it looks white. Spectral flatness and pulse-to-pulse stability
        vary considerably with how far into the anomalous-dispersion regime the source is
        driven.</p>`,
      formulas: [
        { tex: '\\gamma = \\frac{2\\pi n_2}{\\lambda A_{\\text{eff}}}', caption: 'Nonlinear coefficient of the broadening fibre — small effective area A_eff is what makes photonic crystal fibre so much more nonlinear than standard fibre.' },
      ],
      html2: `
        <p>Supercontinuum sources became practical laboratory instruments after photonic
        crystal fibre made it possible to place the zero-dispersion wavelength wherever the
        available pump happened to be, rather than the other way round. They are now
        standard in broadband spectroscopy, optical coherence tomography, and as tunable
        excitation sources for fluorescence microscopy, where a single box replaces a rack
        of discrete laser lines.</p>`,
    },
    inOpticalSetup: {
      html: `
        <h3>Gaussian beam</h3>
        <p>Drawn with a size, the supercontinuum also starts a Gaussian beam, as the CW Laser
        does, with the beam quality M² in the collapsed <em>Gaussian beam</em> section. A
        fibre supercontinuum leaves a single-mode photonic crystal fibre: every colour leaves
        in the fibre's one transverse mode${cite(2, 3, 4)}, and commercial sources specify M² below 1.1${cite(5)}. The
        beam is not the same size at every colour, though. The collimator images the fibre's
        mode, so the collimated beam grows roughly in proportion to the wavelength and spreads
        at about the same angle at every colour: one commercial source gives about 1, 2 and
        3&nbsp;mm at 530, 1100 and 2000&nbsp;nm${cite(5)}. The Beam width is therefore the 1/e² diameter
        at the band's centre, and each part of the band that a filter, a dichroic or a prism
        separates starts with a waist in proportion to its wavelength: with a
        400–2000&nbsp;nm band and a 2&nbsp;mm Beam width, the part a 600&nbsp;nm short-pass
        leaves, centred at 500&nbsp;nm, starts 0.83&nbsp;mm wide. The readouts give the beam
        at one wavelength, the band's centre or the centre of the part that is there, and say
        so. The drawn rays keep the Beam width at every colour.</p>
        <p><em>Draw the beam as</em>, in the same section, draws the Gaussian beam as a band
        of half-width <span class="w">w</span>(<span class="w">z</span>), the 1/e² radius, as the
        CW Laser describes. Before anything separates the band, one band is drawn for the
        band's centre; each part a filter, a dichroic or a prism separates gets a band of its
        own, in its colour and with its own waist.</p>
        <h3>Interference</h3>
        <p>With <strong>Beam with size</strong> and <strong>Interference</strong> enabled,
        split copies of this source interfere through ideal beamsplitters, fully reflective
        flat mirrors, delay lines and phase objects. The calculation integrates the actual
        spectrum: fringe contrast changes with arm mismatch, and the spectrometer sees
        the changed spectrum. Independent sources add as powers. New sources enable this;
        older saved sources keep it off until you enable it. The <strong>Coherence
        length</strong> readout gives the arm difference at which the fringes fall to half
        contrast for the spectrum as set.</p>
        <p>The combined temporal field is not reconstructed. After recombination,
        duration, autocorrelation and oscilloscope traces are unavailable; pulse animation
        stops at the recombination surface. Material and coating phase outside the supported
        ideal optics is not inferred. A spectral or path-budget limit is reported explicitly.
        See the <a href="../../docs/physics/broadband-interference.md">model and bounds</a>.</p>
        <p>The Supercontinuum laser replaces a single wavelength with a spectrum minimum
        and maximum, and emits a flat-top band between them. Downstream wavelength-selective
        elements — filters, dichroics, etalons, the spectrometer — integrate against that
        true flat profile rather than a centroid, so a 20&nbsp;nm bandpass placed on a
        400&nbsp;nm-wide source transmits the fraction of power it actually overlaps.</p>
        <p>Dispersive elements (prisms, gratings) sample the band at several discrete
        wavelengths and fan them out individually, each carrying its own wavelength-derived
        colour — which is why a prism turns this source into a visible rainbow even though
        the undispersed beam is drawn as a single broadband white line.</p>
        <p>It carries the same pulse train as the Pulsed Laser, since a real supercontinuum
        inherits its pump's timing. Its pulse duration and envelope (Gaussian or
        sech²) are set directly rather than derived: in a real source they depend on the
        pump and on the nonlinear fibre that generated the continuum, neither of which is
        modelled here, and a continuum fresh out of the fibre is typically heavily chirped
        and picoseconds long. The duration you set is therefore the input to the propagation
        estimate, not a claim that the continuum is transform-limited.</p>
        <p>The one limit the setting cannot cross is the transform limit. No pulse can be
        shorter than its own spectrum allows, so the duration has a floor set by the
        band, which the inspector shows as <em>Transform limit</em>. For a band hundreds of
        nanometres wide that floor is around a femtosecond and never gets in the way. A
        narrow band raises it: 690–700&nbsp;nm cannot carry a Gaussian pulse shorter than
        71&nbsp;fs. Narrowing the band or changing the envelope lifts a duration that has
        fallen below the new floor. Widening the band never shortens the duration you set.
        The two endpoints are kept at least 10&nbsp;nm apart: typing one past the other
        stops it a step short, because a band of zero width has no transform limit at
        all.</p>
        <h3>Broad-band temporal spread</h3>
        <p>A centre-wavelength GDD is not extended across this flat band. For every traced
        length of catalogue glass, OpticalSetup evaluates the Sellmeier group index at both
        authored endpoints and accumulates their signed group-delay difference. The displayed
        duration is the input duration and that endpoint spread added in quadrature. This is
        a robust first arrival-to-last arrival estimate for the declared flat spectrum, and
        detector, scope, probe and pulse packets use the same accumulated value.</p>
        <p>The authored duration acts as a floor. A compressor can take the path's spread back
        out, but not the chirp the source was authored with, so a fully compensated continuum
        returns to the duration you set, not towards its transform limit. Compensation is also
        only ever partial: a single GDD value cancels the glass's dispersion at one wavelength,
        while the Sellmeier curvature across hundreds of nanometres remains. Through 100&nbsp;mm
        of N-BK7, a 400–900&nbsp;nm continuum spreads to about 20&nbsp;ps; a compressor set to
        exactly cancel the centre-wavelength GDD still leaves about 4&nbsp;ps, and the best
        a single GDD reaches is under 1&nbsp;ps.</p>
        <p>Once a filter, dichroic or AOTF cuts into the continuum, the duration is shown as
        unavailable, whether the filter sits before the glass or after it. The accumulated
        spread belongs to endpoints the filter may have removed, and reconstructing the slice
        would need each wavelength's own delay history rather than a single number.</p>`,
      formulas: [
        { tex: '\\Delta t_{\\min} = \\frac{K}{c\\left(1/\\lambda_{\\min} - 1/\\lambda_{\\max}\\right)}', caption: 'The shortest pulse the band can carry. The denominator is the exact frequency span of the band, not the λ²/Δλ approximation, which drifts by several percent once the band is hundreds of nanometres wide. K is the time–bandwidth product of the chosen envelope: 0.441 for Gaussian, 0.315 for sech².' },
        { tex: '\\Delta T=L\\,[n_g(\\lambda_{max})-n_g(\\lambda_{min})]/c,\\qquad \\tau_{out}\\approx\\sqrt{\\tau_{in}^{2}+\\Delta T^{2}}', caption: 'Flat-band endpoint group-delay-spread model used for each traced catalogue-glass length.' },
      ],
      limitations: `<p>The spectrum is an idealized flat top, not a measured shape with the
        peaks, dips, and edge roll-off of a real continuum, and its shape does not change
        with pump power. No broadening is simulated: the band is declared, not generated
        from a pump and a nonlinear fibre. Pulse-to-pulse spectral noise, a real limitation
        of these sources, is not represented. The endpoint estimate is not a propagated
        complex field: it cannot reproduce sub-pulses, wavelength-dependent intensity,
        non-monotonic group delay, higher-order phase inside the band, or nonlinear evolution.
        It is a bounded temporal-span estimate, not a pulse-reconstruction claim.</p>
        <p>The Gaussian beam's size in proportion to the wavelength idealises a collimated
        fibre output: a real fibre's mode grows somewhat with wavelength (the commercial
        figures above grow a little more slowly than the wavelength), a lens collimator adds
        chromatic focal shifts that a mirror collimator avoids, and M² can rise above 1 at
        high pump power. A continuum generated in a multimode fibre is not a single-mode
        beam.</p>`,
    },
    related: ['cwlaser', 'pulsedlaser', 'prism', 'filter'],
    citations: [
      { label: 'J. M. Dudley, G. Genty and S. Coen, “Supercontinuum generation in photonic crystal fiber,” Reviews of Modern Physics 78, 1135–1184 (2006) — temporal structure, coherence and higher-order dispersion limits of real continua', url: 'https://doi.org/10.1103/RevModPhys.78.1135' },
      { label: 'T. A. Birks, J. C. Knight and P. St. J. Russell, “Endlessly single-mode photonic crystal fiber,” Optics Letters 22, 961–963 (1997) — a photonic crystal fibre that is single-mode at every wavelength', url: 'https://doi.org/10.1364/OL.22.000961' },
      { label: 'G. J. Esposito, A. Harris, D. Burns and G. McConnell, “Measurement of white-light supercontinuum beam properties from a photonic crystal fibre using a laser scanning confocal microscope,” Measurement Science and Technology 18, 2609–2615 (2007) — M² close to 1 across the visible', url: 'https://doi.org/10.1088/0957-0233/18/8/036' },
      { label: 'X. Hu et al., “High average power, strictly all-fiber supercontinuum source with good beam quality,” Optics Letters 36, 2659–2661 (2011) — single-mode operation verified across 500–1700 nm', url: 'https://doi.org/10.1364/OL.36.002659' },
      { label: 'NKT Photonics, SuperK EXTREME/FIANIUM datasheet — M² < 1.1; collimated beam diameter ≈ 1 mm at 530 nm, ≈ 2 mm at 1100 nm, ≈ 3 mm at 2000 nm', url: 'https://www.tlsbv.nl/wp-content/uploads/2020/06/TLS-superk-extreme-fianium.pdf' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Supercontinuum Generation', url: 'https://www.rp-photonics.com/supercontinuum_generation.html' },
      { label: 'RP Photonics Encyclopedia — Photonic Crystal Fibers', url: 'https://www.rp-photonics.com/photonic_crystal_fibers.html' },
    ],
  },

  {
    type: 'ledsource',
    summary: "Emits a collimated beam of incoherent light with a single-colour or two-band white LED spectrum, for illumination, filtering, and colour separation.",
    title: 'LED',
    category: 'Sources',
    realWorld: {
      html: `
        <p>A light-emitting diode is a semiconductor junction that emits when electrons
        and holes recombine across its band gap. The photon energy follows the gap, so the
        material sets the colour: InGaN for blue and green, AlInGaP for amber and red,
        AlGaAs and GaAs towards the near infrared. The emission is spontaneous, not
        stimulated, which gives an LED its two defining properties. Its spectrum is a smooth
        band tens of nanometres wide, against the fraction of a nanometre of a laser diode,
        and its light is incoherent: each recombination is independent of the next.</p>
        <p>A white LED is not a white emitter. It is a blue die coated with a phosphor,
        usually cerium-doped YAG, that absorbs part of the blue and re-emits a broad
        yellow band. The spectrum therefore has two parts — a narrow blue peak left over
        from the die and a broad phosphor band — and the balance between them is what
        makes one white LED look cool and another warm.</p>
        <p>The die is an extended emitter radiating into a full hemisphere, so an LED meant
        for a bench is sold behind its own optics: a moulded dome, a reflector, or an
        aspheric condenser. That collimator turns the hemisphere into a beam, but never a
        perfectly parallel one, because the die has a size. The residual divergence is
        roughly the die size divided by the collimator's focal length.</p>`,
      formulas: [
        { tex: '\\lambda \\approx \\frac{hc}{E_g}', caption: 'The emission wavelength follows the band gap of the semiconductor.' },
        { tex: '\\theta \\approx \\frac{d}{f}', caption: 'Residual full divergence of a collimated LED: die size d over collimator focal length f. A 1 mm die behind a 20 mm lens leaves about 50 mrad, close to 3°.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The LED is a packaged source: the die and its collimator are one element, and
        what leaves the housing is a collimated beam of the width you set, made of ordinary
        rays that travel until something stops them. This is what separates it from the
        Point source, which is the bare emitter: isotropic, and visible only as far as its
        capture range unless a lens or a mirror collects it.</p>
        <p>Choose a preset or a custom centre wavelength and width. Each single-colour
        preset is one Gaussian band. The white preset is two: a blue peak near
        450&nbsp;nm and a phosphor band near 580&nbsp;nm, carried as one spectrum with both
        parts in it. Filters, dichroics, etalons and the spectrometer integrate against
        that shape, so a long-pass filter at 500&nbsp;nm removes the blue peak and leaves
        the phosphor band, and a prism or grating fans the whole spectrum out by colour.
        The undispersed white beam is drawn in the pale mixed-light colour used for any
        broadband beam.</p>
        <p>The LED is an incoherent source. It has no coherence setting, and its beams
        never interfere: where two of them meet on a detector, their powers add. An
        interferometer built with an LED shows no fringes.</p>`,
      limitations: `<p>The presets are illustrative shapes, not any manufacturer's
        datasheet, and the spectrum does not shift with drive current or temperature. The
        beam leaves perfectly collimated: the residual divergence a real die size imposes
        is not modelled, and neither is the non-uniform, die-shaped intensity across a real
        LED beam. The emission is steady; pulsed or modulated drive is not represented. The
        light is unpolarized.</p>`,
    },
    related: ['pointsource', 'cwlaser', 'sclaser', 'filter', 'dichroic', 'spectrometer'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Light-emitting Diodes', url: 'https://www.rp-photonics.com/light_emitting_diodes.html' },
      { label: 'RP Photonics Encyclopedia — White Light Sources', url: 'https://www.rp-photonics.com/white_light_sources.html' },
    ],
  },

  {
    type: 'pointsource',
    summary: "Emits light in all directions with a monochromatic, broadband, or gas-discharge spectrum, for exploring collection and collimation by nearby optics.",
    title: 'Point source',
    category: 'Sources',
    realWorld: {
      html: `
        <p>Not every source is a laser, and most of optics predates the ones that are. A
        point source is the opposite limit: light leaving a region small enough to treat as
        a point, spreading into every direction at once, with no fixed phase relationship
        between one direction and the next. A fluorescing molecule, the tip of a fiber, an
        arc between two electrodes and a pinhole in a screen all behave this way.</p>
        <p>Two consequences follow, and between them they explain most of what such a
        source is like to work with. The first is that the power falls as
        <span class="w">1/r&sup2;</span> — spread over a sphere whose area grows with the
        square of the distance — so an isotropic emitter is dim at any useful range unless
        something gathers its light. The second is that you cannot get the brightness back.
        Étendue, the product of source area and solid angle, cannot be reduced by any
        passive optic; a lens can redirect an emitter's output but not concentrate it
        beyond what its own size and spread allow. This is exactly why a laser can be
        focused to a diffraction-limited spot and a lamp cannot, and it is a geometric
        limit rather than an engineering one.</p>
        <h3>Gas discharge lamps</h3>
        <p>The most useful incoherent point sources in a laboratory are gas discharge
        lamps, and what makes them useful is that they do not emit a continuum. Passing a
        current through a low-pressure gas excites its atoms, and they radiate on the
        discrete transitions that atom happens to have — a <strong>line spectrum</strong>,
        fixed by atomic structure rather than by temperature${cite(1)}. Low pressure is part
        of the design and not an accident: it keeps collisions rare, so the lines stay
        narrow instead of being pressure-broadened into a smear${cite(2)}.</p>
        <p>Those wavelengths are reproducible to a small fraction of a nanometre, which is
        why such lamps are also called <em>calibration lamps</em>: mercury's 546.074&nbsp;nm
        green, sodium's 589&nbsp;nm doublet and helium's 587.5618&nbsp;nm yellow are
        standard lines an instrument can be checked against${cite(2)}.</p>
        <p>The line <em>strengths</em> are a different matter, and it is worth being blunt
        about it. Relative intensities depend on how the discharge is excited and drift with
        drive current and lamp age; they are usually not specified at all${cite(2)}. The
        standard tabulations carry the same warning — the RIT compilation of discharge
        spectra, built from Reader and Corliss's <em>Line Spectra of the Elements</em>, notes
        that its line intensities "may be quite different in the lamp you observe" and that
        the excitation conditions behind the tabulated values are not
        recorded${cite(1)}. Wavelengths are data; intensities are an
        illustration.</p>
        <p>What you can rely on is the pattern. Sodium's pair of close yellow lines, neon's
        dense red-orange group, hydrogen's four Balmer lines and mercury's blue-green-yellow
        set are recognisable on sight, and that recognisability is the whole reason a
        spectroscopy course starts here.</p>`,
      formulas: [
        { tex: 'E = \\frac{P}{4\\pi r^{2}}', caption: 'Irradiance E at distance r from an isotropic emitter of total power P: the inverse-square law is why light nothing collects becomes too faint to matter beyond some distance.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The point source emits rays evenly over its <strong>emission angle</strong> —
        the full 360&deg; by default — and a ray that nothing catches is drawn as a glow
        that <strong>fades within about 110&nbsp;mm</strong>. That fading stands in for
        the inverse-square law above: an isotropic emitter grows too faint to matter at a
        distance, and one whose rays all ran forever would bury the bench in lines.</p>
        <p>The <strong>capture range</strong> sets that distance: how far from the source
        its light can still be caught. Within it, every optical element acts on the light
        as it would on any other: glass refracts it, a <a href="../filter/">filter</a>
        filters it, a <a href="../detector/">detector</a> facing the source reads it, and a
        beam block stops it. A lens, a <a href="../mirror/">mirror</a>, a detector or a fiber
        tip collects the light — every element in the Lenses, Mirrors and Detectors groups
        does — and what leaves a lens or a mirror is ordinary light that travels on at any
        distance. Any other optic
        hands on light that is still spreading from the source, so it keeps only the range
        that is left: a filter 300&nbsp;mm away passes light that can still be caught for
        another 700&nbsp;mm, and fades after that. The housing of a laser or another source
        does not catch the light. The range is 1&nbsp;m for a newly placed source and can be
        set from 110&nbsp;mm to 100&nbsp;m. It is a drawing convention, not attenuation:
        caught light arrives at full ray weight, and light nothing catches is not traced
        further.</p>
        <p><strong>Caught by</strong> chooses the rule. <em>Any optic</em> is the default.
        Under <em>Collectors</em> only lenses, mirrors, detectors and fiber tips catch the
        light: a filter or a polarizer in front of one acts on the light without collecting
        it, and something opaque in the way hides it. A sketch saved before the choice
        existed opens with the rule it was drawn with, shown as <em>Lenses &amp; mirrors</em>:
        the same, except that a detector facing the source reads nothing. Such a sketch also
        keeps the 165&nbsp;mm range it was drawn with. Choose <em>Collectors</em> or
        <em>Any optic</em> to update it.</p>
        <p>The <strong>Rays</strong> slider and exact number field allow 4 to 4096 angular samples; the
        slider steps by ratio — every count up to 48, then about 6&nbsp;% per step — so 4 to
        128 rays take some 40&nbsp;% of its travel, and the number field takes any exact count. More
        rays resolve small collecting apertures more reliably, at increased tracing cost.
        Dense point sources use a canvas layer on screen; measurements use every
        authored ray and SVG exports retain the traced vector paths. Pan, zoom and
        selection changes reuse the trace while the optical setup stays unchanged.</p>
        <p>The embedded bench above shows the arrangement that makes collection
        clearest: a <a href="../oap/">parabolic mirror</a> with the source exactly at its
        focus, 25&nbsp;mm in front of the vertex, turning isotropic emission into a parallel
        beam. That is how a lamp or an arc is collimated in a real instrument, and a
        parabola does it without chromatic aberration — which matters here, because a lamp
        emits many wavelengths at once.</p>
        <h3>Lamp mode</h3>
        <p>Setting <strong>Source</strong> to <em>Gas discharge lamp</em> changes what the
        element emits and how it is drawn: a pen-ray tube rather than a star, tinted by its
        own lines, and emitting a fixed line spectrum instead of a wavelength you type.
        Eight lamps are available — mercury, sodium, cadmium, helium, hydrogen, neon,
        caesium and argon — each carrying the standard lines it is bought for.</p>
        <p>The lines are carried as lines, not as a sampled curve. A
        <a href="../grating/">grating</a> fans exactly the wavelengths that are present and
        none in between, a <a href="../filter/">filter</a> passes or blocks each one on its
        own, and the <a href="../spectrometer/">spectrometer</a> draws them as separate
        peaks. Sodium ships as its D doublet rather than as the single mean wavelength,
        because the pair is what makes sodium recognisable and the two do resolve.</p>
        <p>Relative line strengths are nominal, and deliberately coarse. They are set to
        make each lamp look like itself, not to be photometry — for the reason given above,
        a real lamp's ratios are not a fixed property of the element at all.</p>
        <p><strong>Neither mode can interfere</strong>, and that is correct rather than a
        limitation. Coherent field reconstruction in this tracer is reserved for a sized,
        monochromatic continuous-wave laser or an enabled sized pulsed/supercontinuum source; point sources carry power only. A lamp
        in an interferometer therefore produces no fringes, which is what an incoherent
        source does.</p>`,
      formulas: [],
      limitations: `<p>The capture range and the fade are a modelling device, not physics.
        Real isotropic light does not stop at a boundary — it keeps going, growing weaker as
        1/r&sup2; — and the range here is a distance you set rather than anything derived
        from the source's power or the detector's sensitivity. An optic just outside it
        catches nothing when a real one would catch a little, and light caught inside it
        arrives at full ray weight however far it travelled. The rays sample the emission
        angle evenly, so a small optic between two sampled directions can be missed: raise
        the ray count to check one.</p>
        <p>The source is a true point, so it has no étendue: the one property that most
        constrains real incoherent sources is absent, and a lens can focus this light to a
        spot no real lamp could reach. There is no arc length, no electrode geometry, and no
        angular distribution other than uniform — a real discharge is neither a point nor
        isotropic.</p>
        <p>Lamp line strengths are illustrative and no absolute radiometry is attached to
        them, so a lamp's output is a relative weight rather than watts. Line widths are not
        modelled at all: each line is treated as monochromatic, with no Doppler, pressure or
        Stark broadening, and no self-absorption of the strong resonance lines — which is a
        real effect in sodium lamps in particular. Nor is there any continuum background
        beneath the lines, which a real discharge always has to some degree.</p>`,
    },
    related: ['cwlaser', 'sclaser', 'oap', 'spectrometer', 'grating'],
    citations: [
      { label: 'M. Richmond, “Spectra of Gas Discharges,” RIT PHYS 230 — simulated discharge spectra from Reader &amp; Corliss, “Line Spectra of the Elements” (CRC Handbook / NSRDS-NBS 68), with the author\'s own warning that tabulated line intensities need not match the lamp in front of you', url: 'http://spiff.rit.edu/classes/phys230/lectures/spectrographs/spectral_lines/index.html' },
      { label: 'R. Paschotta, “Spectral Lamps,” RP Photonics Encyclopedia; doi:10.61835/zgq', url: 'https://www.rp-photonics.com/spectral_lamps.html' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Gas Discharge Lamps', url: 'https://www.rp-photonics.com/gas_discharge_lamps.html' },
      { label: 'NIST Atomic Spectra Database — line wavelengths and relative intensities', url: 'https://www.nist.gov/pml/atomic-spectra-database' },
      { label: 'RP Photonics Encyclopedia — Etendue', url: 'https://www.rp-photonics.com/etendue.html' },
    ],
  },

  {
    type: 'mirror',
    summary: "Reflects light from a flat surface with adjustable size and reflectivity, for folding beam paths and controlling the power sent onward.",
    title: 'Mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>Reflection at a smooth interface follows the law of reflection: the angle of
        incidence equals the angle of reflection, both measured from the surface normal,
        with the incident and reflected rays in the same plane. In vector form, an
        incident direction <span class="w">d̂</span> reflecting off a surface with unit
        normal <span class="w">n̂</span> becomes:</p>`,
      formulas: [
        { tex: "\\hat{d}' = \\hat{d} - 2(\\hat{d}\\cdot\\hat{n})\\,\\hat{n}", caption: 'Vector form of the law of reflection.' },
        { tex: 'R = \\left(\\frac{n_1 - n_2}{n_1 + n_2}\\right)^{2}', caption: 'Fresnel reflectance at normal incidence for an uncoated dielectric interface — real mirrors instead use a metal or multilayer dielectric coating engineered for R close to 1 (or a deliberately partial value for an output coupler).' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>OpticalSetup implements the exact vector law of reflection shown above — the
        mirror surface's normal is computed from its two drawn endpoints, so rotating or
        resizing a mirror changes the reflected direction correctly at any angle.
        Reflectivity is a single configurable percentage: at 100% every ray reflects; below
        that, each incident ray splits into a reflected branch carrying fraction
        <span class="w">R</span> of the intensity and a transmitted branch carrying
        <span class="w">1 − R</span>, which is how a partially-reflective cavity mirror or
        output coupler is modeled.</p>
        <p>The reflection also changes the polarization the way an ideal mirror does. The
        s direction points out of the screen and stays put, while the p direction, in the
        drawing plane and perpendicular to the ray, turns over with the ray. In Stokes terms
        <span class="w">s₁</span> is kept and <span class="w">s₂</span> and
        <span class="w">s₃</span> change sign: p and s light come back as they went in, one
        diagonal becomes the other, and right circular light becomes left circular. Every
        specular reflection in the app does this, from dichroics and beamsplitters to
        gratings and the two faces of a retroreflector, so two mirrors give the state back
        and one does not.</p>`,
      formulas: [
        { tex: 'M_{\\text{mirror}} = \\operatorname{diag}(1,\\;1,\\;-1,\\;-1)', caption: 'The Mueller matrix of an ideal mirror, acting on (S₀, S₁, S₂, S₃) in the basis of the ray: p in the drawing plane, s out of it.' },
      ],
      limitations: `<p>Reflectivity is a single flat number: real coatings vary with angle
        of incidence and polarization (s- vs p-plane), and a metal mirror's reflectance
        varies with wavelength. None of that is modeled — <span class="w">R</span> is
        constant regardless of incidence angle, polarization, or color. The polarization
        change is that of an ideal mirror: the small phase difference a real metal or
        dielectric coating adds between s and p, which turns linear light slightly
        elliptical, is not modeled.</p>`,
    },
    related: ['cmirror', 'cmirrorx', 'oap', 'galvo', 'retroreflector', 'bs'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'lens',
    summary: "Focuses light with a positive thin-lens focal length, providing a simple paraxial model for collimation, image formation, and beam relays.",
    title: 'Thin convex lens',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A thin lens bends light by refraction at its two curved surfaces. In the
        paraxial approximation — rays close to the optical axis, at small angles — those
        two refractions collapse into a single relationship between object distance
        <span class="w">dₒ</span>, image distance <span class="w">dᵢ</span>, and focal
        length <span class="w">f</span>:</p>`,
      formulas: [
        { tex: '\\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}', caption: 'The thin-lens equation.' },
        { tex: 'm = -\\frac{d_i}{d_o}', caption: 'Transverse magnification — negative sign means an inverted image for a real image from a positive lens.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Rather than tracing the thin-lens equation for one axial object point at a
        time, OpticalSetup applies the equivalent <strong>paraxial ray-transfer
        relation</strong> to every individual ray that crosses the lens plane. For a ray
        crossing at height <span class="w">h</span> from the optical axis with incoming
        slope <span class="w">u</span> (the ratio of its transverse to axial direction
        components), the outgoing slope is:</p>`,
      formulas: [
        { tex: "u' = u - \\frac{h}{f}", caption: 'Paraxial ray-transfer equation for a thin lens — the same physics as the lens equation above, applied per-ray so any bundle of rays (not just one object point) focuses correctly.' },
      ],
      limitations: `<p>This is genuine paraxial optics, not a hand-wavy "bend toward
        focus": a beam of parallel rays offset from the axis really does converge at the
        back focal point, and an object arrow really does form an inverted, magnified, or
        demagnified image at the position the lens equation predicts. What's missing is
        everything paraxial theory leaves out by construction — spherical and chromatic
        aberration, finite lens geometry, and any behavior for rays far from the axis or
        at large angles. For pulse reporting only, the lens silently assumes N-BK7 and a
        centre thickness from spherical sag plus 2.5&nbsp;mm edge thickness. That
        diameter-aware estimate is typically within about 10% for ordinary plano-convex
        catalogue singlets; it does not change the traced ray geometry.</p>`,
    },
    related: ['lensc', 'metalens', 'thicklens', 'telescope', 'objective', 'cmirror'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Lenses', url: 'https://www.rp-photonics.com/lenses.html' },
    ],
  },

  {
    type: 'metalens',
    summary: "Focuses light through a flat phase-gradient model with adjustable efficiency, using either diffractive chromatic focusing or an idealized achromatic band.",
    title: 'Metalens',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A metalens is a flat optical surface patterned with subwavelength
        structures. Those meta-atoms impose a position-dependent phase delay instead
        of relying on the curved entrance and exit faces of a glass lens. An ideal
        focusing phase profile at design wavelength <span class="w">λ₀</span> is
        hyperbolic rather than the quadratic profile of the paraxial limit:</p>`,
      formulas: [
        { tex: '\\phi(r,\\lambda_0) = -\\frac{2\\pi}{\\lambda_0}\\left(\\sqrt{f_0^2+r^2}-f_0\\right) \\pmod{2\\pi}', caption: 'Ideal phase required to bring a normally incident plane wave to a focus f₀ from radius r.' },
        { tex: '\\mathrm{NA} = \\sin\\!\\left[\\arctan\\!\\left(\\frac{D}{2|f_0|}\\right)\\right]', caption: 'Geometric numerical aperture in air for clear diameter D and focal length f₀.' },
      ],
      html2: `
        <p>The direction of that colour error is the surprising part, and worth
        holding on to: a metalens is chromatic the <em>opposite</em> way round from
        glass. A refractive lens has a higher index in the blue, so blue comes to a
        focus <em>nearer</em> than red. A diffractive surface has a focal length
        inversely proportional to wavelength, so <strong>red focuses nearer and blue
        further away</strong>. Their colour fringes therefore run in opposite
        directions — which is also why a diffractive surface can be used to cancel
        the chromatic aberration of a refractive one rather than compounding it.</p>
        <p>A phase pattern fabricated for one wavelength normally has strong
        diffractive chromaticity: longer wavelengths focus nearer and shorter
        wavelengths focus farther away. Achromatic metalenses add engineered group
        delay, but bandwidth, aperture, NA, polarization response, and efficiency are
        coupled design constraints rather than independent knobs${cite(1)}. Practical
        focusing efficiency also sends some incident power into zeroth order, unwanted
        diffraction orders, reflection, absorption, and scatter${cite(2)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>OpticalSetup treats the patterned surface as a zero-thickness paraxial
        phase-gradient proxy. In <strong>Chromatic</strong> mode, the nominal focal
        length <span class="w">f₀</span> is exact at the design wavelength and every
        sampled wavelength follows the ordinary diffractive scaling:</p>`,
      formulas: [
        { tex: 'f(\\lambda) = f_0\\frac{\\lambda_0}{\\lambda}', caption: 'The wavelength-dependent focal length used by the chromatic metalens trace.' },
        { tex: "u' = u - \\frac{h}{f(\\lambda)}", caption: 'Each sampled wavelength then uses the same paraxial ray-transfer relation as the ideal thin lens.' },
      ],
      html2: `
        <p>A broadband ray is expanded into the same weighted wavelength samples used
        by prisms and gratings, making axial color visible in the actual traced paths.
        <strong>Idealized achromatic band</strong> holds <span class="w">f=f₀</span>
        inside the chosen range and transitions continuously back to diffractive
        scaling outside it. Focusing efficiency attenuates the focused output by the
        configured power fraction.</p>`,
      limitations: `<p>No phase map or electromagnetic field is propagated. The
        simulator does not design meta-atoms, derive efficiency, show the unfocused
        zeroth order, validate group-delay feasibility, or calculate polarization
        conversion, PSF, MTF, Strehl ratio, diffraction-limited spot size, field angle,
        aberrations, substrate effects, or fabrication tolerances. Achromatic mode is
        explicitly an idealized system-level behavior, not proof that the selected
        diameter, NA, bandwidth, and efficiency can be fabricated together.</p>`,
    },
    related: ['lens', 'thicklens', 'grating', 'slm', 'objective'],
    // These two back the cited claims in the prose, so they belong in
    // `citations` -- that is what emits the #ref anchors the [1]/[2]
    // superscripts link to. Left only in `resources`, both links were dead.
    citations: [
      { label: 'Arbabi et al., “Subwavelength-thick lenses with high numerical apertures and large efficiency,” Nature Communications 6, 7069 (2015)', url: 'https://doi.org/10.1038/ncomms8069' },
      { label: 'Khorasaninejad et al., “Metalenses at visible wavelengths,” Science 352, 1190–1194 (2016)', url: 'https://doi.org/10.1126/science.aaf6644' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Diffractive Optics', url: 'https://www.rp-photonics.com/diffractive_optics.html' },
      { label: 'RP Photonics Encyclopedia — Chromatic Aberrations', url: 'https://www.rp-photonics.com/chromatic_aberrations.html' },
    ],
  },

  {
    type: 'lensc',
    summary: "Spreads light with a negative thin-lens focal length, for exploring virtual foci, beam expansion, and the behavior of diverging optical systems.",
    title: 'Thin concave lens',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A concave (diverging) lens obeys the exact same thin-lens equation as a convex
        one — the only difference is the sign of <span class="w">f</span>. A negative
        focal length always produces a negative image distance for a real object, which
        means a concave lens can <em>never</em> form a real image on its own: the rays
        always appear to diverge from a virtual, upright, reduced image on the same side
        as the object.</p>`,
      formulas: [
        { tex: '\\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}, \\qquad f < 0', caption: 'The thin-lens equation with a negative focal length — the defining property of a diverging lens.' },
      ],
      html2: `
        <p>Concave lenses correct myopia (short-sightedness) in eyeglasses, and paired
        with a convex lens they make a compact Galilean telescope or beam expander — see
        the telescope page.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>This is literally the same component as the <a href="../lens/">convex
        lens</a> — same paraxial ray-transfer relation <span class="w">u' = u −
        h/f</span>, same registry entry under the hood — just defaulting to a negative
        focal length. Setting a positive focal length on this element makes it behave
        exactly like a convex lens, and vice versa: the sign of <span class="w">f</span>
        is the only thing that determines converging versus diverging behavior anywhere
        in OpticalSetup.</p>`,
      formulas: [],
      limitations: `<p>Same caveats as the thin convex lens: exact paraxial geometry with no
        spherical or chromatic aberration. GDD alone uses the same diameter-aware N-BK7
        sag estimate (roughly a 10% class estimate); the assumed thickness never becomes
        traced geometry.</p>`,
    },
    related: ['lens', 'metalens', 'thicklens', 'telescope', 'objective'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Lenses', url: 'https://www.rp-photonics.com/lenses.html' },
    ],
  },

  {
    type: 'thicklens',
    summary: "Refracts light through two separated spherical or flat glass surfaces, exposing the effects of thickness, spherical aberration, chromatic focus, and dispersion.",
    title: 'Thick spherical lens',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A real singlet has finite centre thickness and two separately refracting
        surfaces${cite(1)}. Its paraxial power therefore depends on both signed radii, the
        glass index, and the separation between the faces${cite(2)}. Effective focal length is
        measured between principal planes; back focal distance is the rear-vertex-to-focus
        distance for collimated light, so the two numbers are not generally equal.</p>
        <p>At a large aperture, a spherical surface does not send every ray height to one
        axial point: marginal rays focus closer to a positive lens than paraxial rays,
        producing longitudinal spherical aberration and its visible caustic${cite(3)}.
        Optical-glass index also varies with wavelength, so an uncorrected singlet has
        longitudinal chromatic aberration.</p>`,
      formulas: [
        {
          tex: '\\Phi=(n-1)\\left(\\frac{1}{R_1}-\\frac{1}{R_2}+\\frac{(n-1)d}{nR_1R_2}\\right),\\qquad f=\\frac{1}{\\Phi}',
          caption: 'Thick lensmaker equation in air.',
        },
        {
          tex: '\\mathrm{BFD}=f\\left(1-\\frac{(n-1)d}{nR_1}\\right)',
          caption: 'Back focal distance from the rear vertex for collimated input along the element\'s local +x direction.',
        },
        {
          tex: 'V_d=\\frac{n_d-1}{n_F-n_C}',
          caption: 'Abbe number: lower values mean stronger dispersion between the visible F and C reference lines.',
        },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>OpticalSetup intersects each ray with the two drawn plane or exact circular-arc
        faces, applies vector Snell refraction at each boundary, tracks the ray while it
        is inside the glass, and supports total internal reflection. Focal length and
        back focal distance are derived paraxial summaries of that geometry at the
        587.6&nbsp;nm d line; the tracer never aims rays at either reported point.
        Spherical and chromatic aberration therefore emerge from the traced surfaces and
        wavelength-dependent index rather than being drawn as an effect.</p>
        <p>In the default left-to-right orientation, positive radius means the centre of
        curvature lies toward local +x. A biconvex singlet is therefore
        <span class="w">R₁ &gt; 0</span> and <span class="w">R₂ &lt; 0</span>;
        <span class="w">R = 0</span> makes that face plane. The Shape readout names the
        resulting profile so the sign convention can be checked directly.</p>
        <p>The selectable catalogue glasses (fused silica, calcium fluoride (CaF₂) and the SCHOTT N-BK7, N-FK51A,
        N-SK16, F2, N-SF5, N-SF10, N-SF11, N-SF14, N-SF57 and N-LASF9) use each glass's
        published dispersion fit${cite(4, 5)}, listed as "Common glasses"; under each maker's
        name the menu also lists 74 more crown, flint, lanthanum and moulding glasses from the
        SCHOTT, OHARA, CDGM and HOYA catalogues. If a requested radius is too
        small for the clear aperture, or the centre thickness would make the faces cross,
        the inspector shows the exact constructible geometry the tracer uses instead of
        hiding the adjustment.</p>
        <p><strong>Two glass bodies must not touch.</strong> The tracer ignores any
        intersection closer than 0.05&nbsp;mm along a ray, so a pair of coincident
        interfaces loses one of them and the ray wrongly exits into air. Building a
        cemented doublet by pushing two singlets together therefore gives an answer that
        is not obviously broken, just wrong — measured on a crown+flint pair, the focus
        lands 4&nbsp;mm short with one interface silently skipped. Leave at least
        0.06&nbsp;mm between them and both interfaces come back; the inspector warns when
        anything is closer. That gap costs about 0.1% of the back focal distance, and a
        real cemented group is a 10–20&nbsp;µm layer of not-quite-glass anyway. Nested or
        fully overlapping bodies are a separate unsupported case — boundaries are never
        merged.</p>`,
      formulas: [
        {
          tex: 'n^2(\\lambda)=1+\\sum_i\\frac{B_i\\lambda^2}{\\lambda^2-C_i}',
          caption: 'Three-term Sellmeier curve used for catalogue-glass index and dispersion.',
        },
      ],
      limitations: `<p>This is a 2D meridional geometric trace with spherical or plane
        faces only. It does not model skew rays, diffraction, aspheres, full 3D off-axis
        aberrations, coatings, stress birefringence, manufacturing
        tolerances, temperature dependence, or absorption bands. GDD uses the analytic
        second derivative of the selected Sellmeier curve and the actual traced distance
        in glass; the material contribution is generally within a few percent where the
        catalogue curve is valid. With <em>Surfaces</em> set to <em>Per-surface transmission</em>, the default,
        each face applies a flat configured percentage and total internal reflection
        acts as an ideal mirror. Set to <em>Bare glass (Fresnel)</em>, each face
        transmits s and p by the Fresnel equations at the angle the ray actually meets
        it, as a prism's faces do, and total internal reflection shifts the phase of s
        against p; the reflected part of the light is not traced. Treat axial spherical and visible chromatic behavior as
        meaningful within this model and off-axis behavior as qualitative.</p>`,
    },
    related: ['lens', 'lensc', 'objective', 'prism', 'freeglass'],
    citations: [
      { label: 'The Physics Hypertextbook — Spherical lenses', url: 'https://physics.info/lenses/' },
      { label: 'Thorlabs — N-BK7 plano-convex lenses: the lensmaker equation for a thick lens', url: 'https://www.thorlabs.com/n-bk7-plano-convex-lenses-uncoated?tabName=Tutorial' },
      { label: 'RP Photonics Encyclopedia — Spherical aberrations', url: 'https://www.rp-photonics.com/spherical_aberrations.html' },
      { label: 'SCHOTT — Optical-glass collection datasheets', url: 'https://www.schott.com/en-gb/products/optical-glass/-/media/Project/OnEx/Products/O/optical-glass/Downloads/schott-optical-glass-collection-datasheets-english-may2019.pdf' },
      { label: 'I. H. Malitson, “A redetermination of some optical properties of calcium fluoride,” Appl. Opt. 2, 1103 (1963) — CaF₂ Sellmeier curve', url: 'https://doi.org/10.1364/AO.2.001103' },
    ],
    resources: [
      { label: 'SCHOTT — Optical-glass technical properties', url: 'https://www.schott.com/en-gb/products/optical-glass/technical-details' },
    ],
  },

  {
    type: 'asphericlens',
    summary: "Refracts light through conic and polynomial lens surfaces, so changing the surface shape directly changes ray intersections, focusing, and spherical aberration.",
    title: 'Aspheric lens',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A sphere is easy to make and wrong for the job. Grinding two glass surfaces
        against each other with rotation and pressure naturally produces spheres, which is
        why almost every lens ever made has been one — but a sphere does not bring a wide
        collimated beam to a single point. Rays through the outer part of the lens cross the
        axis closer than rays near it, and that gap is
        <a href="../thicklens/">spherical aberration</a>${cite(3)}. It is not a
        manufacturing defect; it is what the shape does.</p>
        <p>The classical fix is more glass: split the power over several elements so each
        bends the light less, and the aberration each contributes partly cancels. That works,
        and it is why a fast camera lens has many elements. An asphere takes the other route
        — keep one element and give it the surface the problem actually calls for.</p>
        <h3>The surface that has no spherical aberration</h3>
        <p>For one conjugate pair the exact surface is known in closed form. Take a
        plano-convex singlet with the <em>flat</em> face toward a collimated beam: light
        enters without deviation, and the curved exit face has to turn a plane wavefront into
        a perfect spherical one converging on the focus. The surface that does it exactly is a
        <strong>hyperboloid</strong> of conic constant</p>`,
      formulas: [
        { tex: 'k = -n^{2}', caption: 'The conic constant that eliminates spherical aberration for a plano-convex singlet focusing a collimated beam, with the curved face toward the focus. For N-BK7 at 587.6 nm, n = 1.5168 and k = −2.301.' },
        { tex: 'x(y) = \\frac{c\\,y^{2}}{1 + \\sqrt{1 - (1+k)c^{2}y^{2}}} + A_{4}y^{4} + A_{6}y^{6} + A_{8}y^{8}', caption: 'The even-asphere sag, the standard prescription form. c = 1/R is the vertex curvature; k selects the conic; the polynomial terms correct what the conic alone cannot.' },
      ],
      html2: `
        <p>The conic constant names the family: <span class="w">k = 0</span> is a sphere,
        <span class="w">−1 &lt; k &lt; 0</span> an ellipsoid, <span class="w">k = −1</span> a
        paraboloid, and <span class="w">k &lt; −1</span> a hyperboloid. A parabola is the
        shape that collimates a point source <em>by reflection</em> — which is why the
        <a href="../oap/">parabolic mirror</a> exists — but refraction has an index in it, so
        the shape that does the equivalent job in glass is a hyperbola instead.</p>
        <p>One conjugate is all a conic can fix. Correct a lens for a collimated input and it
        is no longer corrected for a nearby object, and nothing about the conic addresses
        off-axis aberrations — coma and astigmatism survive untouched. The
        <span class="w">A₄, A₆, A₈</span> terms exist for that: extra degrees of freedom, each
        beginning at a higher power of the ray height, that let a designer trade residual
        aberrations against each other across a field rather than perfecting a single point.
        They start at fourth order precisely so they leave the paraxial focal length
        alone.</p>
        <h3>Why they are everywhere now</h3>
        <p>Aspheres were long a specialist item because a non-spherical surface cannot be
        made by the natural grinding process. Moulded glass and plastic, single-point diamond
        turning, and deterministic polishing changed the economics, and the result is that
        one moulded asphere now routinely replaces a two- or three-element spherical
        assembly${cite(1)}. Laser diode collimators, fiber-coupling lenses, condensers and
        every phone camera stack rely on them — anywhere the alternative is more elements,
        more weight, more surfaces to coat and more light lost.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Both faces carry an independent radius, conic constant and
        <span class="w">A₄/A₆/A₈</span> set. What matters is that these are not a drawing
        instruction: the tracer <strong>isolates intersections on the analytic profile and
        refracts off its local derivative</strong>, including paired crossings near tangency.
        The same realized analytic faces determine whether a source begins inside the glass.
        Changing <span class="w">k</span> therefore changes where rays actually cross the
        glass and where they end up. There is no paraxial correction applied afterwards —
        the aberration is whatever the surface produces.</p>
        <p>That claim is checkable, and worth checking, because it is the whole point of the
        element. Set up the classic case — flat face toward a collimated beam, curved face
        toward the focus — and sweep the conic while measuring the focused spot:</p>
        <p><strong>k = 0</strong> gives 1.08&nbsp;mm. <strong>k = −2</strong> gives
        0.14&nbsp;mm. <strong>k = −2.3</strong> gives <strong>0.0009&nbsp;mm</strong>.
        <strong>k = −2.6</strong> is back to 0.14&nbsp;mm. The collapse sits at −2.301, which
        is −n² for N-BK7 at that wavelength, and it moves when you change glass: N-SF11 wants
        −3.19, fused silica −2.13. Nothing puts those numbers in — they come out of the
        geometry.</p>
        <p>With <span class="w">k = 0</span> and no polynomial terms the element reduces to
        the <a href="../thicklens/">spherical singlet</a> exactly, which is the other half of
        the same claim: same throughput, same focus, same aberration. Radii follow the same
        Cartesian sign convention, so a prescription can be moved between the two.</p>
        <h3>Realized versus requested</h3>
        <p>Three constraints are applied to keep a prescription physical, and all three are
        reported rather than applied quietly. A conic with
        <span class="w">1 + k &gt; 0</span> has a finite radial extent, so a radius too short
        for the requested aperture is increased until the aperture fits on the surface.
        Centre thickness is increased when needed to leave a real edge. And the aspheric
        departure is bounded: if <span class="w">A₄y⁴ + A₆y⁶ + A₈y⁸</span> exceeds the
        semi-aperture anywhere across the clear aperture, all three coefficients are scaled
        by a common factor until it does not.</p>
        <p>That third one is easier to reach than it looks, and it is worth knowing where.
        At the default 25.4&nbsp;mm diameter the departure bound bites at about
        <span class="w">A₄ = 5&nbsp;×&nbsp;10⁻⁴</span>, so a typed
        <span class="w">A₄ = 0.001</span> is traced at roughly half its value. Because the
        three terms are scaled together the ratio between them is preserved, but the surface
        traced is not the surface requested — it is a smaller relative of it. Real catalogue
        aspheres sit far below this, in the <span class="w">10⁻⁵</span> range and below,
        where nothing is rescaled; the guard exists so that a hand-edited or stale scene
        cannot produce a metre-deep surface. The inspector reports the geometry actually
        traced, so a rescaled prescription is visible rather than inferred.</p>`,
      formulas: [],
      limitations: `<p>This is a 2D meridional section of a rotationally symmetric lens, so
        only aberrations that live in that plane can appear. Spherical aberration and
        defocus do; coma, astigmatism and field curvature need the third dimension or a real
        off-axis field and do not — which means the <span class="w">A₄/A₆/A₈</span> terms
        cannot be used here for the field-balancing job they mostly exist to do in real
        designs. There are no skew rays.</p>
        <p>The paraxial focal length and back focal distance in the panel are computed from
        vertex curvature and centre thickness, exactly as for a spherical singlet, because
        neither the conic nor the polynomial terms change curvature at the vertex. They
        therefore describe the paraxial limit and say nothing about the aberration the rest
        of the surface produces. How little they say is easy to measure: for the default
        prescription the panel quotes a back focal distance of 54.094&nbsp;mm, and a traced
        ray at the very edge of the clear aperture crosses the axis 11&nbsp;µm from it —
        while the <em>same</em> lens with <span class="w">k₁</span> set to 0 keeps the
        identical quoted number and focuses its edge ray 2.8&nbsp;mm short. Two lenses,
        one readout, a 250-fold difference in what actually happens. The ray trace is the
        thing to look at.</p>
        <p>Nothing here is manufactured: there is no surface figure error, no roughness, no
        centring tolerance, and no coating: on the default per-surface transmission every
        face loses the same fixed fraction at any wavelength and angle, and on bare glass the
        loss follows the Fresnel equations alone. A real asphere is corrected for one conjugate and one wavelength; this one is
        as good as its prescription at every wavelength the glass transmits, with only the
        catalogue dispersion moving the answer.</p>
        <p>With <em>Surfaces</em> set to <em>Per-surface transmission</em>, the default,
        each face applies a flat configured percentage and total internal reflection
        acts as an ideal mirror. Set to <em>Bare glass (Fresnel)</em>, each face
        transmits s and p by the Fresnel equations at the angle the ray actually meets
        it, as a prism's faces do, and total internal reflection shifts the phase of s
        against p; the reflected part of the light is not traced.</p>`,
    },
    related: ['thicklens', 'lens', 'lensgroup', 'oap', 'metalens'],
    citations: [
      { label: 'Edmund Optics — “All About Aspheric Lenses”: how aspheres replace multi-element spherical assemblies, and how they are manufactured', url: 'https://www.edmundoptics.com/knowledge-center/application-notes/optics/all-about-aspheric-lenses/' },
      { label: 'R. Paschotta, “Aspheric Optics,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/aspheric_optics.html' },
      { label: 'R. Paschotta, “Spherical Aberrations,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/spherical_aberrations.html' },
    ],
    resources: [
      { label: 'ISO 10110-12 — the even-asphere surface description used for optical prescriptions', url: 'https://www.iso.org/standard/61143.html' },
      { label: 'Thorlabs — Aspheric lens selection guide', url: 'https://www.thorlabs.com/newgrouppage9.cfm?objectgroup_id=6975' },
    ],
  },

  {
    type: 'lensgroup',
    summary: "Traces an editable sequence of glass surfaces and air gaps, for exploring compound lenses, achromatic doublets, aperture stops, and material dispersion.",
    title: 'Lens group',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A compound lens is specified as an ordered <strong>surface table</strong>.
        Each row names one refracting surface by its signed radius, gives the axial
        distance to the next surface, and names the optical medium after it. The
        convention is compact because the same rows describe both shape and topology:
        consecutive glass media form neighbouring elements in a cemented group, while
        an air medium followed by another glass creates a real air space.</p>
        <p>Achromatic doublets exploit that topology by pairing crown and flint glasses
        whose dispersion and powers oppose one another. Their net focal power remains
        useful while the first-order F- and C-line focal shift approaches zero. Published
        optical-glass catalogues therefore specify both the d-line index and the Abbe
        number used to compare dispersion${cite(1)}.</p>`,
      formulas: [
        {
          tex: '\\omega^+=\\omega^- - y\\frac{n_2-n_1}{R},\\qquad y^+=y^-+t\\frac{\\omega}{n}',
          caption: 'Paraxial refraction and transfer in reduced angle ω = nu, applied in surface-table order.',
        },
        {
          tex: '\\frac{\\Phi_1}{V_1}+\\frac{\\Phi_2}{V_2}\\approx 0',
          caption: 'First-order achromat condition: crown and flint chromatic powers cancel while their ordinary powers add.',
        },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Each editable row is <strong>radius R · thickness to next · medium
        after</strong>. Radius uses exactly the thick-singlet convention: for the
        default left-to-right direction, positive R puts the centre of curvature toward
        local +x, negative R puts it toward −x, and zero is a plane. The last row always
        exits into air and has no following thickness.</p>
        <p>The table is turned into one closed boundary per glass body. Every ray meets
        the drawn plane or exact circular-arc faces and refracts with the selected
        glass's wavelength-dependent index. The focal length and back focal distance
        readouts are a separate paraxial surface-by-surface summary; the tracer never
        aims rays at them. Longitudinal colour is reported as the difference between the
        F- and C-line back focal distances, so the supplied singlet and achromat presets
        can be compared at the same nominal 100&nbsp;mm focal length.</p>
        <p>Cemented and air-spaced groups are not separate element types. Consecutive
        glass rows make a cemented interface; an air row makes an authored air gap. A
        cemented interface is realized as two equal-radius faces separated by
        0.06&nbsp;mm of air. That tiny gap is deliberate: the tracer ignores a new hit
        within 0.05&nbsp;mm of the previous one, so coincident glass boundaries would
        silently lose an interaction and send the ray into the wrong medium. The gap,
        the outlines, the exact trace, and every cardinal readout all use the same
        realized prescription.</p>
        <p>The clear aperture can also change that prescription. If widening it would
        make two spherical faces cross at the rim, OpticalSetup thickens that body until
        at least 0.4&nbsp;mm of edge remains and moves every downstream surface with it.
        The readouts follow the adjusted geometry rather than continuing to quote the
        impossible typed shape.</p>
        <p>An air row can carry an aperture stop. Its two absorbing segments block light
        outside the configured clear diameter without adding power; stopping down a
        fast group therefore reduces its visible spherical caustic by rejecting the
        marginal rays. “Null F–C colour” varies the chosen row's radius by deterministic
        bisection, but accepts a solution only when it keeps a finite focal length with
        the original sign and comparable power. Any first row edit — including the
        purple on-canvas last-radius control — copies an active preset into a custom
        table instead of pretending a preset was edited when it was still authoritative.</p>`,
      formulas: [
        {
          tex: '\\Delta z_{FC}=\\mathrm{BFD}(486.1\\,\\mathrm{nm})-\\mathrm{BFD}(656.3\\,\\mathrm{nm})',
          caption: 'The axial-colour readout and the quantity the row action nulls.',
        },
      ],
      limitations: `<p>This is a 2D meridional geometric model with spherical or plane
        faces. On-axis spherical and visible longitudinal chromatic behavior emerge from
        the geometry and are meaningful within that scope; off-axis behavior is
        qualitative. The model does not include skew rays, aspheres, diffraction,
        quantitative coma or astigmatism, field curvature, coatings,
        cement index, manufacturing tolerances, or a full optical-design merit function.
        The 0.06&nbsp;mm cement gap is a tracer workaround rather than a physical cement
        model. Catalogue glasses use two-term visible-band Cauchy fits anchored to nd and
        Abbe number${cite(1)}, not full Sellmeier curves; deep-UV, infrared, and temporal
        dispersion claims are outside this element's scope. With <em>Surfaces</em> set to <em>Per-surface transmission</em>, the default,
        each face applies a flat configured percentage and total internal reflection
        acts as an ideal mirror. Set to <em>Bare glass (Fresnel)</em>, each face
        transmits s and p by the Fresnel equations at the angle the ray actually meets
        it, as a prism's faces do, and total internal reflection shifts the phase of s
        against p; the reflected part of the light is not traced.</p>`,
    },
    related: ['thicklens', 'lens', 'objective', 'prism', 'freeglass'],
    citations: [
      { label: 'SCHOTT — Optical-glass collection datasheets', url: 'https://www.schott.com/en-gb/products/optical-glass/-/media/Project/OnEx/Products/O/optical-glass/Downloads/schott-optical-glass-collection-datasheets-english-may2019.pdf' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Achromatic Optics', url: 'https://www.rp-photonics.com/achromatic_optics.html' },
      { label: 'The Physics Hypertextbook — Spherical lenses', url: 'https://physics.info/lenses/' },
    ],
  },

  {
    type: 'telescope',
    summary: "Combines two thin lenses separated by their focal lengths, for changing beam diameter and comparing the geometry of afocal optical relays.",
    title: 'Conjugated thin lens pair',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>An afocal telescope pairs two lenses a distance
        <span class="w">f₁ + f₂</span> apart so that parallel rays in produce parallel
        rays out — no net focusing power, just a change in beam diameter and angular
        magnification. A <strong>Keplerian</strong> telescope uses two convex lenses and
        has a real, inverted intermediate image at the shared focus between them; a
        <strong>Galilean</strong> telescope uses a convex objective and a concave
        eyepiece, stays upright, and needs no space for an intermediate image — the
        arrangement behind classic opera glasses and compact laser beam expanders.</p>`,
      formulas: [
        { tex: 'M = -\\frac{f_1}{f_2}', caption: 'Angular magnification — negative for the inverted Keplerian case (both lenses convex), positive and upright when f₂ is negative (Galilean).' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Two independent <a href="../lens/">lens</a> surfaces, each applying the same
        paraxial ray-transfer relation, separated by exactly
        <span class="w">f₁ + f₂</span> — the afocal spacing shown by the dashed
        centerline through the icon. Either lens's focal length can be set negative
        independently, so the same element models both configurations: two positive
        focal lengths gives a Keplerian telescope with a real crossing point in the
        middle, while a negative second focal length gives a Galilean telescope that
        never focuses the beam down to a point at all.</p>`,
      formulas: [],
      limitations: `<p>Same paraxial-only physics as a single lens, with no eyepiece
        field-of-view limits, eye relief, or exit-pupil modeling — just the afocal
        geometry and magnification. Each of the two zero-thickness surfaces contributes
        the same silent, diameter-aware N-BK7 sag estimate used by a standalone thin lens,
        typically a roughly 10% class estimate for pulse GDD.</p>`,
    },
    related: ['lens', 'lensc', 'thicklens', 'objective'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Beam Expanders', url: 'https://www.rp-photonics.com/beam_expanders.html' },
    ],
  },

  {
    type: 'objective',
    summary: "Focuses light through an equivalent lens and pupil model, with adjustable working distance, numerical aperture, immersion medium, and generic objective presets.",
    title: 'Objective',
    category: 'Lenses',
    realWorld: {
      html: `
        <p>A real microscope or camera objective is a highly corrected assembly of many
        lens elements, not a single piece of glass — the element count exists almost
        entirely to cancel spherical and chromatic aberration, flatten the field, and
        reach a high numerical aperture without the image falling apart. Numerical
        aperture <span class="w">NA</span> is the single number that matters most: it
        sets the objective's light-gathering cone and, through diffraction, the finest
        detail it can ever resolve, regardless of magnification:</p>`,
      formulas: [
        { tex: '\\mathrm{NA} = n\\sin\\theta', caption: "Numerical aperture depends on both the accepted half-angle and the refractive index of the objective's designed front medium; NA above 1 therefore requires immersion." },
        { tex: 'd \\approx \\frac{\\lambda}{2\\,\\mathrm{NA}}', caption: "The Abbe diffraction limit — the smallest resolvable feature size, set by wavelength and numerical aperture alone." },
        { tex: 'r_{\\text{BFP}} \\approx f \\cdot \\mathrm{NA}', caption: "Entrance-pupil radius at the back focal plane, for a well-corrected objective (the Abbe sine condition)." },
        { tex: 'M = \\frac{f_{\\text{tube}}}{f_{\\text{objective}}}', caption: "Magnification of an infinity-corrected objective, set purely by comparing its focal length to the tube lens's." },
        { tex: '\\mathrm{NA}_{\\text{eff}} \\approx \\frac{D}{2f} \\le \\mathrm{NA}', caption: "The NA you actually work at when a beam of diameter D underfills the back pupil — the rating is a ceiling, not a guarantee." },
      ],
      html2: `
        <p>Modern objectives are almost always <strong>infinity-corrected</strong>: a
        point at the sample (the front focal plane) emits a cone that leaves the back of
        the objective as a <em>collimated</em> beam, which a separate tube lens then
        focuses onto a camera or eyepiece — nothing focuses light directly behind an
        infinity objective on its own. The reference plane a focal length
        <span class="w">f</span> behind the objective, on that tube-lens side, is the
        <strong>back focal plane (BFP)</strong> — where the objective's entrance pupil
        (radius above) is imaged. It matters most in laser-scanning microscopy: a scan
        mirror, or its relayed image via a scan lens and tube lens, is deliberately
        positioned at a plane conjugate to the BFP, so that as the mirror tilts, the beam
        pivots around a fixed point inside the pupil instead of walking across it —
        keeping the full aperture illuminated at every scan angle.</p>
        <p>That same magnification formula is also why widefield imaging systems pick
        the objective focal length they do. A high-power compound-microscope objective
        (60×, 100×) has a very short effective focal length — often just a couple of
        millimeters — paired with a long tube lens. Its <strong>working distance</strong>,
        however, is a separate catalogue dimension: the axial clearance from the front
        boundary to the in-focus specimen plane. High-magnification objectives often have
        short working distances because of their practical optical and mechanical design,
        but working distance is not obtained from the magnification formula and
        long-working-distance objectives are specifically engineered exceptions. A
        <strong>stereomicroscope</strong> uses low-to-moderate magnification, a wide field
        of view, and enough working distance to get hands or tools under the lens; its zoom
        system can vary magnification without turning working distance into focal length.</p>
        <p>One practical consequence of that pupil: the NA on the barrel is a
        <em>ceiling</em>, not a promise. You only work at the rated NA if your beam actually
        fills the back pupil. A laser beam narrower than the pupil converges at a
        proportionally smaller angle, giving a bigger focal spot and worse resolution than
        the label implies — which is why laser-scanning systems deliberately
        <strong>overfill</strong> the back aperture, accepting the power clipped off at the
        rim in exchange for the full aperture and the tightest spot the objective can make.
        Working distance, meanwhile, is a separate catalogue dimension set by the complete
        prescription. It is often shorter than EFL in high-power objectives, but there is
        no universal <span class="w">WD&nbsp;&le;&nbsp;EFL</span> rule for real compound
        objectives; specialized long-working-distance designs are the obvious exception.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The inspector begins with a starting point grouped by immersion class —
        <strong>Dry</strong>, <strong>Water</strong>, <strong>Oil</strong>, and
        <strong>Long working distance</strong> — each offering the magnification and NA
        pairs people actually buy. They are plausible catalogue-shaped specs, not one
        manufacturer's prescriptions; choosing one sets EFL, working distance, medium, NA,
        and front aperture together. The labels carry NA and WD precisely because the two
        trade off: at a fixed magnification, every step up in NA costs clearance. Exact
        values remain editable in the collapsed <strong>Advanced parameters</strong>
        section, and any edit there drops the selector to Custom.</p>
        <p>An objective here is set by three things you would read off a real catalogue —
        <strong>effective focal length (EFL)</strong>, <strong>working distance</strong>,
        and <strong>rated NA</strong> — plus the front aperture that controls how big the
        nose is drawn. EFL is the focal length of the whole multi-element assembly treated
        as one equivalent lens, which is what "focal length" means on an objective; the
        inspector label spells that out. Magnification is not something you type in. It is <em>reported</em> from the EFL against a 200&nbsp;mm reference
        tube lens, because magnification belongs to the objective plus whichever tube lens
        you actually place in the sketch, not to the objective alone. A fresh objective uses
        the 20× dry starting point: EFL 10&nbsp;mm, WD 1.2&nbsp;mm, NA 0.40, and 100%
        transmission.</p>

        <h3>Where the refracting plane sits, and why</h3>
        <p>OpticalSetup traces the objective as one equivalent refracting plane of focal
        length EFL, but it does <em>not</em> put that plane at the front tip. It sits one
        focal length short of the nominal focus — at the front tip plus
        <span class="w">WD&nbsp;&minus;&nbsp;EFL</span> — which for most objectives means
        somewhere inside the barrel, and for long-working-distance designs ahead of the front
        tip (see below). That single choice is what makes three things true at once:</p>
        <ul>
          <li>Collimated light from the tube-lens side focuses <em>exactly</em> one working
          distance beyond the physical front tip, so the drawn focus is the working
          distance you typed.</li>
          <li>The plane still carries the objective's real focal length, so an external
          200&nbsp;mm tube lens really does produce the reported magnification rather than
          a decorative label.</li>
          <li>The plane one EFL behind it is a genuine <strong>back focal plane (BFP)</strong>:
          light focused there leaves the objective collimated. That is what widefield
          (Köhler-style) illumination needs, and it is the plane a laser-scanning relay has
          to image the scan mirror onto.</li>
        </ul>
        <p>The BFP is drawn as a labelled marker next to the WD focus, and it is a traced
        conjugate rather than an annotation — put a source at it and the output really does
        come out collimated.</p>
        <p>Working distance is <em>not</em> capped at EFL. Real long-working-distance
        objectives focus well beyond their own focal length — a 100× Plan Apo NIR reaches
        about 12&nbsp;mm on a 2&nbsp;mm EFL — by putting the equivalent principal plane
        <em>ahead</em> of the front glass, and the model reproduces that: when WD exceeds
        EFL the equivalent plane sits in front of the tip, exactly where the real one is.
        The only bound is a catalogue ceiling of 40&nbsp;mm, or the objective's own EFL if
        that is longer, so older sketches that recorded WD equal to a long EFL keep their
        focus exactly where it was. Missing legacy values still fall back to EFL.
        Nothing is drawn at the equivalent plane —
        an objective is an opaque barrel, not a visible singlet. When a short working
        distance pushes the plane behind the default rear face, only the straight rear
        section of the barrel lengthens; the tapered nose is fixed geometry.</p>

        <h3>Rated NA is a real aperture, not a label</h3>
        <p>The back pupil has diameter <span class="w">2fNA</span> and is the objective's
        aperture stop. A beam that fills it converges at the rated angle: raise NA and the
        focusing cone opens, lower it and the cone closes. Nothing else in the objective
        sets the cone, so NA is a control rather than a caption.</p>
        <p>That stop sits <em>at the back focal plane</em>, where an infinity objective's
        entrance pupil belongs, and this is what makes relaying a scan mirror onto the BFP
        marker do real work: a beam pivoting there stays centred in the pupil at every scan
        angle and loses nothing, while a pivot anywhere else walks across the pupil and is
        cut. (The single-plane model can push the BFP further back than any plausible barrel;
        the stop is then clamped into the housing rather than left blocking light in mid-air
        behind it, so the zero-walk property degrades for very long focal lengths.)</p>
        <p>The metal around that opening blocks. Overfilling the back pupil is normal
        laboratory practice — it is how you actually reach the full rated NA — and the
        overflow is genuinely lost, so the objective reports what it costs. Two readouts sit
        under the NA control:</p>
        <ul>
          <li><strong>Back-pupil fill</strong> — the beam diameter arriving, the pupil it has
          to get through, and a first-order estimate of the fraction that survives. That
          estimate is the area ratio for a uniform round beam, so doubling the fill costs
          about three quarters of the power.</li>
          <li><strong>Effective NA in use</strong> — underfilling does not merely waste the
          rating, it hands you a smaller NA and a correspondingly wider focal spot. Fill half
          the pupil and you are running at half the NA; the readout says so, and by how much
          the spot widens. Overfilling is capped at the rating: you cannot buy more NA than
          the objective has.</li>
        </ul>
        <p>A large <span class="w">2fNA</span> makes the housing physically wider rather than
        silently clipping at the drawn outline, and the dark bars across the barrel's rear
        face show the pupil diameter the beam has to fit through.</p>

        <h3>Medium and acceptance angle</h3>
        <p>The objective owns its medium; there is no separately placeable liquid
        component. Dry/air caps rated NA at 0.85 — the practical ceiling for real dry
        designs, rather than the physical <span class="w">n&nbsp;=&nbsp;1</span> limit —
        water at 1.27, oil at 1.49, and a custom medium at the lesser of its index
        <span class="w">n</span> and 1.49. The medium's index and the rated NA give the
        object-side half-angle <span class="w">θ&nbsp;=&nbsp;asin(NA/n)</span> shown as a
        readout; changing medium may clamp an out-of-range NA but never changes working
        distance. Alongside the pupil, the tracer also rejects object-side rays steeper than
        that half-angle. <strong>Show acceptance angle</strong> — off by default, because
        most sketches want a plain barrel — draws it as a dashed sector at the actual
        contact or nominal focus.</p>
        <p>Water, oil, and custom objectives derive a non-selectable
        <strong>immersion bridge</strong> to the nearest compatible contact in front: a
        Sample, a Sample on piezo stage, or a facing fiber endpoint. The target is chosen
        from the authored geometry, so a scanning stage carries the same relationship while
        it remains aligned and in range, then disconnects instead of making the objective
        jump between nearby samples.</p>
        <p>The bridge spans the objective's complete front aperture and the contacted
        specimen or fiber face. Two cubic Bézier curves bow inward between those edges to
        make a legible meniscus in the canvas and in SVG, PNG, and GIF output. This is an
        authored schematic, not a capillary-surface calculation. If no contact is available,
        no liquid is drawn. Older high-NA sketches that never recorded a medium remain
        explicitly unresolved until one is chosen.</p>

        <h3>Controls and markers</h3>
        <p>The blue resize handle changes the front aperture. EFL is intentionally an exact
        Advanced field rather than a free-drag canvas knob, and is bounded to
        2–60&nbsp;mm: 2&nbsp;mm is a 100× objective, 60&nbsp;mm a 3.3×, and past that an
        "objective" is simply a lens whose derived barrel and internal planes stop being
        drawable at any usable zoom. Editing working distance
        moves the refracting plane without touching EFL or the reported magnification; raising
        EFL leaves an already-configured working distance alone, while lowering EFL past it
        carries the working distance down with it. Toggle
        "Show focal points" (the <span class="w">ƒ</span> button) or select the objective to
        see both marked planes: <span class="w">BFP</span> on the tube-lens side and the
        nominal <span class="w">WD focus</span> on the sample side.</p>
        <p>When this objective sits between a pulsed laser and an illuminated
        photocurable-resin sample, its NA is one of the values OpticalSetup can hand off
        to the dedicated Two-Photon Lithography Lab, alongside the laser's wavelength,
        power, repetition rate, and pulse duration — see the inspector on a resin
        sample's stage.</p>
        <p>For pulse reporting, the equivalent plane silently contributes 30&nbsp;mm of
        N-BK7. This is a class-typical GDD estimate, not a prescription: real objectives
        can be roughly half to twice that value, and the estimate does not scale with NA,
        magnification, immersion medium, or barrel geometry.</p>`,
      formulas: [],
      limitations: `<p>The 200&nbsp;mm reference tube length is a real, common convention
        (Nikon and Leica both design infinity objectives against 200&nbsp;mm) but not a
        universal one — Olympus uses 180&nbsp;mm and Zeiss 165&nbsp;mm — and OpticalSetup
        doesn't model a manufacturer choice or a separate tube-lens element the way the
        standalone <a href="../telescope/">telescope</a> pairs two real lenses; the
        reference length is used only for effective-focal-length metadata and the
        first-order pupil estimate; it does not define the trace boundary or focus map.
        Working distance is a saved property bounded by EFL in this model, not a value
        predicted by magnification, NA, or immersion medium: a real catalogue pairs them
        through the internal design and can include long-working-distance prescriptions that
        violate this simplified cap. The supplied high-power starting points do retain
        plausible sub-millimetre clearances. The equivalent lens plane and the
        back focal plane it defines are first-order stand-ins for a compound objective's
        principal plane and pupil, not the real internal conjugates: one plane cannot
        reproduce a real objective's aberration correction, field curvature, or the axial
        spacing of its actual groups. The pupil stop and NA clipping remain qualitative and do not model
        diffraction, aberration correction, internal stops, or polarization at high
        angle. The pupil is a paraxial stop in a thin-lens tracer, so a beam filling it
        converges at <span class="w">atan(NA)</span> rather than the sine-condition
        <span class="w">asin(NA/n)</span> that the rated half-angle readout quotes; the
        two agree closely at moderate NA and separate as NA approaches its ceiling. The
        overfill estimate is a uniform-beam area ratio, not a Gaussian truncation or a
        vignetting calculation. Dry objectives cap at NA 0.85, the practical ceiling for
        real dry designs rather than the physical <span class="w">n = 1</span> limit. The drawn meniscus does not solve wetting, contact angle, surface tension,
        volume, or gravity; it adds no refracting boundary and does not model cover glass,
        index mismatch, focal shift, or immersion aberrations. The fixed 30&nbsp;mm
        N-BK7 GDD equivalent can be wrong by about a factor of two for a particular
        objective; detector readouts report the combined path total, while this page
        identifies which part of that total is only assumed.</p>`,
    },
    related: ['lens', 'thicklens', 'telescope'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Microscope Objectives', url: 'https://www.rp-photonics.com/microscope_objectives.html' },
      { label: 'RP Photonics Encyclopedia — Numerical Aperture', url: 'https://www.rp-photonics.com/numerical_aperture.html' },
      { label: 'ZEISS — Oil immersion, refractive index, and lens design', url: 'https://www.zeiss.com/microscopy/en/resources/insights-hub/foundational-knowledge/oil-immersion-refractive-index-and-lens-design.html' },
    ],
  },

  {
    type: 'fiber',
    summary: "Guides light along a drawn path between connectorized ends, with configurable acceptance, propagation loss, group delay, and an output cone at each end.",
    title: 'Optical fiber',
    category: 'Fibers',
    realWorld: {
      html: `
        <p>An optical fiber guides light along its own length instead of across open
        space. A cylindrical <strong>core</strong> of slightly higher refractive index is
        surrounded by a <strong>cladding</strong> of slightly lower index, and light that
        strikes the boundary at a shallow enough angle is totally internally reflected back
        into the core. Repeated indefinitely, that confinement carries a beam around bends
        and over distances that no free-space path could survive, which is why fiber
        underpins both global telecommunications and a great deal of everyday optics on the
        bench.</p>
        <p>Two numbers govern how light gets in. The <strong>numerical aperture</strong>
        is set by the two indices and defines a cone of acceptance: light arriving within
        that half-angle couples into the guided mode, and light outside it does not. The
        <strong>core diameter</strong> then decides how many spatial modes the fiber
        supports — a large multimode core carries many, while a single-mode core of a few
        micrometres carries exactly one and therefore preserves a clean wavefront.</p>`,
      formulas: [
        { tex: '\\mathrm{NA} = \\sqrt{n_{\\text{core}}^{2} - n_{\\text{clad}}^{2}}', caption: 'Numerical aperture from the index step — it sets both the acceptance cone on the way in and the divergence cone on the way out.' },
        { tex: '\\theta_{\\max} = \\arcsin\\left(\\frac{\\mathrm{NA}}{n_0}\\right)', caption: 'Half-angle of the acceptance cone in a medium of index n₀ — in air, simply arcsin(NA).' },
        { tex: 'P(L) = P_0 \\, 10^{-\\alpha L / 10}', caption: 'Attenuation along a fiber of length L for a loss coefficient α in dB per unit length.' },
        { tex: 't = \\frac{n_g L}{c}', caption: 'Transit time through the fiber — the group index n_g, not the phase index, sets the delay a pulse or an interferometer actually sees.' },
      ],
      html2: `
        <p>What emerges at the far end is not the beam that went in. A fiber scrambles the
        spatial information it carries, so a multimode fiber illuminated with coherent light
        produces speckle rather than an image; the output simply diverges into a cone set by
        the fiber's NA. Light is attenuated along the way, by absorption and by scattering,
        at a rate conventionally quoted in decibels per kilometre — around 0.2&nbsp;dB/km for
        silica telecom fiber at 1550&nbsp;nm, which is the wavelength band the material is
        most transparent to and the reason that band dominates long-haul communication.</p>
        <p>Fiber also delays light. The group index of silica is close to 1.47, so a pulse
        travels at roughly two-thirds of its vacuum speed and a fiber path is optically much
        longer than its physical length — a distinction that matters enormously in
        interferometry, where the optical path difference is what sets the fringes.</p>
        <p>A separate and very active line of work turns the fiber's scrambling into
        something useful. Because the mixing is deterministic, it can be measured and
        inverted: a wavefront shaped correctly at the input emerges from a multimode fiber
        as a diffraction-limited focus at a chosen point in the output plane, and scanning
        that focus turns a hair-thin fiber into a microscope objective. These
        <strong>lensless endoscopes</strong> image deep inside tissue through a probe no
        wider than the fiber itself.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>A fiber is drawn rather than placed: pick the tool, click waypoints along the
        route you want, and double-click to finish. The result is a path, not a component,
        so it curves smoothly through its waypoints and can be reshaped afterwards by
        dragging the round handles. Everything optical about it lives on that path.</p>
        <p>A fiber whose output mode is known starts a Gaussian beam on its end face: set its
        <em>single-mode core</em> diameter and, with the input NA, V = 2π·a·NA/λ gives the
        exact LP<sub>01</sub> mode, whose best-coupling Gaussian is the output beam (between
        V&nbsp;=&nbsp;1.2 and 2.405); a hollow-core capillary starts the Gaussian of 0.64 of its
        core radius that couples best to its HE<sub>11</sub> mode. The output cone drawn is
        still the fiber's NA, so the drawn rays and the beam's own divergence need not
        agree.</p>
        
        <p>The connectors drawn at each end are the terminated patch cable you would pick
        up off a bench. For the same component without them — a cleaved or spliced fiber,
        as used in custom laboratory assemblies — draw a <a href="../barefiber/">bare
        fiber</a> instead; it behaves identically and differs only in how it renders and in
        the width of the end face a beam has to hit.</p>
        <p>A new fiber starts as <strong>diagram only</strong>. Its ends block whatever
        light reaches them, and nothing comes out — which is the honest depiction of an
        unconnected cable lying on a table. Tick <strong>Beam propagates</strong> to make it
        an optical path, and the inspector then exposes the properties that make it one.</p>

        <h3>Getting light in</h3>
        <p>Coupling is a real test, not an assumption. A ray reaching an end face couples
        in only if it arrives within the acceptance cone — the <strong>Input NA</strong>,
        0.22 by default — measured against that end's own axis. A beam that arrives too
        steeply is simply not accepted, exactly as it would not be on a bench. An
        <a href="../objective/">objective</a> aimed at a fiber end couples into it the same
        way, which is how the lensless-endoscope setups in the community gallery are built.</p>

        <h3>What the fiber does to the light</h3>
        <p>Three saved properties act along the drawn length. <strong>Loss</strong>, in
        dB/m (0.2 by default), attenuates the light over the path's true geometric length.
        The <strong>group index</strong> (1.468 by default, fused silica) multiplies that
        length into optical path, so a fiber arm in an interferometer contributes the delay
        it really would, and a pulse arrives when it should rather than when a free-space
        path of the same drawn length would deliver it.</p>
        <p>Wavelength, spectrum, polarization state, and pulse envelope all survive the
        journey, as does any group-delay dispersion the light picked up <em>before</em> it
        coupled in. Speckle does not: light emerges from the far end as a clean cone or
        focus rather than as the grain a real multimode fiber would impose.</p>

        <h3>Getting light out</h3>
        <p>Each end carries its own independent output specification, so the two ends can
        behave differently and coupling works in both directions — light entering end A
        leaves from B under B's spec, and vice versa. Two styles are available:</p>
        <ul>
          <li><strong>Diverging</strong> — the ordinary case. Light leaves the tip as a
          cone of half-angle arcsin(NA), using that end's output NA (0.12 by default),
          which is what a real fiber tip does.</li>
          <li><strong>Focused</strong> — light leaves as a converging fan of a chosen
          output diameter that comes to a focus a chosen distance ahead. This is not what a
          plain cleaved fiber does; it is there for <strong>lensless endoscopes</strong> and
          for the lensed and GRIN-terminated fibers that deliver a focus directly from the
          fiber tip. It is what lets you sketch a fiber probe that images a sample without
          drawing an objective in front of it.</li>
        </ul>`,
      limitations: `
        <p>The fiber is modelled as a guided path with an acceptance cone, a loss, and a
        delay — not as a waveguide. Nothing here computes modes, so single-mode and
        multimode fibers are not distinguished, and the mode scrambling that dominates a
        real multimode output is absent: the output is a clean cone or focus, never
        speckle. Bend loss is not modelled either, so a tightly drawn path costs no more
        than a straight one, and the loss figure is applied uniformly rather than varying
        with wavelength. Nine rays are launched from the output end, which sets how finely
        the emerging cone is sampled.</p>
        <p>The fiber's own chromatic dispersion is a <strong>single signed β₂</strong>,
        entered in ps²/km at a reference wavelength and applied, as a constant across the band, as a lumped GDD of
        β₂ × length: 1&nbsp;ps²/km is 1&nbsp;fs²/mm, so 36&nbsp;ps²/km over 1&nbsp;m adds
        36&nbsp;000&nbsp;fs². It adds to whatever dispersion the pulse already carries, and a
        compressor of the opposite sign takes it back out. <em>Physical length</em> sets the
        length used for delay, loss and dispersion together, so a coil of many metres can be
        drawn as a short cable; left at 0 the drawn length is used, as in sketches from
        before these controls existed, and β₂ at 0 adds no dispersion. A broad band gains
        the endpoint delay spread that one β₂ implies, the same approximation the pulse
        compressor uses. Duration readouts downstream follow the pulse's authored phase, and
        read unavailable where that phase is unknown.</p>
        <p>One β₂ is all there is: no third- or higher-order dispersion, no wavelength
        dependence of β₂ across a broad band, no modal or polarisation-mode dispersion, and
        no nonlinear propagation — self-phase modulation, soliton dynamics and wavelength
        conversion in the fiber itself are not simulated, except in the opt-in hollow-core
        model below.</p>
        <p><em>Fiber model → Hollow core · argon</em> turns the fiber into a gas-filled
        capillary: its β₂ and group index come from the argon pressure and the core diameter,
        and a bounded split-step calculation adds Kerr self-phase modulation for one intact,
        transform-limited Gaussian pulse train, so the spectrum broadens and a compressor
        downstream can shorten the pulse. The cable's panel says which of four states it is
        in: a computed envelope; Kerr off, which is linear propagation within the β₂ model; a linear-only
        approximation, when the pulse is outside the solver's bounds or not one it can take —
        the light then continues with argon's linear dispersion and every readout downstream,
        spectrum and power included, is labelled as such; or no argon data, outside
        468–2059&nbsp;nm, where the light continues geometrically and no argon dispersion is
        claimed. With no coupled pulse energy the capillary stays dark. Its loss is computed
        by default as the ideal smooth fused-silica capillary's (Marcatili–Schmeltzer, 0.615&nbsp;dB/m
        for 250&nbsp;µm at 800&nbsp;nm, scaling as λ²/a³), with an optional extra distributed loss,
        or typed as a manual total. The model has no
        ionization, higher modes, wall resonances, Raman response or self-steepening; its
        effective area is the Gaussian π(0.64a)², which makes γ about 16&nbsp;% larger than
        the exact capillary mode would.</p>`,
    },
    related: ['barefiber', 'objective', 'sclaser', 'detector'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Optical Fibers', url: 'https://www.rp-photonics.com/fibers.html' },
      { label: 'RP Photonics Encyclopedia — Numerical Aperture', url: 'https://www.rp-photonics.com/numerical_aperture.html' },
      { label: 'Thorlabs — Optical Fiber Tutorial', url: 'https://www.thorlabs.com/newgrouppage9.cfm?objectgroup_id=6835' },
    ],
  },
  {
    type: 'barefiber',
    summary: "Guides light along a drawn path with exposed, flat-cleaved ends, using the same acceptance, loss, delay, and output controls as connectorized fiber.",
    title: 'Bare fiber',
    category: 'Fibers',
    realWorld: {
      html: `
        <p>An optical fiber guides light along its own length instead of across open
        space. A cylindrical <strong>core</strong> of slightly higher refractive index is
        surrounded by a <strong>cladding</strong> of slightly lower index, and light that
        strikes the boundary at a shallow enough angle is totally internally reflected back
        into the core. Repeated indefinitely, that confinement carries a beam around bends
        and over distances that no free-space path could survive, which is why fiber
        underpins both global telecommunications and a great deal of everyday optics on the
        bench.</p>
        <p>Two numbers govern how light gets in. The <strong>numerical aperture</strong>
        is set by the two indices and defines a cone of acceptance: light arriving within
        that half-angle couples into the guided mode, and light outside it does not. The
        <strong>core diameter</strong> then decides how many spatial modes the fiber
        supports — a large multimode core carries many, while a single-mode core of a few
        micrometres carries exactly one and therefore preserves a clean wavefront.</p>`,
      formulas: [
        { tex: '\\mathrm{NA} = \\sqrt{n_{\\text{core}}^{2} - n_{\\text{clad}}^{2}}', caption: 'Numerical aperture from the index step — it sets both the acceptance cone on the way in and the divergence cone on the way out.' },
        { tex: '\\theta_{\\max} = \\arcsin\\left(\\frac{\\mathrm{NA}}{n_0}\\right)', caption: 'Half-angle of the acceptance cone in a medium of index n₀ — in air, simply arcsin(NA).' },
        { tex: 'P(L) = P_0 \\, 10^{-\\alpha L / 10}', caption: 'Attenuation along a fiber of length L for a loss coefficient α in dB per unit length.' },
        { tex: 't = \\frac{n_g L}{c}', caption: 'Transit time through the fiber — the group index n_g, not the phase index, sets the delay a pulse or an interferometer actually sees.' },
      ],
      html2: `
        <p>What emerges at the far end is not the beam that went in. A fiber scrambles the
        spatial information it carries, so a multimode fiber illuminated with coherent light
        produces speckle rather than an image; the output simply diverges into a cone set by
        the fiber's NA. Light is attenuated along the way, by absorption and by scattering,
        at a rate conventionally quoted in decibels per kilometre — around 0.2&nbsp;dB/km for
        silica telecom fiber at 1550&nbsp;nm, which is the wavelength band the material is
        most transparent to and the reason that band dominates long-haul communication.</p>
        <p>Fiber also delays light. The group index of silica is close to 1.47, so a pulse
        travels at roughly two-thirds of its vacuum speed and a fiber path is optically much
        longer than its physical length — a distinction that matters enormously in
        interferometry, where the optical path difference is what sets the fringes.</p>
        <p>A separate and very active line of work turns the fiber's scrambling into
        something useful. Because the mixing is deterministic, it can be measured and
        inverted: a wavefront shaped correctly at the input emerges from a multimode fiber
        as a diffraction-limited focus at a chosen point in the output plane, and scanning
        that focus turns a hair-thin fiber into a microscope objective. These
        <strong>lensless endoscopes</strong> image deep inside tissue through a probe no
        wider than the fiber itself — and are typically built from bare, cleaved fiber
        rather than from connectorized cable.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>A bare fiber is drawn rather than placed: pick the tool, click waypoints along the
        route you want, and double-click to finish. The result is a path, not a component,
        so it curves smoothly through its waypoints and can be reshaped afterwards by
        dragging the round handles. Everything optical about it lives on that path.</p>
        
        <p>A bare fiber is the same optical component as the connectorized
        <a href="../fiber/">optical fiber</a> — identical acceptance cone, loss, delay, and
        output behaviour — drawn without the connector plugs and with flat-cleaved rather
        than rounded ends. It is there for the many laboratory setups that are assembled
        from bare cleaved or spliced fiber rather than from terminated patch cables, where
        drawing an FC/PC plug would misrepresent the hardware. The one functional
        difference follows from the geometry: the end face a beam has to hit is narrower,
        since it is the fiber itself rather than the wider connector body, so aligning a
        source onto a bare end is correspondingly fussier — as it is on a real bench.</p>
        <p>A new fiber starts as <strong>diagram only</strong>. Its ends block whatever
        light reaches them, and nothing comes out — which is the honest depiction of an
        unconnected cable lying on a table. Tick <strong>Beam propagates</strong> to make it
        an optical path, and the inspector then exposes the properties that make it one.</p>

        <h3>Getting light in</h3>
        <p>Coupling is a real test, not an assumption. A ray reaching an end face couples
        in only if it arrives within the acceptance cone — the <strong>Input NA</strong>,
        0.22 by default — measured against that end's own axis. A beam that arrives too
        steeply is simply not accepted, exactly as it would not be on a bench. An
        <a href="../objective/">objective</a> aimed at a fiber end couples into it the same
        way, which is how the lensless-endoscope setups in the community gallery are built.</p>

        <h3>What the fiber does to the light</h3>
        <p>Three saved properties act along the drawn length. <strong>Loss</strong>, in
        dB/m (0.2 by default), attenuates the light over the path's true geometric length.
        The <strong>group index</strong> (1.468 by default, fused silica) multiplies that
        length into optical path, so a fiber arm in an interferometer contributes the delay
        it really would, and a pulse arrives when it should rather than when a free-space
        path of the same drawn length would deliver it.</p>
        <p>Wavelength, spectrum, polarization state, and pulse envelope all survive the
        journey, as does any group-delay dispersion the light picked up <em>before</em> it
        coupled in. Speckle does not: light emerges from the far end as a clean cone or
        focus rather than as the grain a real multimode fiber would impose.</p>

        <h3>Getting light out</h3>
        <p>Each end carries its own independent output specification, so the two ends can
        behave differently and coupling works in both directions — light entering end A
        leaves from B under B's spec, and vice versa. Two styles are available:</p>
        <ul>
          <li><strong>Diverging</strong> — the ordinary case. Light leaves the tip as a
          cone of half-angle arcsin(NA), using that end's output NA (0.12 by default),
          which is what a real fiber tip does.</li>
          <li><strong>Focused</strong> — light leaves as a converging fan of a chosen
          output diameter that comes to a focus a chosen distance ahead. This is not what a
          plain cleaved fiber does; it is there for <strong>lensless endoscopes</strong> and
          for the lensed and GRIN-terminated fibers that deliver a focus directly from the
          fiber tip. It is what lets you sketch a fiber probe that images a sample without
          drawing an objective in front of it.</li>
        </ul>`,
      limitations: `
        <p>The fiber is modelled as a guided path with an acceptance cone, a loss, and a
        delay — not as a waveguide. Nothing here computes modes, so single-mode and
        multimode fibers are not distinguished, and the mode scrambling that dominates a
        real multimode output is absent: the output is a clean cone or focus, never
        speckle. Bend loss is not modelled either, so a tightly drawn path costs no more
        than a straight one, and the loss figure is applied uniformly rather than varying
        with wavelength. Nine rays are launched from the output end, which sets how finely
        the emerging cone is sampled.</p>
        <p>The fiber's own chromatic dispersion is a <strong>single signed β₂</strong>,
        entered in ps²/km at a reference wavelength and applied, as a constant across the band, as a lumped GDD of
        β₂ × length: 1&nbsp;ps²/km is 1&nbsp;fs²/mm, so 36&nbsp;ps²/km over 1&nbsp;m adds
        36&nbsp;000&nbsp;fs². It adds to whatever dispersion the pulse already carries, and a
        compressor of the opposite sign takes it back out. <em>Physical length</em> sets the
        length used for delay, loss and dispersion together, so a coil of many metres can be
        drawn as a short cable; left at 0 the drawn length is used, as in sketches from
        before these controls existed, and β₂ at 0 adds no dispersion. A broad band gains
        the endpoint delay spread that one β₂ implies, the same approximation the pulse
        compressor uses. Duration readouts downstream follow the pulse's authored phase, and
        read unavailable where that phase is unknown.</p>
        <p>One β₂ is all there is: no third- or higher-order dispersion, no wavelength
        dependence of β₂ across a broad band, no modal or polarisation-mode dispersion, and
        no nonlinear propagation — self-phase modulation, soliton dynamics and wavelength
        conversion in the fiber itself are not simulated, except in the opt-in hollow-core
        model below.</p>
        <p><em>Fiber model → Hollow core · argon</em> turns the fiber into a gas-filled
        capillary: its β₂ and group index come from the argon pressure and the core diameter,
        and a bounded split-step calculation adds Kerr self-phase modulation for one intact,
        transform-limited Gaussian pulse train, so the spectrum broadens and a compressor
        downstream can shorten the pulse. The cable's panel says which of four states it is
        in: a computed envelope; Kerr off, which is linear propagation within the β₂ model; a linear-only
        approximation, when the pulse is outside the solver's bounds or not one it can take —
        the light then continues with argon's linear dispersion and every readout downstream,
        spectrum and power included, is labelled as such; or no argon data, outside
        468–2059&nbsp;nm, where the light continues geometrically and no argon dispersion is
        claimed. With no coupled pulse energy the capillary stays dark. Its loss is computed
        by default as the ideal smooth fused-silica capillary's (Marcatili–Schmeltzer, 0.615&nbsp;dB/m
        for 250&nbsp;µm at 800&nbsp;nm, scaling as λ²/a³), with an optional extra distributed loss,
        or typed as a manual total. The model has no
        ionization, higher modes, wall resonances, Raman response or self-steepening; its
        effective area is the Gaussian π(0.64a)², which makes γ about 16&nbsp;% larger than
        the exact capillary mode would.</p>`,
    },
    related: ['fiber', 'objective', 'sclaser', 'detector'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Optical Fibers', url: 'https://www.rp-photonics.com/fibers.html' },
      { label: 'RP Photonics Encyclopedia — Numerical Aperture', url: 'https://www.rp-photonics.com/numerical_aperture.html' },
      { label: 'Thorlabs — Optical Fiber Tutorial', url: 'https://www.thorlabs.com/newgrouppage9.cfm?objectgroup_id=6835' },
    ],
  },
  {
    type: 'prism',
    summary: "Refracts light at its triangular glass boundaries, separating wavelengths through material dispersion; a pulse's GDD comes from the paths its colours take, so a prism pair compresses.",
    title: 'Prism',
    category: 'Dispersive elements',
    realWorld: {
      html: `
        <p>A prism disperses light because its refractive index depends on wavelength.
        Each face refracts according to Snell's law:</p>`,
      formulas: [
        { tex: 'n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2', caption: "Snell's law at each face." },
      ],
      html2: `
        <p>Since <span class="w">n</span> itself varies with <span class="w">λ</span>,
        different colors refract by different amounts and separate — this is why white
        light fans into a rainbow. Real optical glass is characterized by a Sellmeier
        equation, a sum of resonance terms fit to measured data, not a single simple
        formula.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Each face is a genuine refracting boundary — incident rays bend by real vector
        Snell's law, and a ray that exceeds the critical angle undergoes total internal
        reflection instead of exiting, exactly as a real prism does. For dispersion,
        broadband and supercontinuum beams are sampled at several discrete wavelengths
        across their band, and each sample refracts with its own wavelength-dependent
        index, so the beam visibly fans into a spectrum. Fused silica, CaF₂ and the SCHOTT
        glasses N-BK7, N-FK51A, N-SK16, F2, N-SF5, N-SF10, N-SF11, N-SF14, N-SF57 and N-LASF9 are
        selectable, with 74 more glasses from the SCHOTT, OHARA, CDGM and HOYA catalogues
        under each maker's name; existing sketches still default to N-BK7.</p>
        <p>For a pulse, each colour carries the phase of its own traced path: the
        index of the glass times the distance inside it, plus the air between. A
        detector reads the GDD from those phases, so it includes what the geometry
        does as well as the glass: a pair of prisms gives the negative GDD of a
        prism compressor, more insertion adds the glass back, and the detector says
        whether the colours arrive together, side by side, or still diverging. Still
        diverging, it gives the central ray's GDD, and a duration only where that
        divergence would change it by under 1&nbsp;% over the next metre.</p>

        <p>Each face transmits by the Fresnel equations at the angle the ray actually
        meets it, for its polarization: p-polarized light (in the canvas plane, the
        app's 0°) at Brewster's angle crosses without loss, which is why compressor
        prisms are cut for it, while s-polarized light loses several percent per face.
        The face also turns linear polarization toward p and leaves unpolarized light
        partly p-polarized. Past the critical angle the ray is totally reflected with no
        loss, but s and p come back shifted in phase against each other, so light
        polarized at an angle between them leaves elliptical, as in a Fresnel
        rhomb.</p>`,
      formulas: [
        { tex: 'n^2(\\lambda)=1+\\sum_i\\frac{B_i\\lambda^2}{\\lambda^2-C_i}', caption: 'The selected glass\'s published three-term Sellmeier curve.' },
      ],
      limitations: `<p>The Sellmeier curves make refractive index and GDD accurate to a
        few percent over their valid transparent ranges, but absorption bands,
        temperature, coatings, and surface quality are not modeled. Faces are uncoated:
        Fresnel reflection is the only loss, and the reflected light is not traced. The path phase is two-dimensional, sampled at
        five or nine wavelengths, and needs the colours to reach the detector through
        elements whose phase is modelled (mirrors, glass, gratings, ideal lenses,
        filters and similar); otherwise each ray keeps the GDD of its own glass path.
        A probe on one colour cannot see the others, so after a prism it points to a
        detector for the duration.</p>`,
    },
    related: ['grating', 'glassrod', 'freeglass', 'thicklens', 'dichroic'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Prisms', url: 'https://www.rp-photonics.com/prisms.html' },
    ],
  },

  {
    type: 'grating',
    summary: "Separates light into selected diffraction orders using the grating equation, with adjustable groove density, order efficiency, and a choice of spectral illumination.",
    title: 'Diffraction grating',
    category: 'Dispersive elements',
    realWorld: {
      html: `
        <p>A diffraction grating is a surface ruled with closely, evenly spaced lines
        (period <span class="w">d</span>). Light diffracting from it interferes
        constructively only at angles satisfying the grating equation:</p>`,
      formulas: [
        { tex: 'd\\,(\\sin\\theta_i + \\sin\\theta_m) = m\\lambda', caption: 'The grating equation: incidence angle θᵢ, diffraction angle θₘ, integer order m, line spacing d.' },
      ],
      html2: `<p>Because the equation depends on <span class="w">λ</span>, each nonzero
        order spreads white light into a spectrum — the same effect a prism produces
        through dispersion, but from interference rather than refractive-index variation.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>This is one of the few components where OpticalSetup implements the textbook
        formula directly and exactly, solving the grating equation per sampled wavelength
        for every configured diffraction order, in either reflective or transmissive
        mode. Orders where the equation has no real solution (<span class="w">|sinθₘ| &gt;
        1</span>) are simply dropped, matching a real grating's behavior of only lighting
        up the orders that geometrically exist. Their light is not dropped with them: it
        goes to the orders that do exist, as it does on a real grating when an order
        passes off. A 2400&nbsp;lines/mm grating at 532&nbsp;nm has nowhere to send the
        beam but the zeroth order, and sends all of it there.</p>
        <p>For a pulse, each diffracted colour also carries the phase the grating
        adds, <span class="w">2πm x/d</span> at the point <span class="w">x</span>
        where it is diffracted, the term that turns it by the grating equation. With
        the phase of its path, that gives a detector the GDD of a grating pair
        (Treacy's compressor) or of a stretcher built with lenses, and a single
        grating's fan reads as the central ray's GDD with no duration, since its
        colours diverge enough to change it within a metre.</p>`,
      formulas: [
        { tex: '\\mathrm{GDD} = -\\frac{m^2\\lambda^3 G}{2\\pi c^2 d^2\\cos^3\\beta}', caption: "A parallel grating pair at perpendicular separation G and diffraction angle β (Treacy 1969); the tracer reproduces it from the traced paths." },
      ],
      limitations: `<p><strong>Diffraction efficiency per order</strong> sets the share
        each diffracted order keeps per bounce (100&nbsp;% by default, so older sketches are
        unchanged); a compressor's four bounces at 90&nbsp;% pass 66&nbsp;%. Power is split evenly across the configured
        orders that propagate, rather than computed from the groove profile (a real
        blazed grating concentrates most of the light into one order by design) — order
        existence and angle are exact, relative brightness between orders is not. Since
        which orders propagate depends on wavelength, a broadband beam whose orders pass
        off inside its band divides its power differently at each end of the band.</p>`,
    },
    related: ['prism', 'dmd', 'slm'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Diffraction Gratings', url: 'https://www.rp-photonics.com/diffraction_gratings.html' },
    ],
  },

  {
    type: 'freeglass',
    summary: "Refracts light through an editable outline of straight edges and circular arcs, with a constant refractive index or wavelength-dependent catalogue glass.",
    title: 'Freeform glass',
    category: 'Dispersive elements',
    realWorld: {
      html: `
        <p>Real glass optics are rarely limited to a lens's spherical curve or a
        prism's flat triangular faces — aspheric correctors, light pipes, freeform
        illumination optics, and hand-ground custom prisms all refract light through an
        arbitrary boundary shape. However exotic the outline, the physics at every point
        on the surface is the same vector Snell's law that governs a plain prism or lens
        face; only the local surface normal changes from point to point.</p>
        <p>This is also literally how any CAD or ray-tracing renderer handles a smoothly
        curved optical surface in practice: an arbitrarily smooth boundary is approximated
        as a fine mesh of flat facets (or, for a closer fit, circular arcs), each
        refracting independently, with the approximation error shrinking as the facets get
        smaller. A coarse hand-built approximation and a smooth manufactured asphere differ
        only in how fine that mesh is.</p>`,
      formulas: [
        { tex: 'n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2', caption: "Snell's law, applied independently at every straight or curved boundary segment — the only physics a freeform refracting surface needs." },
        { tex: 'n^2(\\lambda)=1+\\sum_i\\frac{B_i\\lambda^2}{\\lambda^2-C_i}', caption: 'The optional catalogue glasses use the same Sellmeier curves as the thick spherical lens.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The boundary is drawn as a chain of straight edges and true circular arcs —
        editable directly on the canvas by dragging anchor and curve-control points — and
        each segment becomes its own independent refracting surface, so a completely
        custom cross-section (a light pipe's tapered profile, a freeform prism, a
        corrective wedge) refracts and totally-internally-reflects exactly like the
        fixed-geometry <a href="../prism/">Prism</a>, just without being locked to a
        triangle. Choose a constant refractive index or a catalogue glass: fused silica,
        calcium fluoride (CaF₂) and the SCHOTT glasses N-BK7, N-FK51A, N-SK16, F2, N-SF5, N-SF10, N-SF11,
        N-SF14, N-SF57 and N-LASF9, or one of 74 more from the SCHOTT, OHARA, CDGM and HOYA
        catalogues. A broadband beam through a catalogue-glass
        boundary is sampled by wavelength and visibly disperses into a spectrum.</p>`,
      formulas: [],
      limitations: `<p>The catalogue options use published Sellmeier curves, so GDD
        follows the actual traced distance and is generally within a few percent where
        those curves are valid. Absorption bands, coatings and temperature are not
        modeled. With <em>Surfaces</em> set to <em>Per-surface transmission</em>, the default,
        each face applies a flat configured percentage and total internal reflection
        acts as an ideal mirror. Set to <em>Bare glass (Fresnel)</em>, each face
        transmits s and p by the Fresnel equations at the angle the ray actually meets
        it, as a prism's faces do, and total internal reflection shifts the phase of s
        against p; the reflected part of the light is not traced. Circular-arc segments are true 2D arcs, but the whole element
        is still a 2D cross-section — it represents a freeform profile, not a true freeform
        3D surface. Nested or overlapping glass bodies are not surface-merged.</p>`,
    },
    related: ['prism', 'glassrod', 'lens', 'thicklens'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Prisms', url: 'https://www.rp-photonics.com/prisms.html' },
    ],
  },

  {
    type: 'diffuser',
    summary: "Spreads incident light into an adjustable angular fan, a qualitative model for comparing illumination coverage and the light collected downstream.",
    title: 'Diffuser',
    category: 'Dispersive elements',
    realWorld: {
      html: `
        <p>An optical diffuser scatters a beam into a cone of directions by refracting
        light through a microscopically rough or engineered surface — ground or frosted
        glass, a holographic diffuser with an embossed random microstructure, or an
        engineered "top-hat" diffuser designed for a specific divergence angle and
        intensity profile. Each microscopic facet still obeys ordinary Snell's law; what
        differs from a diffuser to a plain glass window is only the local surface normal,
        which varies randomly (or by design) from point to point at a scale far smaller
        than the beam.</p>
        <p>Diffusers homogenize illumination and convert a laser's narrow beam into broad,
        uniform lighting — and, critically for coherent sources, reduce speckle. A static
        diffuser illuminated by coherent laser light produces a grainy interference
        pattern (speckle) from the random path-length differences between scattered
        wavelets; spinning the diffuser fast enough that its pattern changes within a
        camera's or eye's integration time averages that speckle out into smooth
        illumination.</p>`,
      formulas: [
        { tex: 'I(\\theta) \\propto \\exp\\!\\left(-\\frac{\\theta^{2}}{2\\sigma^{2}}\\right), \\qquad \\text{FWHM} \\approx 2.355\\,\\sigma', caption: "A common engineering model for a ground-glass diffuser's angular scattering profile — its divergence is usually specified by this FWHM cone angle." },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Each incident ray is split into a small fan of rays (five, for a single traced
        ray), scattered within the configured divergence half-angle around the original
        direction. The scatter angle for each ray isn't randomized frame to frame — it's a
        deterministic pseudo-random offset computed from the surface's own ID, so the same
        diffuser always produces the exact same fan on every render, which is what keeps
        the speckled pattern stable and inspectable rather than flickering as you pan or
        re-render the sketch.</p>`,
      formulas: [],
      limitations: `<p>Divergence is set directly as a configured half-angle rather than
        derived from any surface-roughness or microstructure spec, and the scattered
        directions are a small fixed-count sample (five rays for a single incident ray)
        rather than a continuous or wavelength-dependent angular distribution — there's no
        Gaussian or top-hat irradiance profile actually computed, just a jittered fan. The
        speckled look is a fixed, deterministic pattern with no real interference behind
        it: unlike true laser speckle, it never changes with viewing angle, beam position,
        or a spinning diffuser, since no coherence or interference is modeled anywhere in
        the app.</p>`,
    },
    related: ['freeglass', 'prism', 'slm'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Diffusers', url: 'https://www.rp-photonics.com/diffusers.html' },
      { label: 'RP Photonics Encyclopedia — Scattering', url: 'https://www.rp-photonics.com/scattering.html' },
    ],
  },

  {
    type: 'glassrod',
    summary: "Refracts light through a glass rod with adjustable dimensions and material, including total internal reflection and pulse dispersion along the traced path.",
    title: 'Glass rod',
    category: 'Dispersive elements',
    realWorld: {
      html: `
        <p>The geometry OpticalSetup draws for a glass rod is a plane-parallel slab: two
        flat, parallel long faces and two flat ends — the classic "glass block" of an
        introductory optics course. At normal incidence, light passes straight through
        with no net angular deviation but a real velocity change: phase velocity inside
        the medium drops to <span class="w">c/n</span>, so light takes longer to cross the
        same physical distance than it would in vacuum or air — the basis of every optical
        delay produced by inserting glass into a beam path, from picosecond fiber-stretcher
        spools to the fraction-of-a-picosecond thickness of a camera sensor's cover
        glass.</p>
        <p>At any nonzero angle of incidence, Snell's law bends the ray at entry and bends
        it back by the same amount at exit — the two parallel faces cancel the angular
        deviation exactly — but the beam still emerges shifted sideways from where it would
        have gone straight through, a lateral displacement that grows with thickness,
        incidence angle, and index. It's the same "apparent depth" effect that makes a
        straw look bent in a glass of water, just viewed from the side instead of from
        above.</p>`,
      formulas: [
        { tex: '\\Delta t = \\frac{nL}{c} - \\frac{L}{c} = \\frac{(n-1)L}{c}', caption: 'Extra transit time a slab of thickness L and refractive index n adds compared to the same distance in vacuum — equivalently, an extra optical path length of (n − 1)L.' },
        { tex: 'd = t\\,\\sec r\\,\\sin(i-r)', caption: 'Lateral displacement of a beam through a plane-parallel slab of thickness t, for incidence angle i and refraction angle r (related by Snell\'s law) — zero at normal incidence, growing with angle, thickness, and index.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The rod is four independent flat refracting boundaries — two long faces and two
        ends — each obeying the exact vector form of Snell's law and total internal
        reflection used by every dielectric surface in the app, so tilting the rod at an
        angle reproduces the real lateral-displacement geometry above, not an idealized
        straight pass-through. Inside the medium, the tracer accumulates optical path
        length as geometric distance × refractive index; on the shared pulse-timing
        overlay this means a packet visibly slows down while crossing the rod, lagging a
        same-time packet on a vacuum path by exactly the extra delay the formula above
        predicts for the configured index. The rod's fill is deliberately translucent so
        that lag is something you can actually watch happen, rather than a number hidden
        behind an opaque block. Choose the legacy constant index or one of the four
        catalogue Sellmeier glasses. A catalogue material also accumulates GDD from the
        actual distance each ray travels inside the rod.</p>`,
      formulas: [],
      limitations: `<p>The default remains a single constant index so every existing
        saved rod keeps its authored behavior; that mode has no material GDD. Selecting a
        catalogue glass enables Sellmeier refraction and path-length GDD, generally within
        a few percent where the curve is valid, but still omits absorption, temperature,
        coatings, and higher-order pulse effects. Its faces transmit a fixed 96&nbsp;% each
        by default, and total internal reflection at the side walls acts as an ideal
        mirror; set <em>Surfaces</em> to <em>Bare glass (Fresnel)</em> and each face
        transmits s and p by the Fresnel equations at its real angle, while total internal
        reflection shifts the phase of s against p. There's no
        cylindrical or lensing geometry either: despite the name, this is a rectangular
        slab cross-section with flat ends, not a focusing rod lens.</p>`,
    },
    related: ['freeglass', 'prism', 'delayline'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Group Velocity', url: 'https://www.rp-photonics.com/group_velocity.html' },
      { label: 'RP Photonics Encyclopedia — Group Index', url: 'https://www.rp-photonics.com/group_index.html' },
    ],
  },

  {
    type: 'bs',
    summary: "Divides incident light into transmitted and reflected paths with an adjustable splitting ratio, for building beam pickoffs, interferometers, and parallel optical branches.",
    title: 'Beamsplitter',
    category: 'Filters & Splitters',
    realWorld: {
      html: `
        <p>A beamsplitter divides an incident beam into a transmitted and a reflected
        branch, typically using a thin dielectric or metallic coating on a glass cube or
        plate. Real coatings are rarely perfectly neutral: the reflect/transmit ratio
        usually depends on both wavelength and polarization, since s- and p-polarized
        light reflect differently off any dielectric interface away from normal
        incidence.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The beamsplitter is modeled as an ideal, polarization-independent divider: a
        single configurable ratio sets what fraction of each incident ray's intensity
        continues straight through versus reflects at the drawn diagonal, with no
        wavelength or angle dependence.</p>`,
      formulas: [
        { tex: 'I_T = rI_0, \\qquad I_R = (1-r)I_0', caption: 'Transmitted and reflected intensity for split ratio r.' },
      ],
      limitations: `<p>A real 50/50 cube is rarely exactly 50/50 across the visible
        spectrum, and its ratio shifts with polarization — none of that is modeled here.
        For a splitter whose two outputs are cleanly separated by polarization state
        rather than a fixed ratio, see the Polarizing BS instead.</p>`,
    },
    related: ['pbs', 'dichroic', 'filter', 'mirror'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Beam Splitters', url: 'https://www.rp-photonics.com/beam_splitters.html' },
    ],
  },

  {
    type: 'polarizer',
    summary: "Selects a linear polarization direction and attenuates light according to its input state, for exploring Malus’s law and polarization-dependent optical transmission.",
    title: 'Polarizer',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>An ideal linear polarizer transmits only the field component parallel to its
        transmission axis. For fully polarized light arriving at angle
        <span class="w">θ</span> to that axis, the classic form of Malus's law gives the
        transmitted intensity:</p>`,
      formulas: [
        { tex: 'I = I_0 \\cos^{2}\\theta', caption: "Malus's law for fully (linearly) polarized input." },
      ],
      html2: `<p>That scalar formula only covers fully linearly polarized light, though —
        it says nothing about partially polarized, unpolarized, or elliptically
        polarized input, which is most real light sources.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Polarization state throughout OpticalSetup is tracked as a full normalized
        Stokes vector <span class="w">(s₁, s₂, s₃)</span>, not a single angle — so a
        polarizer's transmission is computed with the general form of Malus's law, which
        reduces to the scalar equation above for fully linear light but also gives the
        correct partial transmission for unpolarized, partially polarized, or circular
        input:</p>`,
      formulas: [
        { tex: 'T = \\tfrac{1}{2}\\left(1 + s_1\\cos 2\\theta + s_2\\sin 2\\theta\\right)', caption: "The Stokes-vector form of Malus's law that OpticalSetup evaluates at every polarizer." },
      ],
      limitations: `<p>The polarizer is ideal — perfect extinction on the blocked axis,
        no wavelength dependence, no insertion loss on the transmission axis.</p>`,
    },
    related: ['hwp', 'qwp', 'pbs', 'eom'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Polarizers', url: 'https://www.rp-photonics.com/polarizers.html' },
    ],
  },

  {
    type: 'hwp',
    summary: "Applies half-wave retardance around an adjustable fast axis, for rotating linear polarization and controlling how light divides at a polarizing beamsplitter.",
    title: 'Half-wave plate',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>A waveplate is a slice of birefringent crystal — quartz, magnesium fluoride,
        calcite — in which the refractive index depends on the direction the light is
        polarized. Two perpendicular directions in the plate face are special: the
        <strong>fast axis</strong>, along which light sees the lower index and travels
        quicker, and the <strong>slow axis</strong> perpendicular to it. Any incoming
        polarization can be resolved into components along those two axes, and because the
        components travel at different speeds, one emerges behind the other. Nothing is
        absorbed; only the relative phase between the two components changes.</p>
        <p>How much phase separates them is the <strong>retardance</strong>, and it depends
        on the index difference, the plate thickness, and the wavelength:</p>`,
      formulas: [
        { tex: '\\Gamma = \\frac{2\\pi\\,\\Delta n\\,d}{\\lambda}', caption: 'Retardance of a plate of thickness d, for an index difference Δn between the slow and fast axes.' },
        { tex: 'd = \\frac{\\lambda}{2\\,\\Delta n}', caption: 'The thickness that makes Γ exactly π — half a wave. For quartz at 633 nm, Δn ≈ 0.009, so this is about 35 µm: real plates are either bonded to a substrate or made an odd multiple of this thickness.' },
        { tex: '\\theta_{\\text{out}} = 2\\alpha - \\theta_{\\text{in}}', caption: 'A half-wave plate mirrors the polarization about its fast axis. Linear light at θ to that axis therefore comes out rotated by 2θ.' },
      ],
      html2: `
        <p>At exactly half a wave, one component is inverted relative to the other, and the
        effect on linear polarization is a <em>reflection about the fast axis</em>. The
        practical consequence is the one everybody uses: rotating the plate by some angle
        rotates the polarization by twice that angle. A plate turned 22.5° rotates the light
        45°; turned 45°, it rotates it a full 90°. Because it is a phase device rather than
        an absorbing one, this rotation is lossless — which is exactly why a half-wave plate
        followed by a polarizer is the standard way to control laser power continuously
        without touching the laser.</p>
        <p>On circularly polarized light the same mirror operation reverses the handedness,
        turning left-circular into right-circular.</p>
        <p>Retardance depends on wavelength, so a plate is specified for one. Used far from
        that wavelength it is no longer half-wave and the rotation degrades. A
        <strong>zero-order</strong> plate is genuinely as thin as the formula demands and is
        relatively forgiving of wavelength, angle, and temperature; a
        <strong>multi-order</strong> plate is a thicker, cheaper piece that adds several
        whole waves on top and is correspondingly fussier. <strong>Achromatic</strong>
        designs combine two materials so that the retardance stays near half a wave across a
        broad band.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The plate has one control that matters: the <strong>fast axis</strong> angle, on
        the purple canvas knob or in the inspector. Polarization is carried through the
        whole sketch as a Stokes vector, and the plate applies an exact 180° retardance
        about that axis — geometrically, a rotation of the polarization state on the
        Poincaré sphere.</p>
        <p>The behaviour that follows is the real one, not an approximation of it. Linear
        light at 0° through a plate with its axis at 22.5° comes out at exactly 45°; set the
        axis to 45° and the same input comes out at 90°. Align the axis with the input
        polarization, or put it perpendicular, and nothing changes — a half-wave plate does
        nothing to light already polarized along one of its own axes. Send circular light
        through and the handedness flips.</p>
        <p>The axis angle is measured from the drawing plane towards you, for light crossing
        the plate left to right before it is rotated. Light crossing it the other way, after
        a mirror for instance, meets the same physical axis, which in its own frame lies at
        the opposite angle, −θ, as the inspector notes.</p>
        <p>Two consequences are worth knowing. The plate is <strong>lossless</strong>: it
        changes the state, never the intensity, so a power-control stage needs the polarizer
        after it to convert the rotation into attenuation. And <strong>unpolarized light
        passes through unchanged</strong>, which is correct rather than a shortcut — there
        is no preferred direction for the plate to act on. Put a
        <a href="../polarizer/">polarizer</a> before it if you want a defined state to
        rotate.</p>
        <p>Polarization modulation survives the plate too: a beam being switched between two
        states by an <a href="../aom/">electro-optic modulator</a> keeps alternating after
        the waveplate, with both states rotated together, rather than having the modulation
        flattened away.</p>`,
      limitations: `<p>The retardance is exactly half a wave at every wavelength. Nothing
        here models Δn, the plate thickness, or their dispersion, so there is no distinction
        between zero-order, multi-order, and achromatic plates, and no degradation when a
        plate is used away from its design wavelength — in a real setup that is the single
        most common reason a waveplate underperforms. The plate is also perfectly lossless
        and perfectly aligned: no Fresnel reflection at the faces, no absorption, no
        sensitivity to angle of incidence or temperature, and no walk-off between the two
        rays inside a birefringent crystal. Its optical thickness is not modelled either, so
        it contributes no group-delay dispersion to a pulse.</p>`,
    },
    related: ['qwp', 'polarizer', 'pbs', 'eom'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Waveplates', url: 'https://www.rp-photonics.com/waveplates.html' },
      { label: 'RP Photonics Encyclopedia — Birefringence', url: 'https://www.rp-photonics.com/birefringence.html' },
    ],
  },
  {
    type: 'qwp',
    summary: "Applies quarter-wave retardance around an adjustable fast axis, for converting input polarization between linear, elliptical, and circular states in an optical setup.",
    title: 'Quarter-wave plate',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>A quarter-wave plate is the same birefringent slice as a
        <a href="../hwp/">half-wave plate</a>, cut half as thick. It splits the incoming
        polarization into components along its fast and slow axes and delays one by a
        quarter of a wave — 90° of phase — relative to the other.</p>
        <p>That quarter wave is the amount that converts <em>between</em> linear and
        circular polarization rather than moving light around within either family. Two
        equal components 90° out of phase trace a circle as they add; the same two
        components in phase trace a straight line. So the plate's effect depends entirely on
        how the input is oriented relative to its axes:</p>`,
      formulas: [
        { tex: '\\Gamma = \\frac{2\\pi\\,\\Delta n\\,d}{\\lambda} = \\frac{\\pi}{2}', caption: 'Quarter-wave condition — the same retardance expression as any waveplate, set to 90°.' },
        { tex: 'd = \\frac{\\lambda}{4\\,\\Delta n}', caption: 'The thickness that achieves it: about 18 µm of quartz at 633 nm, which is why true zero-order plates are usually bonded to a thicker window.' },
      ],
      html2: `
        <p>At <strong>45°</strong> to the fast axis, the input splits into two equal
        components and the plate turns linear light into circular. At <strong>0° or
        90°</strong>, all the light is already along one axis, there is no second component
        to delay, and the polarization passes through untouched. At any angle in between the
        two components are unequal and the result is <strong>elliptical</strong> — the
        general case, of which linear and circular are the two limits.</p>
        <p>The conversion runs both ways, and that reversibility is what makes the plate so
        useful. Circular light entering a quarter-wave plate comes out linear. Pairing one
        with a polarizer therefore builds a simple optical gate: light passes the polarizer,
        becomes circular, reflects off something — which reverses the handedness — returns
        through the plate as linear light rotated 90° from the original, and is rejected by
        the polarizer it came through. That trick suppresses back-reflections in everything
        from optical drives to interferometers, and it is the reason quarter-wave plates
        turn up wherever a beam has to go out and come back along the same path.</p>
        <p>Circular polarization is also worth having in its own right. It carries no
        preferred direction in the plane, so it excites molecules regardless of their
        orientation, and its two handednesses interact differently with chiral matter —
        the basis of circular dichroism spectroscopy.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Like the half-wave plate, the quarter-wave plate exposes one control, the
        <strong>fast axis</strong> angle, and applies an exact retardance to the beam's
        Stokes vector — 90° in this case. It starts at 45°, the angle that produces circular
        light from a horizontally polarized input.</p>
        <p>The full range of behaviour is there and can be read off any detector that
        reports polarization. Linear light at 0° with the axis at 45° comes out fully
        circular: right circular, in Born and Wolf's convention, because the field turns
        clockwise as seen looking towards the source. A mirror after the plate makes it left
        circular. Rotate the axis to 0° or 90° and the light passes through still linear.
        Set it to 22.5° and the output is elliptical, with the tilt of the ellipse and the
        amount of circularity both visible in a <a href="../detector/">polarimeter's</a>
        Stokes readout. Feed circular light in and linear light comes out.</p>
        <p>The axis angle is set for light crossing the plate left to right before it is
        rotated; light crossing it back sees the same physical axis at −θ. That is what
        makes the double pass work as it does on a real bench: out through the plate at 45°,
        off a mirror and back through it, horizontal light returns vertical, so a
        <a href="../pbs/">polarizing beamsplitter</a> sends it to its other port.</p>
        <p>Two quarter-wave plates in series with the same axis are equivalent to one
        half-wave plate — worth trying, because it makes concrete that retardance simply
        accumulates.</p>
        <p>As with any waveplate here, the element is lossless and does nothing at all to
        unpolarized light, which has no defined phase relationship for the plate to act on.
        Establish a state with a <a href="../polarizer/">polarizer</a> first.</p>`,
      limitations: `<p>The retardance is exactly a quarter wave at every wavelength, so
        there is no wavelength dependence, no distinction between zero-order, multi-order,
        and achromatic plates, and no degradation away from a design wavelength. The plate
        is lossless and insensitive to angle of incidence and temperature, there is no
        walk-off inside the crystal, and it adds no group-delay dispersion to a pulse. The
        circular light it produces is mathematically perfect; a real plate leaves a small
        residual ellipticity that matters in sensitive polarimetry.</p>`,
    },
    related: ['hwp', 'polarizer', 'pbs', 'isolator'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Waveplates', url: 'https://www.rp-photonics.com/waveplates.html' },
      { label: 'RP Photonics Encyclopedia — Circular Polarization', url: 'https://www.rp-photonics.com/circular_polarization.html' },
    ],
  },
  {
    type: 'pbs',
    summary: "Separates orthogonal polarizations of light into transmitted and reflected beams.",
    title: 'Polarizing beamsplitter',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>An ordinary beamsplitter divides a beam by intensity and does not care how it is
        polarized. A polarizing beamsplitter divides it by polarization instead: one linear
        state is transmitted, the orthogonal state is reflected, and — unlike a
        <a href="../polarizer/">polarizer</a>, which absorbs or dumps what it rejects —
        both halves leave as usable beams. Nothing is thrown away, which is what makes the
        device a router rather than a filter.</p>
        <p>The usual form is a cube: two right-angle prisms cemented along their
        hypotenuses, with a multilayer dielectric coating sandwiched between them. Light
        meets that internal interface at 45°, and the layer stack is designed so that the
        <em>p</em>-polarized component (electric field in the plane of incidence) is
        transmitted while the <em>s</em>-polarized component is reflected through 90°. The
        two outputs are therefore linearly polarized and perpendicular to one another.</p>
        <p>How the incoming power divides follows Malus's law, so the split is set by the
        input polarization angle rather than by the cube:</p>`,
      formulas: [
        { tex: 'T = \\cos^{2}\\theta, \\qquad R = \\sin^{2}\\theta', caption: 'Fraction transmitted and reflected for linearly polarized light at θ to the transmission axis. Unpolarized light averages to 50/50.' },
      ],
      html2: `
        <p>Putting a <a href="../hwp/">half-wave plate</a> in front turns this into a
        <strong>continuously variable beamsplitter</strong>: rotating the plate rotates the
        input polarization, sweeping the split from all-transmitted to all-reflected without
        any absorption anywhere. That pairing is one of the most common two-element
        combinations on an optical bench, used for power control, for balanced splitting,
        and for routing a beam between two experiments.</p>
        <p>Run backwards, the same cube <em>combines</em> two orthogonally polarized beams
        into one path — the standard way to overlap two lasers with no loss, which no
        intensity beamsplitter can do.</p>
        <p>One asymmetry matters in practice. The transmitted port is usually very pure,
        with extinction ratios of 1000:1 or better, because the coating is good at rejecting
        <em>s</em>. The reflected port is markedly worse, often nearer 20:1, since some
        <em>p</em> light leaks into it. If an experiment needs a clean state, take it from
        the transmitted port, or clean the reflected one up with a polarizer afterwards.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The cube is drawn with its coated diagonal, and that diagonal is the traced
        surface. It transmits horizontal polarization along the incoming axis and reflects
        vertical polarization through 90°, splitting a single incoming ray into two outgoing
        beams that the tracer follows independently.</p>
        <p>The division follows Malus's law exactly: linear light at 0° goes fully through,
        at 90° fully across, at 45° splits half and half, and at 30° divides 75/25.
        Unpolarized light splits evenly, as it should. Both outputs emerge in
        <em>pure</em> linear states — horizontal on the transmitted port, vertical on the
        reflected one — regardless of what arrived, which is what makes a PBS a polarization
        <em>cleanup</em> element and not merely a splitter. A port receiving less than 2% of
        the light is dropped rather than drawn as a hairline that suggests a beam nobody
        could use.</p>
        <p>Because the cube resolves polarization into two paths, it is also how the sketch
        makes polarization <em>visible</em>: put one after a
        <a href="../hwp/">half-wave plate</a> and rotating the plate's axis visibly shifts
        power from one output arm to the other, with no attenuation anywhere in the path.</p>
        <p>The cube also handles fast polarization switching properly. A beam alternating
        between two states pulse by pulse leaves each port as a genuinely gated pulse train,
        with the two ports complementary — so an
        <a href="../aom/">electro-optic modulator</a> followed by a PBS produces two real
        interleaved trains rather than two steady half-power beams.</p>`,
      limitations: `<p>The cube is ideal. Both ports are perfectly pure, which the
        reflected port of a real cube is emphatically not — expect nearer 20:1 there — so
        an experiment whose result depends on reflected-port purity will look better here
        than on a bench. There is no coating loss, no residual reflection at the entrance
        and exit faces, and no angular or spectral acceptance: the split is the same at
        every wavelength and every angle of incidence, whereas a real cube is specified for
        a band and degrades outside it. The glass path through the cube is not modelled
        either, so it adds no optical path and no group-delay dispersion to a pulse.</p>`,
    },
    related: ['polarizer', 'hwp', 'bs', 'isolator'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Polarizers', url: 'https://www.rp-photonics.com/polarizers.html' },
      { label: 'RP Photonics Encyclopedia — Beam Splitters', url: 'https://www.rp-photonics.com/beam_splitters.html' },
    ],
  },
  {
    type: 'isolator',
    summary: "Passes light along its forward direction and blocks reverse propagation, providing an idealized way to isolate a source from returning optical paths.",
    title: 'Optical isolator',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>An optical isolator is a one-way valve for light: it passes a beam in the forward
        direction and blocks anything coming back. Lasers need one because they are unusually
        vulnerable to their own reflected light. A few per cent returning into the cavity can
        destabilise the output power, broaden the linewidth, drive a diode into mode-hopping,
        or — with enough power — damage the facet outright. Every optic downstream reflects
        something, so on any serious laser bench the isolator goes in first.</p>
        <p>What makes it possible is a genuinely unusual piece of physics. Almost everything
        in optics is <strong>reciprocal</strong>: reverse the direction of propagation and
        the light retraces its path exactly. A <a href="../hwp/">waveplate</a> that rotates
        polarization one way on the way out rotates it back on the way in, so no arrangement
        of ordinary optics can distinguish forward from backward. The
        <strong>Faraday effect</strong> can. A magneto-optic material in a strong axial
        magnetic field rotates polarization by an angle fixed by the field direction, not by
        the direction the light travels — a beam going the other way is rotated the
        <em>same</em> absolute way, not back.</p>`,
      formulas: [
        { tex: '\\beta = V B d', caption: 'Faraday rotation angle: the Verdet constant of the material times the axial field times the path length. The isolator is built so that β = 45°.' },
      ],
      html2: `
        <p>A standard isolator stacks three parts: an input polarizer, a 45° Faraday
        rotator, and an output polarizer set 45° from the input one. Forward, light is
        polarized, rotated 45°, and arrives aligned with the output polarizer — it passes.
        Backward, light entering the output polarizer is rotated a further 45° <em>in the
        same absolute sense</em>, reaching the input polarizer at 90° to it, and is
        rejected. The non-reciprocity is the whole mechanism; without it the return trip
        would simply undo the outward one.</p>
        <p>Real devices reach 30–40&nbsp;dB of isolation while costing 1–2&nbsp;dB going
        forward. Because the Verdet constant and the required rotation both depend on
        wavelength, an isolator is specified for a particular one, and its performance falls
        off away from it.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The isolator has two models, chosen with <em>Model</em>. The default, <strong>Ideal
        one-way gate</strong>, is what it does rather than how it does it: rays travelling
        along the element's forward direction (its arrow) pass untouched, in power and in
        polarization, and rays with any backward component are removed from the trace.
        Rotating the element sets which way is forward, so an isolator turned 180° blocks
        the beam it previously passed.</p>
        <p><strong>Polarizers and a Faraday rotator</strong> builds the device described
        above: an input polarizer at the angle you set, a <a href="../faraday/">Faraday
        rotator</a> of the chosen material, and an output polarizer 45° from the input one.
        The field is chosen so that light travelling forward is turned by exactly 45° at the
        <em>design wavelength</em>; at any other wavelength the turn follows the material's
        Verdet constant, θ(λ) = 45°·V(λ)/V(λ<sub>d</sub>). With a rotation error
        δ = θ − 45°, light polarized along the input polarizer passes forward as
        cos²δ, and light returning along the output polarizer leaks back as sin²δ. Each
        polarizer also passes a fraction 1/ER of the light polarized across it, set by its
        <em>extinction ratio</em> in dB, which limits the isolation where δ is small: at the
        design wavelength the isolation equals the extinction ratio. The output is polarized
        along the output polarizer, to the polarizers' extinction (light arriving exactly
        across the input polarizer leaves weak and across the output one), and unpolarized
        light keeps half going forward.</p>
        <p>The physical model weighs each wavelength of a broadband beam on its own, so a
        short pulse leaks back mostly at the wings of its spectrum, where δ is largest,
        and the returning spectrum has a hole at the design wavelength; the light at the
        centre and at the wings also leaves in different states, and the beam carries their
        average, partly polarized, which gives the power a polarizer passes after it but not
        the spectrum it leaves (the readings say so). The inspector gives
        the field-length product the design needs and, for each wavelength present, the
        rotation, the forward transmission and the isolation, also at the edges of a
        broadband beam's band.</p>
        <p>Put one right after a laser, aim a mirror or a partially reflecting surface
        downstream, and the return beam that would otherwise travel back into the source is
        blocked, or, with the physical model, attenuated by what the isolator really
        achieves at that wavelength. For a broadband beam the forward pass leaves its
        wavelengths in states that differ very slightly, which the app carries as one
        average, and the return pass through the same isolator then says its result is not
        computed; to see the leak across a spectrum, send the light in from the output side,
        polarized along the output polarizer, as a reflection of the forward beam is (the
        example <em>Optical isolator: isolation across a pulse spectrum</em> does this).</p>`,
      limitations: `<p>The ideal gate has no wavelength, temperature or field dependence,
        perfect isolation and no forward loss, and leaves the polarization as it arrived;
        place a <a href="../polarizer/">polarizer</a> after it if your setup needs the
        polarized output of a real device, or choose the physical model.</p>
        <p>The physical model takes the Verdet constant of its material at room temperature
        (TGG between 500 and 1100&nbsp;nm, from one measured sample); outside that range, and
        for any wavelength the design cannot reach, the light passes as through the ideal
        gate and the readings past it carry a caveat. A custom Verdet constant is the same at
        every wavelength. Absorption, Fresnel losses, the polarizers' own wavelength
        dependence, thermal effects at high power, the field's non-uniformity along the rod
        and the path delay of the rod are not modelled. Pulses from a switching modulator that
        all meet one of its states cross as light in that state. Light in both states keeps
        them, each with its power and polarization averaged over the spectrum; where they
        cross differently across the band, the spectrum past the isolator is not computed and
        the readings say so.</p>`,
    },
    related: ['faraday', 'polarizer', 'qwp', 'pbs', 'cwlaser'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Faraday Isolators', url: 'https://www.rp-photonics.com/faraday_isolators.html' },
      { label: 'RP Photonics Encyclopedia — Faraday Effect', url: 'https://www.rp-photonics.com/faraday_effect.html' },
    ],
  },
  {
    type: 'faraday',
    summary: "A magneto-optic rod in an axial field that turns polarization by V·B·L, in a sense set by the field, so a return pass doubles the turn.",
    title: 'Faraday rotator',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>A Faraday rotator turns the plane of polarization of light that crosses it. It is
        a rod of a magneto-optic material, often terbium gallium garnet (TGG) in the visible
        and near infrared, inside a strong magnet whose field runs along the beam. The angle
        is the Verdet constant of the material times the field times the length of the
        rod${cite(1)}, and it changes with wavelength: for TGG it falls roughly as the inverse
        square of the wavelength across the near infrared, from about 131&nbsp;rad/(T·m) at
        632&nbsp;nm to 37.5&nbsp;rad/(T·m) at 1064&nbsp;nm in one measured sample${cite(2)}.</p>
        <p>What sets it apart from a <a href="../hwp/">waveplate</a> is that it is not
        reciprocal. The polarization turns in a sense fixed by the magnetic field, not by the
        direction the light travels: light sent back through the rod is turned the same way
        about the field again, so a double pass doubles the rotation instead of undoing it.
        Every other element in this category is reciprocal, and no combination of them can
        do this. It is what makes an <a href="../isolator/">optical isolator</a> possible,
        and the Faraday mirror: a 45° rotator in front of a mirror returns light polarized at
        90° to how it arrived, even after it has crossed an unknown birefringent element on
        the way in and out${cite(3)}.</p>`,
      formulas: [
        { tex: '\\theta = V(\\lambda)\\,B\\,L', caption: 'Faraday rotation: the Verdet constant (rad/(T·m)), the field along the beam (T) and the length (m).' },
        { tex: '|V(\\lambda)| = \\frac{F\\,\\lambda_0^{2}}{\\lambda^{2}-\\lambda_0^{2}} + G', caption: 'The single-transition model of the Verdet constant used for TGG, with F = 820.3 rad/(T·m), G = −6.2 rad/(T·m) and λ₀ = 239.3 nm at room temperature; the Verdet constant of TGG is negative.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Choose the <em>Material</em> (TGG, or a custom Verdet constant), the field
        <em>B</em>, its direction (along or against the element's arrow) and the length
        <em>L</em>. The element turns the polarization of the light that crosses it by
        θ = V·B·L, and the inspector gives the turn at each wavelength present, for each
        direction of travel. A positive V turns the polarization anticlockwise, seen looking
        towards the source, for light travelling along the field, and clockwise for light
        travelling against it; in the app's polarization angle (measured from the drawing
        plane towards you) light along the field has its angle raised by V·B·L. TGG's V is
        negative. Light crossing the rod against the field therefore sees its angle change
        the opposite way in its own direction of travel, the same turn about the field, and a
        return pass doubles the rotation.</p>
        <p>To first order the turn does not depend on the angle at which light crosses the
        rod: the path through it grows as 1/cos while the field along the ray falls as cos.
        A beam's power is unchanged.</p>
        <p>To build a Faraday mirror, put a polarizing beamsplitter, any waveplate, a 45°
        rotator and a mirror in a line: whatever the waveplate's angle, the light that comes
        back leaves through the beamsplitter's other port. The example
        <em>Faraday mirror</em> shows it. The <a href="../isolator/">optical isolator</a> has
        a model built from polarizers and this rotator.</p>`,
      limitations: `<p>The rod is drawn to its length but acts as a thin element at its
        centre: its index, its path delay and dispersion, absorption, surface reflections and
        heating at high power are not modelled, nor is a field that varies along the rod.
        TGG's Verdet constant is that of one sample at room temperature between 500 and
        1100&nbsp;nm; other samples read up to about 19&nbsp;% higher${cite(2)}. Outside that
        range the element computes no rotation: the light keeps the polarization it arrived
        with, and the readings past it say so. A custom Verdet constant is the same at every
        wavelength. Each wavelength of a broadband beam turns by its own amount, and the beam
        carries on as their average, partly polarized where they differ: that gives the power
        a polarizer passes after it but not the spectrum it leaves, and the readings past it
        say so. A second Faraday rotator or isolator anywhere after it, even past a polarizer,
        would need each wavelength's own state and share, which the average has lost: its
        result is declared not computed. Part of a band outside the material's data keeps its state, and the readings
        name that part.</p>`,
    },
    related: ['isolator', 'hwp', 'qwp', 'pbs', 'polarizer'],
    citations: [
      { label: 'D. Vojna, O. Slezák, A. Lucianetti and T. Mocek, “Verdet constant of magneto-active materials developed for high-power Faraday devices,” Applied Sciences 9, 3160 (2019) — open access (CC BY 4.0)', url: 'https://doi.org/10.3390/app9153160' },
      { label: 'O. Slezák, R. Yasuhara, A. Lucianetti and T. Mocek, “Temperature-wavelength dependence of terbium gallium garnet ceramics Verdet constant,” Optical Materials Express 6, 3683–3691 (2016) — open access', url: 'https://doi.org/10.1364/OME.6.003683' },
      { label: 'M. Martinelli, “A universal compensator for polarization changes induced by birefringence on a retracing beam,” Optics Communications 72, 341–344 (1989)', url: 'https://doi.org/10.1016/0030-4018(89)90436-7' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Faraday Effect', url: 'https://www.rp-photonics.com/faraday_effect.html' },
      { label: 'RP Photonics Encyclopedia — Faraday Rotators', url: 'https://www.rp-photonics.com/faraday_rotators.html' },
    ],
  },
  {
    type: 'beamdisplacer',
    summary: 'A birefringent crystal block that splits light into an ordinary and an extraordinary beam, orthogonally polarized and displaced side by side.',
    title: 'Beam displacer',
    category: 'Polarization',
    realWorld: {
      html: `
        <p>A beam displacer is a block of a birefringent crystal, usually calcite or yttrium
        orthovanadate (YVO₄), cut so that its optic axis lies at about 45° to the faces. Light
        entering it splits into two waves. The <em>ordinary</em> wave, polarized across the
        plane that holds the optic axis, sees one index, n<sub>o</sub>, in every direction and
        goes straight on. The <em>extraordinary</em> wave, polarized in that plane, sees an
        index that depends on the angle θ between its wave normal and the optic
        axis${cite(1)}, and its energy does not travel along its wave normal: it walks off
        by an angle ρ. The two beams leave the far face parallel to each other and to the
        incoming light, side by side, a distance L·tan ρ apart, in orthogonal linear
        polarizations${cite(2)}.</p>
        <p>Calcite walks off by up to about 6.2° in the visible, so a 10&nbsp;mm block
        separates the beams by about a millimetre. Two displacers in a row can recombine the
        beams, and a displacer can act as a polarizer whose rejected beam is not lost: both
        outputs are clean linear states.</p>`,
      formulas: [
        { tex: '\\frac{1}{n(\\theta)^{2}} = \\frac{\\cos^{2}\\theta}{n_o^{2}} + \\frac{\\sin^{2}\\theta}{n_e^{2}}', caption: 'The index of the extraordinary wave for a wave normal at θ to the optic axis.' },
        { tex: '\\tan\\rho = \\tfrac{1}{2}\\,n(\\theta)^{2}\\left(\\frac{1}{n_e^{2}} - \\frac{1}{n_o^{2}}\\right)\\sin 2\\theta', caption: 'The walk-off angle between the extraordinary wave normal and its energy; positive away from the optic axis (a negative crystal such as calcite), negative towards it (a positive crystal such as YVO₄).' },
        { tex: 'd = L\\,\\tan\\rho', caption: 'The displacement of a block of length L at normal incidence.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Choose the <em>Crystal</em> (calcite, YVO₄, or custom indices), whether the
        <em>Optic axis</em> lies in the drawing plane or perpendicular to it, its angle to the
        face normal, the length and the transmission of each face. With the axis in the plane
        (the dashed line drawn in the block) the ordinary beam is s-polarized, out of the
        drawing plane, and the extraordinary beam is p-polarized and walks off in the plane;
        with the axis perpendicular (drawn as a dot), s sees n<sub>e</sub>, p sees
        n<sub>o</sub>, and neither walks off, though at oblique incidence they refract to
        slightly different angles. Each beam takes its share of the light, the p share
        (1 + s₁)/2 of the Stokes vector and the s share the rest, and leaves in a pure linear
        state.</p>
        <p>The tracer solves each face exactly: the component of the wave's index vector along
        the face is kept, and the extraordinary wave's component along the normal is the root
        of a quadratic${cite(1)}, so a beam that meets a face at an angle refracts as the
        crystal would make it, and a face it cannot cross reflects it back as the same wave.
        Inside the block each beam is drawn along its energy direction. A broadband beam is
        sampled across its band, as dispersive glass samples it, so each wavelength walks off
        by its own angle. The inspector gives the indices, the walk-off and the displacement
        at normal incidence for each wavelength that enters.</p>
        <p>The two beams are added as mutually incoherent beams. That is exact for their
        power as long as they stay orthogonal where they overlap. When both beams of one split
        reach a reading, its polarization is their power-weighted average, not the state of
        their overlap, and the reading says so. When they meet in states that are no longer
        orthogonal (a half-wave plate in one beam only, then a beamsplitter that overlaps
        them, or a polarizer at an angle and a lens that focuses both to one point), they
        would interfere: every reading where that happens, and every reading after an element
        they met at in that way, warns that its power can be off by their interference term.
        Two beams meet where rays of both arrive within 0.1&nbsp;mm of each other at
        wavelengths they share: side by side on one element or one detector, or at different
        wavelengths, they do not. The warning comes through a fiber
        too, and the probe's power and polarization cards show it in short.</p>`,
      limitations: `<p>The optic axis lies in the drawing plane or perpendicular to it;
        other orientations, and walk-off out of the plane, are not modelled. The faces apply
        the element's per-surface transmission to both beams: the Fresnel coefficients of an
        anisotropic face are not modelled. The relative phase of the two beams is not
        modelled, so neither their interference nor the polarization of their overlap is
        computed (the readings warn where that matters). A pulse past it is
        stretched by the crystal's own dispersion, taken from each beam's plane wave, so the
        extraordinary beam's change of direction with wavelength counts; where a pulse's band
        reaches past the crystal's data its duration is given as unavailable. So is the duration of a
        harmonic or other light generated from a pulse: it is dispersed at its own wavelength,
        but its own duration is not modelled. The Gaussian
        beam is followed through it in the drawing plane, each beam with the index its
        diffraction sees (for the extraordinary beam, the radius of curvature of the index
        curve, not its refractive index); out of the plane its spread is not modelled yet.
        Calcite's indices come from a fit over
        204–2172&nbsp;nm, YVO₄'s over 488–3390&nbsp;nm${cite(3)}${cite(4)}; light outside a
        crystal's data stops at its entrance face and the inspector says why. Custom indices
        are the same at every wavelength. Light that starts inside the block is traced as its
        ordinary wave.</p>`,
    },
    related: ['pbs', 'polarizer', 'hwp', 'qwp', 'faraday'],
    citations: [
      { label: 'J. Lekner, “Reflection and refraction by uniaxial crystals,” Journal of Physics: Condensed Matter 3, 6121–6133 (1991)', url: 'https://doi.org/10.1088/0953-8984/3/32/017' },
      { label: 'V. G. Dmitriev, G. G. Gurzadyan and D. N. Nikogosyan, Handbook of Nonlinear Optical Crystals, 3rd ed. (Springer, 1999)', url: 'https://doi.org/10.1007/978-3-540-46793-9' },
      { label: 'G. Ghosh, “Dispersion-equation coefficients for the refractive index and birefringence of calcite and quartz crystals,” Optics Communications 163, 95–102 (1999)', url: 'https://doi.org/10.1016/S0030-4018(99)00091-7' },
      { label: 'T. S. Lomheim and L. G. DeShazer, “Optical-absorption intensities of trivalent neodymium in the uniaxial crystal yttrium orthovanadate,” Journal of Applied Physics 49, 5517–5522 (1978)', url: 'https://doi.org/10.1063/1.324471' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Birefringence', url: 'https://www.rp-photonics.com/birefringence.html' },
    ],
  },
  {
    type: 'aom',
    summary: "Deflects light into a first diffraction order with adjustable efficiency, optional zero order, and square, sine, or sawtooth modulation of the drive.",
    title: 'Acousto-optic modulator (AOM)',
    category: 'Modulators',
    realWorld: {
      html: `
        <p>An AOM diffracts light off a traveling sound wave launched into a crystal by a
        piezoelectric transducer driven at an RF frequency. In the Bragg regime, light
        incident at the Bragg angle diffracts efficiently into a single order, shifted in
        frequency by exactly the drive frequency (up-shifted or down-shifted depending on
        propagation direction relative to the sound wave):</p>`,
      formulas: [
        { tex: '\\sin\\theta_B = \\frac{\\lambda}{2\\Lambda}, \\qquad \\Lambda = \\frac{v_s}{f_{RF}}', caption: 'Bragg angle, set by the acoustic wavelength Λ (sound velocity vₛ over drive frequency).' },
        { tex: 'f_{\\text{out}} = f_{\\text{in}} \\pm f_{RF}', caption: 'The diffracted beam is frequency-shifted by exactly the RF drive frequency.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Deflection and modulation efficiency are direct configurable parameters
        rather than quantities derived from crystal or drive properties. The optical
        frequency shift is <strong>not</strong> applied, and there is no drive-frequency
        control: the shift is real &mdash; it is the whole basis of heterodyne detection
        &mdash; but at 7.6&times;10<sup>&minus;5</sup>&nbsp;nm for 80&nbsp;MHz at
        532&nbsp;nm it is a thousand times finer than any wavelength difference this
        workbench resolves, since every readout here rounds to the nearest nanometre.
        Carrying it only ever moved a number nothing could report. The
        <a href="../aod/">AOD</a> had already declined it for the same reason.
        Gating support lets the modeled RF drive vary in time, which the pulse-timing
        overlay reads as a temporal gate on the beam. Three waveforms are offered, named
        for the drive a function generator would supply: <strong>square</strong> switches
        the diffracted order fully on and off and is the only one with a
        <em>duty cycle</em>; <strong>sine</strong> and <strong>sawtooth</strong> sweep the
        drive continuously and are described by a <em>modulation depth</em> instead,
        swinging between 1&minus;depth and full transmission. Both continuous shapes
        therefore average 1&nbsp;&minus;&nbsp;depth/2 over a period, which is the power a
        detector with no temporal resolution reads.</p>
        <p>The ramp carries the symmetry control a function generator puts on its own
        ramp output. <em>Rise fraction</em> is how much of the period is spent climbing:
        1 is the rising sawtooth, 0 the falling one, 0.5 a triangle, and anything
        between an asymmetric triangle peaking at exactly that point in the period.
        Sweeping it changes the shape without changing the average, so it never doubles
        as a brightness control.</p>
        <p>A square gate switches the diffracted order fully on and off, so it can be
        drawn in chunks rather than as a uniformly dimmed line &mdash; the same schematic
        footprint the <a href="../chopper/">chopper</a> already uses for gated CW light.
        <em>Draw gated beam chopped</em> controls it, and it is a drawing choice alone:
        the traced power stays duty-averaged and every detector reading is identical
        either way. The continuous waveforms are never chunked, because they have no
        on/off edges to draw.</p>
        <p>With <em>Keep 0th order</em> on, both orders are chunked <strong>in
        opposition</strong>: light returns to the undiffracted beam exactly while the RF
        is off, so one is lit wherever the other is dark. Both beams still carry their
        duty-averaged power, and the two orders always sum to the incident power.</p>
        <p>A detector's time trace shows the levels rather than just the shape. Its
        vertical axis is absolute for a single beam — full height is one whole source
        beam, and light lost upstream draws short rather than being rescaled back — so
        <em>modulation efficiency</em> is visible as the contrast it really sets: at
        &eta;&nbsp;=&nbsp;0.5 the diffracted order peaks at half height while the
        undiffracted one only falls to half, in opposition, and the two sum to the beam at
        every instant. At &eta;&nbsp;=&nbsp;1 both swing the whole way. Light lost
        anywhere upstream shortens the trace in the same way, instead of being normalized
        back to full scale.</p>`,
      formulas: [],
      limitations: `<p>Deflection angle and modulation efficiency are set directly by
        you, not derived from the Bragg condition, RF power, or interaction length — this
        is a schematic acousto-optic model, not a Bragg-cell simulator.
        <em>Modulation efficiency</em> is the crystal's
        diffraction efficiency under another name: it is the fraction of the beam that can
        be switched, which is exactly what limits the contrast of both orders. The chunk spacing is schematic too: a real
        megahertz gate would put its chunks micrometres apart, so a fixed on-screen
        period is drawn instead, exactly as pulse markers are spaced for legibility
        rather than to scale, and the two orders share that period rather than each
        following its own RF timing. The chunks are also idealized in depth: both
        orders are drawn fully dark between chunks, while a real diffracted order
        only reaches the configured efficiency and a real zeroth order keeps
        1&minus;efficiency of the beam rather than extinguishing. Drawing that
        residual as its own branch would have let a display setting change a detector
        reading, which the chunks must never do.</p>`,
    },
    related: ['aod', 'aotf', 'eom', 'chopper'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Acousto-optic Modulators', url: 'https://www.rp-photonics.com/acousto_optic_modulators.html' },
    ],
  },

  {
    type: 'eom',
    summary: "Changes polarization through voltage-controlled retardance, held fixed or switched periodically, so a downstream analyzer can convert the change into intensity modulation.",
    title: 'Electro-optic modulator (EOM)',
    category: 'Modulators',
    realWorld: {
      html: `
        <p>An electro-optic modulator controls light with a voltage. Almost all of them
        work through the <em>Pockels effect</em>: in a crystal without inversion symmetry,
        an applied electric field changes the refractive index in proportion to the field
        strength${cite(1)}${cite(3)}. Put a few hundred volts across a centimetre of lithium
        niobate and the optical path through it changes by a fraction of a wavelength —
        with no moving part, and in nanoseconds.</p>
        <p>The quantity that describes a device is the voltage needed to shift the phase by
        π, the <strong>half-wave voltage</strong>. For a bulk Pockels cell it is hundreds
        or thousands of volts, which is why these devices come with high-voltage drivers;
        a waveguide modulator, where the electrodes sit micrometres apart rather than
        millimetres, needs far less and switches far faster${cite(1)}${cite(2)}.</p>`,
      formulas: [
        { tex: '\\Delta n \\propto E \\qquad\\Longrightarrow\\qquad \\Delta\\varphi = \\pi\\,\\frac{V}{V_\\pi}', caption: 'The Pockels effect is linear in the applied field, so the phase shift is linear in the voltage. Vπ, the half-wave voltage, is the whole specification in one number.' },
      ],
      html2: `
        <p>What makes the family confusing is that one physical device — a crystal with
        electrodes on it — becomes three quite different instruments depending on how the
        light is sent through it and what is placed after it.</p>
        <h3>Phase modulator</h3>
        <p>The simplest arrangement, and the one everything else is built from: the input
        polarisation is aligned to one of the crystal's optical axes, so the polarisation
        state is untouched and only the phase moves${cite(1)}. Drive it sinusoidally and the
        output is not one frequency but a comb — the carrier plus sidebands at every
        multiple of the drive frequency, with amplitudes given by Bessel
        functions${cite(2)}.</p>`,
      formulas2: [
        { tex: 'e^{i\\beta\\sin\\Omega t} = \\sum_{n=-\\infty}^{\\infty} J_n(\\beta)\\, e^{in\\Omega t}', caption: 'The Jacobi–Anger expansion: phase modulation of depth β puts sidebands at ω ± nΩ with amplitude Jₙ(β). Drive hard enough and dozens of them appear, which is how a modulator becomes a comb generator.' },
      ],
      html3: `
        <p>Those sidebands are the point of the device in laser stabilisation: the
        Pound–Drever–Hall technique locks a laser to a cavity by asking how the sidebands
        it wrote come back${cite(1)}. Worth noting what a phase modulator is <em>not</em>
        good for: it cannot produce a sustained frequency shift, since that would need a
        phase ramp increasing without limit${cite(1)}. An <a href="../aom/">AOM</a> does that
        instead.</p>
        <h3>Polarisation modulator</h3>
        <p>Orient the crystal so the two polarisation axes see different index changes, and
        the cell becomes a <strong>voltage-controlled waveplate</strong>${cite(1)}${cite(2)}.
        Linear light entering at 45° to the axes leaves elliptical in general; at exactly a
        half wave of relative retardance it leaves linear again, rotated by 90°. Drive it
        randomly and it is a polarisation scrambler.</p>
        <h3>Amplitude modulator</h3>
        <p>Two routes, and they belong to different worlds. Put a polariser after a
        polarisation modulator and the polarisation swing becomes an intensity swing — the
        classic bulk arrangement, and the basis of Q-switches, cavity dumpers and pulse
        pickers${cite(1)}. Or put a phase modulator in one arm of a Mach–Zehnder
        interferometer, so the two arms interfere constructively or destructively according
        to the drive${cite(1)}${cite(2)}. The interferometric route is what integrated optics
        uses, because on a chip the phase stability that arrangement demands is far easier
        to hold than on a bench — and it is the workhorse of optical
        telecommunications.</p>
        <h3>Beyond the Pockels effect</h3>
        <p>Kerr cells use the quadratic electro-optic effect and are uncommon${cite(1)}.
        Electro-absorption modulators change absorption rather than index, through the
        Franz–Keldysh effect or the quantum-confined Stark effect in a semiconductor, and
        so are not electro-optic in the same sense at all${cite(1)}${cite(2)}. Plasmonic
        modulators, exploiting surface plasmon polaritons at metal surfaces, are extremely
        fast at low energy${cite(1)}.</p>
        <p>Materials matter, and the trade-offs are specific: KD*P gives excellent optical
        quality and high extinction over large apertures, which makes it the standard for
        Q-switches, but it is hygroscopic and rings piezoelectrically, limiting the
        repetition rate. BBO handles high average power and switches faster. Lithium
        niobate dominates waveguide devices for its large electro-optic
        coefficients${cite(1)}. Devices intended for stability often use two matched cells
        in an athermal pairing that cancels the temperature drift of the relative phase, or
        four crystals to cancel walk-off as well${cite(1)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>This element is the <strong>polarisation modulator</strong> of the three: a
        Pockels cell used as a voltage-controlled waveplate. It applies a retardance
        between the two axes of a crystal whose orientation you set, either as a fixed
        value or switching between two states as a square wave on the shared simulation
        clock.</p>
        <p>The default switching mode flips between orthogonal linear polarisations, which
        is the half-wave switch a Pockels cell is usually bought for and needs no
        crystal-axis reasoning at all. Put a <a href="../polarizer/">polariser</a> or a
        <a href="../pbs/">polarising beamsplitter</a> after it and that becomes real
        intensity modulation — the bulk amplitude modulator above, built the way it is built
        on a bench. With a pulsed source, individual pulses are routed by whichever state
        they meet, so a photodetector on a screen shows the modulated train and the element
        works as a pulse picker.</p>`,
      formulas: [],
      limitations: `<p>This element is the polarisation modulator alone. The phase
        modulator is a separate component — see
        <a href="../phasemodulator/">Phase modulator</a> — and the amplitude modulator is
        built rather than provided: a polariser after this one, which works with any source,
        or a phase modulator in one arm of an interferometer, which needs a sized
        CW laser or a sized pulsed/supercontinuum source with Interference enabled for the arms to interfere.</p>
        <p>Nothing here is a voltage. Retardance is set in degrees directly, so there is no
        half-wave voltage, no drive amplitude, and no relation between the two — which also
        means the linearity of the Pockels effect, the whole basis of the device, is
        assumed rather than shown. The crystal is ideal and achromatic: a retardance set
        here applies equally at 405 nm and 1550 nm, where a real cell is calibrated for one
        wavelength and scales roughly as 1/λ. No material is chosen, so none of the
        material trade-offs appear.</p>
        <p>Switching is instantaneous and perfectly square. Rise time, driver bandwidth,
        piezoelectric ringing, thermal drift of the operating point, and the residual
        static birefringence a real cell has at zero volts are all absent, as is any
        insertion loss. Resonant and travelling-wave designs, which is how real devices
        reach gigahertz, have no counterpart.</p>`,
    },
    related: ['phasemodulator', 'polarizer', 'pbs', 'qwp', 'aom'],
    citations: [
      { label: '“Electro-optic Modulators,” RP Photonics Encyclopedia (DOI 10.61835/7rv)', url: 'https://www.rp-photonics.com/electro_optic_modulators.html' },
      { label: 'Electro-optic modulator — Wikipedia', url: 'https://en.wikipedia.org/wiki/Electro-optic_modulator' },
      { label: 'T. A. Maldonado, “Electro-Optic Modulators,” ch. 13 in M. Bass (ed.), Handbook of Optics, Vol. 2, McGraw-Hill (1995) — the standard reference treatment: crystal optics and the index ellipsoid, the electro-optic effect, and modulator devices', url: 'https://www.accessengineeringlibrary.com/browse/handbook-of-optics-volume-v-atmospheric-optics-modulators-fiber-optics-x-ray-and-neutron-optics-third-edition' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Pockels Cells', url: 'https://www.rp-photonics.com/pockels_cells.html' },
      { label: 'IEEE TechNav — Electrooptic Modulators', url: 'https://technav.ieee.org/topic/electrooptic-modulators/' },
    ],
  },

  {
    type: 'phasemodulator',
    summary: "Changes optical path without changing polarization, making a driven phase shift visible as intensity modulation when placed in a supported interferometer.",
    title: 'Phase modulator',
    category: 'Modulators',
    realWorld: {
      html: `
        <p>A phase modulator is the simplest electro-optic device there is: a Pockels
        cell with the input polarisation aligned to one of the crystal's optical axes, so
        the polarisation state is untouched and the voltage moves only the
        phase${cite(1)}. Nothing about the beam changes that a detector can see. It is the
        component every other electro-optic modulator is built from, and on its own it is
        completely invisible.</p>
        <p>What the crystal actually fixes is the optical path: the Pockels effect changes
        the refractive index in proportion to the applied field, so a given drive writes
        the same Δn·L at every wavelength. The <em>phase</em> that corresponds to therefore
        scales as 1/λ, which is why a modulator is specified together with a
        wavelength — a device that is half-wave at 532 nm is quarter-wave at
        1064 nm${cite(1)}${cite(3)}.</p>`,
      formulas: [
        { tex: '\\Delta\\varphi = \\frac{2\\pi}{\\lambda}\\,\\Delta n\\,L = \\pi\\,\\frac{V}{V_\\pi}', caption: 'The path written is fixed by the crystal and the voltage; the phase follows from it and the wavelength. Vπ, the half-wave voltage, is hundreds to thousands of volts for a bulk cell, far less for a waveguide.' },
      ],
      html2: `
        <p>Drive it sinusoidally and the output spectrum is no longer one frequency. A
        phase varying as β sin Ωt produces the carrier plus a pair of sidebands at every
        multiple of the drive frequency, with amplitudes given by Bessel
        functions${cite(2)}. Drive hard enough — a resonant modulator can reach large depth
        at modest voltage — and dozens of sidebands appear, which is how a modulator
        becomes a comb generator${cite(1)}.</p>`,
      formulas2: [
        { tex: 'e^{i\\beta\\sin\\Omega t} = \\sum_{n=-\\infty}^{\\infty} J_n(\\beta)\\,e^{in\\Omega t}', caption: 'The Jacobi–Anger expansion: modulation depth β sets how the light is divided among the carrier and the sidebands at ω ± nΩ.' },
      ],
      html3: `
        <p>Those sidebands are what the device is usually bought for. Pound–Drever–Hall
        laser stabilisation writes them deliberately and asks how they come back from a
        cavity, deriving from that an error signal that says which way the laser has
        drifted${cite(1)}. It is worth being clear about what a phase modulator cannot do:
        it cannot produce a sustained frequency shift, because that would require a phase
        ramp increasing without bound${cite(1)}. An <a href="../aom/">AOM</a> shifts
        frequency; a phase modulator only wobbles it.</p>
        <h3>Making it visible</h3>
        <p>Since phase alone is undetectable, a phase modulator is put to work by letting
        it interfere with something. Place it in one arm of a Mach–Zehnder interferometer
        and the two arms recombine constructively or destructively according to the drive,
        so the phase becomes power at the output${cite(1)}${cite(2)}. That is the
        <strong>Mach–Zehnder modulator</strong>, and its transfer function is the
        interferometer's own.</p>`,
      formulas3: [
        { tex: 'P_{\\text{out}} = P_{\\text{in}}\\cos^{2}\\!\\left(\\frac{\\Delta\\varphi}{2}\\right)', caption: 'Half a wave of drive takes the output from fully bright to fully dark. The light is not absorbed — it leaves by the other port.' },
      ],
      html4: `
        <p>Almost all high-speed optical telecommunications runs on this arrangement, built
        as a waveguide interferometer on lithium niobate or silicon. On a chip the phase
        stability the layout demands is far easier to hold than on a bench, the electrodes
        sit micrometres apart so the drive voltage is low, and travelling-wave electrodes
        matched to the optical velocity push the bandwidth into the tens of
        gigahertz${cite(1)}${cite(2)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The modulator writes one optical path across the whole beam — uniform, unlike
        the <a href="../phaseplate/">phase object</a>, which varies its path across the
        aperture. It does not touch polarisation, intensity, or direction, so on its own it
        does nothing measurable at all: put a detector after it and the reading is exactly
        what it was.</p>
        <p>The drive is set as the phase it writes at full deflection, in degrees at a
        design wavelength, which is how a device is chosen — half-wave, quarter-wave. That
        is converted to the fixed optical path the crystal really applies, so a modulator
        set to half a wave at 532 nm writes a quarter wave at 1064 nm, as a real one does.
        Hold it static, or drive it with a sine or square wave on the shared simulation
        clock.</p>
        <p>In one arm of an interferometer it becomes the amplitude modulator above,
        following cos²(Δφ/2) exactly: half a wave takes the output from full to nothing,
        and the light that leaves one port arrives at the other, so the two always sum to
        the input.</p>
        <p>A sized monochromatic CW laser interferes through the supported optics.
        Sized pulsed and supercontinuum sources also interfere when their
        <strong>Interference</strong> setting is enabled. Their phase varies with wavelength,
        so the two ports carry complementary spectra as well as complementary integrated
        powers. Simple-line sources and sources with interference disabled add powers.</p>`,
      formulas: [],
      limitations: `<p>Broadband interference is time-integrated, using the modulator's
        instantaneous path setting. It does not reconstruct a modulated temporal field or
        the combined pulse shape. Pulse-duration and time-trace readings after recombination
        are unavailable.</p>
        <p>Sidebands are not modelled, and could not usefully be: a 1 GHz
        drive at 532 nm puts them 9×10⁻⁴ nm from the carrier, and at 1 MHz it is 9×10⁻⁷ nm,
        against a spectrometer that resolves 0.1 nm. Everything the sidebands are used for
        — Pound–Drever–Hall locking, comb generation, anything reading the modulation in
        the spectrum rather than in time — is therefore out of reach. What is modelled is
        the phase itself, and what interference makes of it.</p>
        <p>Nothing here is a voltage. The drive is set as a phase directly, so there is no
        half-wave voltage, no drive amplitude, no crystal and no material — which means the
        linearity of the Pockels effect is assumed rather than shown. The modulator is
        ideal: no insertion loss, no residual static birefringence, no thermal drift of the
        operating point, and a square drive that switches instantaneously with no driver
        bandwidth behind it. Resonant and travelling-wave designs, which is how real
        devices reach gigahertz, have no counterpart.</p>`,
    },
    related: ['eom', 'phaseplate', 'bs', 'camera', 'aom'],
    citations: [
      { label: '“Electro-optic Modulators,” RP Photonics Encyclopedia (DOI 10.61835/7rv)', url: 'https://www.rp-photonics.com/electro_optic_modulators.html' },
      { label: 'Electro-optic modulator — Wikipedia', url: 'https://en.wikipedia.org/wiki/Electro-optic_modulator' },
      { label: 'T. A. Maldonado, “Electro-Optic Modulators,” ch. 13 in M. Bass (ed.), Handbook of Optics, Vol. 2, McGraw-Hill (1995)', url: 'https://www.accessengineeringlibrary.com/browse/handbook-of-optics-volume-v-atmospheric-optics-modulators-fiber-optics-x-ray-and-neutron-optics-third-edition' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Phase Modulators', url: 'https://www.rp-photonics.com/phase_modulators.html' },
      { label: 'RP Photonics Encyclopedia — Pound–Drever–Hall Technique', url: 'https://www.rp-photonics.com/pound_drever_hall_technique.html' },
    ],
  },

  {
    type: 'aod',
    summary: "Steers diffracted light through a fixed or swept angle with wavelength-dependent deflection, for exploring angular scanning and optional zero-order beam routing.",
    title: 'Acousto-optic deflector (AOD)',
    category: 'Modulators',
    realWorld: {
      html: `
        <p>An acousto-optic deflector steers a laser beam by changing a frequency. A
        piezoelectric transducer bonded to a transparent crystal launches a sound wave
        through it; the travelling compression makes a moving grating of refractive
        index, and light crossing that grating is diffracted. Change the drive
        frequency and the acoustic wavelength changes with it, so the diffracted beam
        leaves at a different angle — a scanner with nothing in it that moves${cite(1)}.</p>
        <p>It is the same interaction an <a href="../aom/">AOM</a> uses. The difference
        is entirely in the drive: a modulator is run at a fixed frequency and varying
        power, to switch a beam on and off, while a deflector is run at constant power
        and varying frequency, to point it${cite(1)}. The deflection angle follows from
        the Bragg condition, and for an isotropic medium it is</p>`,
      formulas: [
        { tex: '\\theta = \\frac{\\lambda f}{v}', caption: 'Deflection angle: λ the vacuum wavelength, f the acoustic drive frequency, v the speed of sound in the crystal. It is also just the ratio of the optical to the acoustic wavelength, the latter typically 10–100 µm.' },
      ],
      html2: `
        <p>Three things follow from that one expression, and between them they explain
        every specification on an AOD datasheet.</p>
        <p><strong>The angles are small.</strong> Sound is slow and its wavelength is
        enormous next to light's, so the ratio is tiny. A 1064 nm beam in fused silica —
        sound speed 5.9 km/s — driven at 100 MHz deflects by 18 mrad, about one
        degree${cite(1)}. The usable range of a real deflector is "rather small — a few
        degrees"${cite(1)}, with published devices quoting scan angles from roughly 5 to
        60 mrad${cite(2)}. Anyone needing more puts a telescope after it, which trades
        beam width for angle.</p>
        <p><strong>Slow crystals are better.</strong> Since the angle goes as 1/v, a
        material with a slow sound wave gives more deflection for the same frequency
        range. This is why the standard choice for the visible and near infrared is
        tellurium dioxide driven on its slow shear mode, where sound travels at about
        620 m/s — roughly a tenth of the speed in fused silica${cite(1)}${cite(2)}. Fused
        silica is used in the ultraviolet and germanium in the mid infrared, in each case
        because the crystal has to be transparent before anything else matters${cite(1)}.</p>
        <p><strong>The scan is chromatic.</strong> The angle is proportional to
        wavelength, so two colours entering together leave at different angles. That is
        a nuisance for a broadband beam and the whole point of an
        <a href="../aotf/">AOTF</a>, which uses the same physics to select colours
        rather than to steer them.</p>
        <h3>Resolvable spots</h3>
        <p>The number that actually matters when choosing a deflector is usually not the
        scan angle but how many distinguishable directions fit inside it${cite(1)}. A
        beam cannot be pointed more precisely than its own divergence, so the resolution
        is the scan range divided by that divergence — equivalently, the time the sound
        takes to cross the beam multiplied by the frequency range it is driven
        over${cite(1)}.</p>`,
      formulas2: [
        { tex: 'N = \\frac{\\Delta\\theta}{\\theta_{\\text{div}}} = \\tau\\,\\Delta f', caption: 'Resolvable spots: the aperture time τ — how long sound takes to cross the beam — times the RF bandwidth. Around 1.5 µs per mm of beam in TeO₂, so a 5 mm beam and a 40 MHz bandwidth give roughly 300 spots.' },
      ],
      html3: `
        <p>That product is why a deflector wants a wide, well-collimated beam: widening
        it lengthens the aperture time and buys resolution. It is also why resolution and
        speed pull against each other. The device cannot settle faster than sound crosses
        the beam, so the same choice that gives many spots makes each jump slower, and a
        crystal chosen for its slow sound wave is slow in both senses${cite(1)}.</p>
        <p>Two deflectors mounted at right angles steer in two dimensions${cite(1)}. Because
        the beam can be sent to any angle in the range as fast as it can be sent to the
        neighbouring one, an AOD pair can address points in an arbitrary order rather than
        rastering through them — the basis of random-access scanning in multiphoton
        microscopy, where the interesting neurons are visited and the space between them
        is not.</p>
        <h3>What a datasheet reports</h3>
        <p>Diffraction efficiency is typically 50–80%, sometimes near 90%, and lower at
        longer wavelengths${cite(1)}. It is polarisation dependent, and it peaks at the
        centre of the frequency range and falls away toward both ends — which is why it
        should be checked at the edges of the scan and not only in the middle${cite(1)}.
        Some devices compensate by raising the drive power at the extremes, and
        beam-steered designs use a phased array of electrodes to swing the acoustic wave
        direction and hold efficiency across a wider scan${cite(1)}.</p>
        <p>The undiffracted zero order carries whatever was not deflected. It does not
        move with the drive and is normally dumped${cite(1)}.</p>
        <p>One effect is worth knowing because it is invisible: the diffracted beam comes
        away shifted in optical frequency by exactly the drive frequency, since it has
        scattered from a moving grating. For a deflector this is "usually irrelevant"${cite(1)}
        — 80 MHz on a 532 nm beam is a shift of 7.6×10⁻⁵ nm — but it is the same effect
        an AOM is bought for.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The deflector is specified the way you would choose one: by the angles. Set
        the <strong>centre deflection</strong> and, for a scan, the <strong>total scan
        angle</strong> swept around it. The drive frequency behind those angles is left
        implicit — reading θ = λf/v forwards, a scan linear in frequency is linear in
        angle, so the angles are the honest parameterisation and the crystal never has
        to be named.</p>
        <p>The defaults are a real device: 4° of centre deflection and 2° of scan is what
        a TeO₂ slow-shear deflector gives at 532 nm on an 80 MHz drive across a 40 MHz
        bandwidth. The wavelength scaling is kept, referenced to the design wavelength, so
        a beam at twice that wavelength deflects twice as far and a broadband beam fans
        out — which is the chromatic behaviour a real deflector has.</p>
        <p>Four drives are available. <em>Static</em> holds one angle. <em>Triangle</em>
        sweeps and retraces, <em>sawtooth</em> sweeps and flies back, and <em>random
        step</em> addresses one angle per step in an unpredictable order and holds it
        until the next — the random-access mode, rather than a sweep. The scan runs on the
        shared simulation clock at the rate set in kilohertz, so it stays phase-locked to
        pulses and to any other modulator on the bench.</p>
        <p>The scan rate is bounded by the same physics that sets the resolution. The
        inspector reports the <strong>access time</strong> for the aperture in use, taken
        as 1.5&nbsp;µs per millimetre for TeO₂ slow shear, and the rate that implies: a
        20&nbsp;mm aperture takes 30&nbsp;µs to fill and so cannot be re-pointed faster
        than about 33&nbsp;kHz, which is why catalogue random-access cycle rates sit
        between roughly 40 and 170&nbsp;kHz${cite(2)} rather than in the megahertz. Ask for
        more and the readout says the crystal cannot settle that fast.</p>`,
      formulas: [],
      limitations: `<p>The angles are configured, not derived. Nothing here knows a
        crystal, an acoustic velocity, or an RF bandwidth, so a combination set on this
        element need not correspond to any device that could be built — and the ceilings
        allowed are deliberately looser than reality so an illustrative sketch stays
        readable. Real deflectors reach a few degrees at most.</p>
        <p>Diffraction efficiency is a flat user-set fraction across the whole scan. A
        real one peaks at the centre frequency and falls away toward both ends, which is
        the specification that most often decides whether a device is usable, and it is
        polarisation dependent, which is not modelled either. There is no relation
        between drive power and efficiency.</p>
        <p>The optical frequency shift is not applied. It is real, but at 7.6×10⁻⁵ nm for
        80 MHz at 532 nm it is more than a thousand times finer than the finest wavelength
        difference anything in this workbench resolves. The <a href="../aom/">AOM</a> does
        not carry it either, for the same reason.</p>
        <p>Access time is reported but not enforced: the beam jumps instantly between
        angles, with no settling and no transient while the acoustic wave refills the
        aperture. The number of resolvable spots — arguably the figure that decides a real
        deflector's worth — is not computed at all, and neither is the cylindrical lensing
        a fast scan produces when different parts of the beam see different acoustic
        frequencies at once. Multi-tone drive, which addresses several
        angles at once, is not available: one drive, one deflected beam.</p>`,
    },
    related: ['aom', 'aotf', 'galvo', 'slm'],
    citations: [
      { label: '“Acousto-optic Deflectors,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/acousto_optic_deflectors.html' },
      { label: 'Gooch & Housego — Acousto-optic deflectors: product specifications for TeO₂ and fused-silica devices', url: 'https://gandh.com/products/acousto-optics/deflectors' },
    ],
    resources: [
      { label: 'AA Opto-Electronic — High Resolution Deflectors', url: 'https://aaoptoelectronic.com/ao-devices/high-resolution-deflectors/' },
      { label: 'RP Photonics Encyclopedia — Acousto-optic Modulators', url: 'https://www.rp-photonics.com/acousto_optic_modulators.html' },
    ],
  },

  {
    type: 'beamdump',
    summary: "Absorbs any light that reaches it, terminating an unwanted beam.",
    title: 'Beam dump',
    category: 'Beam Block',
    realWorld: {
      html: `
        <p>A beam dump ends a beam. Every optical setup produces light that has done its
        job — the unused port of a beamsplitter, the rejected polarization, the zeroth order
        off a grating, the beam left over when an experiment is realigned — and all of it
        has to stop somewhere deliberate. Left alone it lands on a wall, a colleague, or
        back in the laser.</p>
        <p>Doing that well is harder than it sounds, because "absorbing" light is really
        <em>converting it to heat</em> while reflecting as little as possible. The usual
        design is geometric rather than material: a cone, a wedge, or a stack of angled
        vanes, anodised matte black, arranged so that any light not absorbed on first
        contact reflects <em>deeper into</em> the cavity rather than back out. Several
        bounces at a few per cent reflectivity each leave a negligible fraction escaping.
        The black surface does the absorbing; the geometry catches what the surface
        misses.</p>

        <h3>Why high-power dumps need cooling</h3>
        <p>A dump absorbs essentially the entire beam, so it receives the laser's full
        average power as heat in a small volume. That is a genuine thermal engineering
        problem, and it sets how a dump is built:</p>
        <ul>
          <li>Up to a few watts, a black-anodised aluminium cone with fins radiates and
          convects the heat away passively.</li>
          <li>From tens of watts, passive cooling stops keeping up and the dump needs
          forced air or a substantial heat sink.</li>
          <li>At hundreds of watts and above — industrial and materials-processing lasers —
          dumps are <strong>water-cooled</strong>, with flow interlocks that shut the laser
          down if circulation fails.</li>
        </ul>
        <p>Exceeding a dump's rating is not a small mistake. The anodised layer can burn
        away, destroying the absorption it was providing and releasing particulates;
        absorbing glass can crack from thermal shock; and a dump that starts reflecting is
        worse than no dump at all, because nobody is expecting a beam to come back out of
        it. Ultrafast lasers add a second constraint: a femtosecond pulse train of modest
        <em>average</em> power carries enormous <em>peak</em> intensity, and can ablate an
        absorber that would handle the same average power from a CW source without
        complaint. Dumps are rated for both.</p>`,
      formulas: [
        { tex: 'P_{\\text{abs}} \\approx P_{\\text{in}}', caption: 'The defining property: a dump converts essentially the whole beam to heat, so its thermal load is the full incident power — not a fraction of it.' },
        { tex: 'R_{\\text{eff}} \\approx R^{N}', caption: 'Why the geometry matters more than the coating: N bounces inside the cavity at surface reflectivity R leave only R^N escaping. Four bounces at 5% reflect back about 6 parts per million.' },
      ],
      html2: `
        <h3>Safety practice around beam blocks</h3>
        <p>Beam dumps are the most basic piece of laser safety hardware on a bench, and they
        work only as part of a wider practice:</p>
        <ul>
          <li><strong>Terminate every beam, including the ones you did not plan.</strong>
          An uncoated glass surface reflects about 4% per face at normal incidence, so every
          window, sample, and filter throws off stray beams. Those are what actually reach
          people's eyes; the main beam is usually the one everybody is watching.</li>
          <li><strong>Keep every beam in one horizontal plane, well below seated eye
          level</strong>, and never raise your eyes to that plane. Most accidents happen
          when someone bends down to look at something.</li>
          <li><strong>Remove watches, rings, and badges</strong> before working near an open
          beam. A polished surface at an unlucky angle is an unplanned mirror.</li>
          <li><strong>Wear eyewear matched to both wavelength and optical density.</strong>
          Goggles that block 1064&nbsp;nm may transmit 532&nbsp;nm freely — a real hazard in
          multi-wavelength setups such as a two-colour Raman microscope, where the pump,
          Stokes, and generated signal are all different colours.</li>
          <li><strong>Never look along a beam axis</strong>, even attenuated. Use a viewing
          card, a fluorescent target, or an IR viewer.</li>
          <li><strong>Enclose the beam path</strong> where you can, and use interlocks and
          warning signage where you cannot.</li>
          <li>For <strong>Class 4</strong> lasers, remember that even <em>diffuse</em>
          reflections can be hazardous to eyes and skin, and that the beam is a credible
          ignition source for paper, cloth, and solvents.</li>
        </ul>
        <p>None of this is modelled by a ray tracer, and a sketch that looks tidy on screen
        can still describe a setup that is unsafe to build. Treat a drawing as a plan, not
        a risk assessment.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The dump is drawn as a closed body whose faces are all absorbing, so any ray that
        reaches it from any direction stops there and is removed from the trace. Nothing is
        transmitted, nothing is reflected, and no ray continues past it. The only control is
        the clear aperture, which sets how large a target it presents.</p>
        <p>Its practical use here is the same as on a bench: give the unused ports somewhere
        to end. Put one on the second output of a <a href="../bs/">beamsplitter</a>, on the
        rejected port of a <a href="../pbs/">polarizing beamsplitter</a>, or on an
        unwanted diffraction order from a <a href="../grating/">grating</a>, and the figure
        stops showing a beam wandering off into empty space. It makes a diagram read as a
        deliberate design rather than an unfinished one, and it is what a reviewer of your
        figure will look for.</p>
        <p>Because a dumped ray is removed rather than attenuated, a dump is also a clean
        way to isolate one branch of a setup while you study another — block one arm of an
        interferometer and the remaining path is all that is traced.</p>`,
      limitations: `<p>Absorption is total and perfect: there is no residual reflectivity,
        no wavelength dependence, and no angular limit, whereas a real dump reflects a small
        fraction and does so more at grazing incidence. Nothing thermal is modelled at all —
        no absorbed power, no temperature rise, no damage threshold, and no warning when a
        sketch dumps a kilowatt into a component that could not survive it. The dump's
        rating and its cooling requirement are entirely the designer's responsibility, and
        the section above is the only place this tool addresses them.</p>`,
    },
    related: ['blocker', 'slit', 'bs', 'pbs'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Beam Dumps', url: 'https://www.rp-photonics.com/beam_dumps.html' },
      { label: 'RP Photonics Encyclopedia — Laser Safety', url: 'https://www.rp-photonics.com/laser_safety.html' },
    ],
  },
  {
    type: 'slit',
    summary: "Passes light through an adjustable gap and blocks everything outside it.",
    title: 'Slit',
    category: 'Beam Block',
    realWorld: {
      html: `
        <p>A slit is an aperture: two opaque jaws with a gap between them. Unlike a
        <a href="../beamdump/">beam dump</a>, whose job is to stop a beam entirely, a slit
        stops only part of one — it passes the light within its gap and absorbs everything
        outside it. That makes it a shaping and selecting element, though the light it
        rejects still has to be absorbed, and at high power the jaws face the same thermal
        problem a dump does.</p>
        <p>Slits do two quite different jobs depending on where they sit. In a plane where
        the beam is <em>spatially</em> spread out, a slit trims the beam's cross-section —
        cutting off a tail, defining a sheet of light, or setting the illuminated strip in a
        line-scan system. In a plane where wavelengths have been spread out by a
        <a href="../grating/">grating</a> or <a href="../prism/">prism</a>, exactly the same
        component becomes a <em>wavelength</em> selector: it passes a band and rejects the
        rest. A monochromator is, in essence, a dispersing element with a slit at each end,
        and the slit width sets the spectral resolution directly.</p>
        <p>There is a limit to how far this can be pushed. Narrowing a slit does not narrow
        the transmitted beam indefinitely, because diffraction sets in: the narrower the
        aperture, the more the light spreads after it.</p>`,
      formulas: [
        { tex: '\\theta \\approx \\frac{\\lambda}{a}', caption: 'Diffraction spreading after a slit of width a — the angular half-width of the central lobe. Below roughly a millimetre for visible light, closing the slit further makes the far-field beam wider, not narrower.' },
        { tex: '\\Delta\\lambda \\approx \\frac{a}{f}\\,\\frac{d\\lambda}{d\\theta}', caption: 'Spectral bandwidth passed by a slit of width a at the focal plane of a spectrograph of focal length f — the slit width and the dispersion together set the resolution.' },
      ],
      html2: `
        <p>Because a slit rejects most of the light reaching it, it is a lossy component by
        design, and in a spectrograph the trade-off is explicit: a narrower slit buys
        resolution at the cost of signal. Choosing the width is choosing where on that curve
        to sit.</p>
        <p>The rejected light does not vanish. On a low-power source it simply warms the
        jaws; on a high-power one the jaws need the same treatment as a beam dump — an
        absorbing surface that can shed heat, and at high enough power, active cooling. A
        pair of thin blackened blades that works at milliwatts will not survive tens of
        watts.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The slit is drawn as two absorbing jaws with a gap between them, and it is traced
        exactly that way: rays passing through the gap continue completely unchanged, and
        rays striking either jaw are absorbed and removed. Two controls set it — the
        <strong>gap</strong>, and the overall optic size that fixes how far the jaws
        extend.</p>
        <p>The useful consequence is that a slit here is a genuine spatial filter. Send a
        wide beam at one and only the central portion survives, so you can define a beam
        width mid-path, clip the wings off a diverging beam, or take one branch of a fan and
        discard the rest. Place one after a <a href="../grating/">grating</a> or a
        <a href="../prism/">prism</a> and it becomes a wavelength selector, because the
        colours have been separated in space by then and the slit is choosing among
        positions.</p>
        <p>The purple canvas knob adjusts the gap directly, which makes the selection easy
        to explore: widen it until the branch you want passes, then narrow it until only
        that branch does.</p>`,
      limitations: `<p><strong>Diffraction is not modelled</strong>, and for a slit that is
        the significant omission: narrowing the gap here simply passes a narrower bundle of
        rays, whereas a real slit below about a millimetre starts spreading the light it
        transmits, and a very narrow one produces a broad diffraction pattern rather than a
        thin beam. Nothing in this element will ever show that reversal. Transmission
        through the gap is also perfect and edge effects are absent — no partial
        transmission at the jaw edges, no scattering off them, and no wavelength dependence.
        As with the beam dump, the absorbed light produces no heat and carries no damage
        threshold, so a sketch will happily throw arbitrary power at a pair of thin
        blades.</p>`,
    },
    related: ['beamdump', 'blocker', 'grating', 'prism'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Monochromators', url: 'https://www.rp-photonics.com/monochromators.html' },
      { label: 'RP Photonics Encyclopedia — Diffraction', url: 'https://www.rp-photonics.com/diffraction.html' },
    ],
  },
  {
    type: 'blocker',
    summary: "Stops rays inside an adjustable rectangular region while remaining hidden in exported figures, for controlling beam endpoints without adding visible hardware.",
    title: 'Invisible blocker',
    category: 'Beam Block',
    realWorld: {
      html: `
        <p>This element has no laboratory counterpart. It is a figure-making tool: a region
        that absorbs any ray entering it, drawn on the canvas while you work and then
        <strong>omitted from exported figures</strong>.</p>
        <p>The need it answers is a real one, though. A ray tracer follows every branch it
        generates, including ones that are physically correct but irrelevant to the point a
        figure is making — a weak back-reflection wandering across the frame, a stray
        diffraction order, the ghost from a beamsplitter's second surface. On a bench you
        would put a card in the way and forget about it. The equivalent here is a blocker:
        it takes the unwanted branch out of the trace without adding a component to the
        drawing that a reader would have to interpret.</p>
        <p>The honest framing is that this is a <em>presentation</em> control, not physics.
        If a stray beam exists in your setup it exists in reality too, and hiding it from a
        figure is a choice about what the figure is for. Use it to remove distractions from
        a teaching diagram; do not use it to make a setup look cleaner than it is, and never
        use it to hide a beam that would need terminating in the real build — see the
        safety notes on the <a href="../beamdump/">beam dump</a> page.</p>`,
      formulas: [],
    },
    inOpticalSetup: {
      html: `
        <p>The blocker is a rectangle whose faces all absorb. Any ray reaching it stops
        there, exactly as with a <a href="../beamdump/">beam dump</a> — the difference is
        purely in the drawing. It carries <code>hideInExport</code>, so it is visible on the
        canvas while you compose and absent from SVG and PNG exports. In the exported
        figure the blocked beam simply ends, with nothing to explain why.</p>
        <p>Two controls set its width and height, and the blue handles resize it on the
        canvas, so it can be shaped to catch exactly the branch you want and nothing
        else.</p>
        <p>Its bounds are still counted when a figure is fitted for export, so a blocker
        parked far from the setup will pad the exported crop with empty space even though it
        is not drawn. Keep it close to the beam it is catching, or use a
        <a href="../figureframe/">figure frame</a> to define the crop explicitly.</p>`,
      limitations: `<p>Absorption is perfect and total, like the beam dump's. The single
        thing to understand about this element is that it changes what a figure
        <em>shows</em>, not what the setup <em>is</em>: the trace it removes was a real
        branch of the light, and its absence from the exported drawing is your editorial
        decision rather than a physical result. A reader of the figure has no way to tell a
        blocker was used.</p>`,
    },
    related: ['beamdump', 'slit', 'figureframe'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Beam Dumps', url: 'https://www.rp-photonics.com/beam_dumps.html' },
    ],
  },
  {
    type: 'slm',
    summary: "Reflects light through configurable lens-array, grating, steering, and speckle functions, offering a qualitative model of spatial wavefront shaping and beam routing.",
    title: 'Spatial light modulator',
    category: 'Wavefront Shaping',
    realWorld: {
      html: `
        <p>A spatial light modulator is a programmable optic. Instead of grinding a surface
        into a fixed shape, it imposes a phase pattern that software can change frame by
        frame — so one device can act as a lens, a grating, a corrector for aberrations it
        measures on the fly, or a hologram that paints an arbitrary intensity pattern in a
        distant plane.</p>

        <h3>How liquid crystals do it</h3>
        <p>The working substance is a <strong>nematic liquid crystal</strong>: rod-shaped
        molecules that share a common orientation — the <em>director</em> — while remaining
        free to move past one another like a liquid. That orientational order without
        positional order is what makes the phase useful. Aligned rods are optically
        <strong>birefringent</strong>: light polarized along the director sees the
        extraordinary index <span class="w">n<sub>e</sub></span>, light polarized across it
        sees the ordinary index <span class="w">n<sub>o</sub></span>, and the difference is
        large — around 0.1 to 0.2, roughly ten times that of a quartz
        <a href="../hwp/">waveplate</a>.</p>
        <p>Applying a voltage across a pixel tilts the director toward the field. The index
        seen by light polarized along the original director slides continuously from
        <span class="w">n<sub>e</sub></span> toward <span class="w">n<sub>o</sub></span>, so
        the optical path through that pixel — and therefore the phase of the light leaving
        it — becomes a smooth function of the applied voltage:</p>`,
      formulas: [
        { tex: '\\Gamma(V) = \\frac{2\\pi\\,\\Delta n(V)\\,d}{\\lambda}', caption: 'Phase retardance of one pixel: the voltage-dependent index difference times the liquid-crystal layer thickness. This is the same expression as a waveplate, with Δn now under electrical control.' },
        { tex: '\\Gamma_{\\text{LCOS}} = 2 \\times \\frac{2\\pi\\,\\Delta n(V)\\,d}{\\lambda}', caption: 'A reflective device doubles it: light crosses the layer on the way in and again on the way out, so half the thickness achieves a full 2π stroke.' },
      ],
      html2: `
        <p>Nearly all phase-only modulators are <strong>LCOS</strong> — liquid crystal on
        silicon. A CMOS backplane addresses each pixel and carries a mirror beneath it, with
        the liquid-crystal layer above; light enters, reflects off the pixel mirror, and
        leaves having crossed the modulating layer twice. Pixels are a few micrometres
        across, the phase is quantised to 8 bits, and the device is calibrated so that its
        full drive range corresponds to exactly 2π at one design wavelength.</p>
        <p>Two consequences follow from the physics and are worth knowing before you design
        around one. First, <strong>the input must be linearly polarized along the
        director</strong>: only that component is modulated, so light in the orthogonal
        state passes through unchanged and dilutes the pattern. Every SLM setup therefore
        has a <a href="../polarizer/">polarizer</a> in front of it. Second, liquid crystals
        are <strong>slow</strong> — reorientation takes milliseconds, so refresh rates are
        tens of hertz, not the megahertz an acousto-optic device reaches.</p>

        <h3>The zero-order problem</h3>
        <p>An SLM never modulates all the light that lands on it, and the unmodulated
        fraction leaves along the direction of a plain mirror — the specular, or
        <strong>zeroth-order</strong>, beam. It sits on the optical axis, undiffracted,
        while the pattern you asked for is formed around it. Several causes contribute:</p>
        <ul>
          <li><strong>Fill factor below 100%.</strong> The gaps between pixels, and the
          circuitry at their edges, are not modulated. That light reflects with no phase
          structure at all.</li>
          <li><strong>Front-surface reflection</strong> from the protective cover glass,
          which never reaches the liquid crystal.</li>
          <li><strong>Incomplete 2π stroke.</strong> If the calibration is off, or the
          device is used away from its design wavelength, the phase never wraps cleanly and
          a residual unmodulated component survives.</li>
          <li><strong>Phase quantisation and flicker</strong> from the digital drive
          scheme.</li>
        </ul>
        <p>Together these typically leave a few per cent up to about ten per cent of the
        incident power in the zeroth order — which, concentrated in a single undiffracted
        spot, is frequently the <em>brightest</em> feature in the output plane. In
        holographic optical tweezers it is a trap nobody asked for; in a
        <a href="../objective/">microscope</a> it is a bright spot at the centre of the
        field; at high power it can damage a sample outright.</p>
        <p>The standard remedy is to steer the useful light away from it. Adding a linear
        phase ramp — a blazed grating — to the displayed hologram deflects the whole pattern
        off-axis, leaving the zeroth order behind on the axis where it can be removed with a
        <a href="../beamdump/">beam block</a> at an intermediate focus. Careful
        per-wavelength calibration of the 2π lookup table reduces the residue at the source,
        and slightly tilting the device separates the cover-glass reflection from the
        modulated beam.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The SLM is <strong>reflective</strong> by default, matching an LCOS device, with
        a <strong>Transmissive</strong> toggle for the less common transmissive kind. Its
        active size sets how much of a beam it intercepts, and the blue handle resizes it on
        the canvas.</p>
        <p>What it does to light is set by a stack of <strong>optical function</strong>
        layers, applied in order — up to four:</p>
        <ul>
          <li><strong>Lens array</strong> — divides the aperture into lenslets of a chosen
          count and focal length, so one beam becomes several focused spots. Each lenslet is
          tracked separately, so beams do not blend between them.</li>
          <li><strong>Grating</strong> — a programmable diffraction grating with a chosen
          line density and list of orders, which is how a real SLM steers and splits.</li>
          <li><strong>Beam steer</strong> — a plain angular deflection, the simplest thing a
          phase ramp does.</li>
          <li><strong>Speckle / diffuser</strong> — scatters into a cone, standing in for a
          random phase pattern.</li>
        </ul>

        <h3>The zeroth order, on a toggle</h3>
        <p>Because the undiffracted beam is a real and often dominant feature of any SLM
        setup, it is available here rather than quietly ignored — but it is
        <strong>off by default</strong>, so a teaching diagram is not cluttered by a stray
        beam nobody asked about.</p>
        <p>Turn on <strong>0th-order reflection</strong> and set the fraction (0.1, ten per
        cent, by default — a realistic figure for a good device) and the element splits its
        output: that fraction leaves along the plain specular direction, exactly where a
        mirror would send it, while the patterned light carries the rest. With a grating
        layer on a device at 45°, you can watch the two separate — the diffracted beam
        steered by the pattern, the zeroth order going straight on, and the balance between
        them shifting as you change the fraction.</p>
        <p>The toggle correctly does nothing on an unpatterned SLM. With no layers
        configured the device is simply a mirror, and there is no diffracted order for a
        "zeroth" to be measured against.</p>
        <p>This makes the standard mitigation something you can actually draw: add a grating
        layer to steer the useful light off-axis, then put a <a href="../beamdump/">beam
        dump</a> in the path of the zeroth order and terminate it.</p>`,
      limitations: `<p>No phase map is computed. The layers are geometric ray operations
        chosen to stand in for what a hologram does, not a diffraction calculation over a
        pixel array — so there is no pixel pitch, no fill factor, no 8-bit quantisation, no
        2π stroke, and no wavelength dependence of Δn. The zeroth-order fraction is a number
        you set, not one derived from the fill factor and calibration that actually cause it.
        The polarization requirement is not enforced either: a real device modulates only
        the component along its director, whereas this one acts on any input state, so a
        sketch will not warn you about the missing polarizer. Grating orders share the light
        evenly rather than following a blaze, and the millisecond response and frame rate of
        a real liquid crystal are not represented at all — the pattern here changes
        instantly.</p>`,
    },
    related: ['dmd', 'dm', 'polarizer', 'grating', 'beamdump'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spatial Light Modulators', url: 'https://www.rp-photonics.com/spatial_light_modulators.html' },
      { label: 'RP Photonics Encyclopedia — Liquid Crystal Modulators', url: 'https://www.rp-photonics.com/liquid_crystal_modulators.html' },
    ],
  },
  {
    type: 'metasurface',
    summary: "Transmits light through a patterned layer with lens-array, grating, steering, or speckle functions, representing a fixed optical pattern with optional zero-order light.",
    title: 'Metasurface',
    category: 'Wavefront Shaping',
    realWorld: {
      html: `
        <p>A metasurface is a flat optic that works by pattern rather than by shape.
        Instead of bending light with a curved glass surface, it carries an array of
        <strong>meta-atoms</strong> — pillars, fins, or slots smaller than the wavelength —
        each imposing its own local phase delay on the light passing through. Choose the
        phase at every point across the aperture and you choose what the surface does.</p>
        <p>Because the structures are subwavelength, they do not diffract individually; the
        surface behaves as a continuous phase profile <span class="w">Φ(x)</span>. What
        steers the light is the <em>gradient</em> of that profile, which generalises
        Snell's law: a phase that varies along the surface adds momentum to the transmitted
        beam.</p>`,
      formulas: [
        { tex: 'n_t\\sin\\theta_t - n_i\\sin\\theta_i = \\frac{\\lambda_0}{2\\pi}\\frac{d\\Phi}{dx}', caption: "The generalised Snell's law. With no phase gradient this collapses to ordinary refraction; a constant gradient deflects the beam, and a position-dependent one focuses, splits, or scatters it." },
        { tex: '\\Phi(r) = -\\frac{2\\pi}{\\lambda_0}\\left(\\sqrt{f^2+r^2}-f\\right)', caption: 'The particular profile that focuses. A metasurface carrying this one is a <a href="../metalens/">metalens</a> — the same device, given a lens\\u2019s job.' },
      ],
      html2: `
        <p>What makes the idea powerful is that the profile is arbitrary. The same
        fabrication process yields a lens, a blazed grating, a beam splitter, a vortex
        plate carrying orbital angular momentum, a polarisation-selective element that
        does different things to each state, or a hologram — decided entirely by the
        pattern. And because the whole optic is a film a fraction of a micrometre thick on
        a carrier, it replaces components that would otherwise be centimetres of glass,
        which is why metasurfaces are pursued for phone cameras, endoscopes, AR displays,
        and satellite instruments.</p>
        <p>The costs are real. Efficiency is finite, so some light leaves undiffracted in
        the <strong>zeroth order</strong> along with scatter and reflection. Most designs
        are strongly chromatic, since the phase is set for one wavelength and every other
        colour sees the wrong profile. Many are polarisation-sensitive by construction.
        And the pattern is <strong>fixed at fabrication</strong> — which is the sharp
        distinction from an <a href="../slm/">SLM</a>, whose liquid crystal lets the same
        aperture display a new profile thousands of times a second. A metasurface trades
        that programmability for being thin, passive, fast at the speed of light, and
        needing no drive electronics.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The metasurface is drawn as what it is: a patterned layer on a thin transparent
        carrier. It is <strong>transmissive by default</strong>, since that is how these
        optics are almost always used, with a toggle for the reflective case.</p>
        <p>It shares its phase engine with the <a href="../slm/">SLM</a> — deliberately,
        because a phase profile does the same thing to a ray whether liquid crystal or
        etched silicon put it there. The difference between the two elements is what they
        represent, not what the light does. So the same stack of <strong>optical
        functions</strong> applies, up to four, in order:</p>
        <ul>
          <li><strong>Lens array</strong> — divides the aperture into lenslets, the
          multi-focus profile a metasurface array carries.</li>
          <li><strong>Grating</strong> — a fixed blazed deflector with chosen line density
          and orders. Verified against the grating equation: 600 lines/mm at 532&nbsp;nm
          sends the first order to 18.61°, exactly arcsin(λ/d).</li>
          <li><strong>Beam steer</strong> — the constant phase gradient of the generalised
          Snell's law above, the simplest metasurface there is.</li>
          <li><strong>Speckle / diffuser</strong> — a randomised profile.</li>
        </ul>
        <p>Layers compose in sequence, so a steer of 5° followed by a 600&nbsp;lines/mm
        grating puts the output at 23.98° — the two sines adding, as they should.</p>
        <p>The <strong>undiffracted 0th order</strong> toggle models finite efficiency:
        turn it on and the chosen fraction leaves along the original path while the
        patterned light carries the rest, so a design can be drawn with its leakage and a
        <a href="../beamdump/">beam dump</a> put where the waste goes. It is off by
        default so a teaching figure stays clean.</p>
        <p>For the specific case of a focusing metasurface with a wavelength-dependent
        focal length, use the <a href="../metalens/">metalens</a> instead — it models the
        diffractive <span class="w">f(λ) = f₀λ₀/λ</span> scaling that this element's
        geometric layers do not.</p>`,
      limitations: `<p>No phase map is computed and no field is propagated. The layers are
        geometric ray operations standing in for what a profile does, so there are no
        meta-atoms, no subwavelength geometry, no fill factor, and no diffraction
        calculation — an aperture that would be far too small to work in reality traces
        exactly like a large one. The steering here is also achromatic where a real
        metasurface is strongly chromatic: only the grating layer disperses, through the
        grating equation, while a steer or lens-array layer treats every wavelength alike.
        Polarisation is untouched, though polarisation sensitivity is a defining property
        of many real designs, and the zeroth-order fraction is a number you set rather
        than one derived from the structure. Efficiency, scatter, substrate reflections,
        and fabrication tolerance are all absent.</p>`,
    },
    related: ['slm', 'metalens', 'dmd', 'grating', 'beamdump'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Metasurfaces', url: 'https://www.rp-photonics.com/metasurfaces.html' },
      { label: 'RP Photonics Encyclopedia — Diffractive Optics', url: 'https://www.rp-photonics.com/diffractive_optics.html' },
    ],
  },
  {
    type: 'dmd',
    summary: "Routes light through a configurable binary micromirror pattern into ON and optional OFF orders, for exploring spatial switching and reflected beam selection.",
    title: 'Digital micromirror device',
    category: 'Wavefront Shaping',
    realWorld: {
      html: `
        <p>A DMD is an array of hundreds of thousands of aluminium mirrors, each a few
        micrometres across, sitting on a CMOS memory cell. Every mirror has exactly two
        stable positions — tilted one way or the other about its diagonal, typically by
        <strong>±12°</strong> — and is held there electrostatically against mechanical
        landing posts. Writing a bit to the cell underneath flips it.</p>
        <p>That makes the device fundamentally different from a
        <a href="../slm/">liquid-crystal SLM</a>. An SLM is <em>analogue</em> and works on
        <em>phase</em>: it retards light and can therefore redirect it. A DMD is
        <em>binary</em> and works on <em>amplitude</em>: each mirror either sends its light
        toward the target or throws it away. There is no in-between position.</p>
        <p>Because a mirror tilted by θ deflects a beam by 2θ, the two states send light in
        directions separated by four times the tilt angle:</p>`,
      formulas: [
        { tex: '\\delta = 2\\theta', caption: 'A mirror tilted by θ deflects the reflected beam by 2θ — the reason a small mechanical tilt buys a large optical separation.' },
        { tex: '\\Delta = 4\\theta', caption: 'Angle between the ON and OFF beams, since the two mirror states tilt opposite ways. At the standard ±12° that is 48°, which is why a DLP projection lens sits well off the illumination axis.' },
        { tex: 'd\\sin\\theta_m = m\\lambda', caption: 'The mirror array is periodic, so it is also a grating. At roughly 7.6 µm pitch this matters as soon as the illumination is coherent.' },
      ],
      html2: `
        <h3>Grey levels out of a binary device</h3>
        <p>If each mirror is only ever fully on or fully off, brightness has to come from
        somewhere else — and it comes from <strong>time</strong>. The mirror is switched on
        and off thousands of times per frame, and the fraction of the frame it spends in the
        ON state sets the perceived brightness. The eye, or any detector slower than the
        switching, integrates the result. Pulse-width modulation in space's place.</p>
        <p>This is why DMDs are <em>fast</em>. A micromirror flips in microseconds, giving
        binary frame rates in the tens of kilohertz — three or four orders of magnitude
        quicker than liquid crystal, which has to physically reorient. It also explains the
        colour-fringing "rainbow effect" some people see in single-chip DLP projectors,
        where red, green and blue are displayed sequentially rather than together.</p>

        <h3>What it is good and bad at</h3>
        <p>Being a mirror rather than a birefringent layer, a DMD is
        <strong>polarization-insensitive</strong> and <strong>broadband</strong> — aluminium
        reflects from the ultraviolet well into the infrared, so one device works at any
        wavelength. It has a high fill factor, around 92%, and tolerates far more optical
        power than liquid crystal. Those properties took it well beyond projectors: maskless
        photolithography, structured-illumination microscopy, hyperspectral imaging,
        single-pixel and compressive-sensing cameras, and patterned optogenetic
        stimulation.</p>
        <p>The cost is efficiency. Because it works by discarding light rather than
        redirecting it, everything in the OFF state is simply thrown away — at 50% duty you
        lose half the beam, and that light has to be caught by a
        <a href="../beamdump/">beam dump</a>, which at high power needs to be a real cooled
        one. A phase SLM steering the same light into the pattern wastes almost none of it.
        The periodicity is the other complication: with coherent illumination the array
        behaves as a blazed grating and splits the beam into diffraction orders, so a
        laser-illuminated DMD needs its geometry chosen so that the wanted order and the
        blaze direction coincide.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The device is traced as a binary mirror array. Rays are sorted into ON and OFF
        by where they land, and each state reflects into its own direction — the ON beam
        deflected one way from the specular direction, the OFF beam the other:</p>
        <ul>
          <li><strong>Micromirror tilt</strong> sets the deflection. The ON and OFF beams
          emerge separated by exactly four times this angle, so the default 12° puts 48°
          between them, matching a real device.</li>
          <li><strong>Pattern pitch</strong> and <strong>ON fraction</strong> define the
          pattern itself as periodic stripes across the aperture — the fraction of each
          period whose mirrors are ON.</li>
          <li><strong>Show OFF order</strong> decides whether the discarded beam is drawn.</li>
        </ul>
        <p>That last toggle is worth understanding. It is <strong>off by default</strong>,
        so the rejected light simply stops at the device — which is what a setup with a
        properly dumped OFF path looks like, and keeps a teaching figure uncluttered. Turn
        it on and the OFF beam is traced to wherever it actually goes, which is the honest
        picture while you are designing: you can see the 48° separation, confirm nothing
        downstream is sitting in that path, and put a <a href="../beamdump/">beam dump</a>
        there to terminate it.</p>
        <p>Sweeping the tilt is the quickest way to see the geometry that makes DLP work.
        At 6° the two beams leave 24° apart and are awkward to separate; at 20° they are
        80° apart and trivially separable, but the device would be harder to build. The
        real ±12° is the compromise.</p>`,
      limitations: `<p><strong>Diffraction is not modelled</strong>, and for a DMD that is
        the significant omission: a real array is periodic at roughly 7.6&nbsp;µm and acts
        as a blazed grating, so coherent illumination produces a set of diffraction orders
        that a laser-based design has to be built around. Here reflection is purely
        geometric and a single beam produces a single ON beam. The pattern is also
        periodic stripes measured in millimetres of canvas rather than an addressable array
        of micromirrors, so it cannot display an image, and there is no time dimension —
        no pulse-width modulation, no grey levels, no switching time, and no colour
        sequencing. Fill-factor loss, aluminium reflectivity, absorption, and the damage
        threshold are all absent, so the ON and OFF beams together carry the full incident
        power.</p>`,
    },
    related: ['slm', 'dm', 'beamdump', 'grating'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spatial Light Modulators', url: 'https://www.rp-photonics.com/spatial_light_modulators.html' },
      { label: 'Texas Instruments — DLP Technology', url: 'https://www.ti.com/dlp-chip/overview.html' },
    ],
  },
  {
    type: 'dm',
    summary: "Reflects light with adjustable tip, tilt, and paraxial defocus, providing a simple model for steering a beam and changing its wavefront curvature.",
    title: 'Deformable mirror',
    category: 'Wavefront Shaping',
    realWorld: {
      html: `
        <p>A deformable mirror corrects a wavefront by changing its own shape. Light does
        not always arrive with the flat, well-behaved wavefront that optical design assumes:
        the atmosphere scrambles starlight, the eye's own cornea and lens distort a view of
        the retina, and tissue aberrates a focus long before a microscope reaches the depth
        it was built for. In every case the instrument is fine and the wavefront is not, so
        the fix is to add the <em>conjugate</em> of the distortion and cancel it.</p>
        <p>The device is a thin reflective faceplate — a metallised membrane or a polished
        silicon layer — sitting on an array of actuators that push and pull it. Piezoelectric
        stacks, electrostatic pads, voice coils, and MEMS all appear, but the principle is
        the same: drive each actuator and the surface bends locally.</p>
        <p>Reflection is what makes the mechanics easy. Displacing the surface by
        <span class="w">h</span> shortens or lengthens the path twice, once on the way in
        and once on the way out, so a very small movement buys a large optical
        correction:</p>`,
      formulas: [
        { tex: '\\text{OPD} = 2h', caption: 'Optical path difference from a surface displacement h. A quarter-wavelength of mechanical stroke produces half a wavelength of optical correction — which is why deformable mirrors move by micrometres, not millimetres.' },
        { tex: 'S \\approx \\exp\\!\\left[-\\left(\\frac{2\\pi\\sigma}{\\lambda}\\right)^{2}\\right]', caption: 'Maréchal approximation for Strehl ratio from residual wavefront error σ. Getting σ down to about λ/14 gives S ≈ 0.8 — the usual definition of "diffraction limited", and the target a correction loop aims at.' },
        { tex: '\\delta = 2\\theta', caption: 'Tilting a mirror by θ deflects the beam by 2θ. Worth remembering when reading this element’s controls — see below.' },
      ],
      html2: `
        <h3>Working in a loop</h3>
        <p>A deformable mirror is almost never set by hand. It runs closed-loop with a
        wavefront sensor — usually a Shack–Hartmann, a lenslet array whose spot
        displacements measure local wavefront slope. The measured wavefront is decomposed
        into <strong>Zernike modes</strong> — tip, tilt, defocus, astigmatism, coma,
        spherical aberration, and higher — the actuator commands that best cancel them are
        computed, and the cycle repeats at hundreds or thousands of hertz, fast enough to
        keep up with atmospheric turbulence.</p>
        <p>The low-order modes carry most of the power. Tip and tilt alone account for the
        largest share of atmospheric distortion, so big telescopes often split the job: a
        small, fast tip–tilt mirror handles the bulk motion while the deformable mirror,
        with hundreds or thousands of actuators, takes the higher orders. How well the
        higher orders can be corrected is set by actuator count and spacing — a mirror
        cannot reproduce structure finer than its actuator pitch, and the residue left over
        is called fitting error.</p>
        <p>Designs trade smoothness against independence. A <strong>continuous
        facesheet</strong> gives a smooth surface but neighbouring actuators pull on each
        other, so each has an influence function rather than acting alone. A
        <strong>segmented</strong> mirror gives independent control at the price of gaps
        between segments, which diffract. <strong>MEMS</strong> devices are compact and
        cheap with limited stroke; <strong>bimorph</strong> and <strong>voice-coil</strong>
        mirrors offer large stroke with fewer actuators.</p>
        <p>The applications are wherever a wavefront arrives spoiled: ground-based astronomy,
        adaptive-optics retinal imaging, deep-tissue and two-photon microscopy, laser beam
        shaping, and free-space optical communication.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>This element models the two lowest-order corrections a deformable mirror makes —
        the ones that dominate real aberration budgets — as a mirror with an adjustable
        curvature and an adjustable deflection. Three controls:</p>
        <ul>
          <li><strong>Aperture</strong>, the size of the reflective face; the blue handle
          resizes it.</li>
          <li><strong>Defocus focal length</strong>, which curves the surface. Positive
          values make it concave: light reflects converging, and the focus lands that many
          millimetres in front of the mirror — set 100&nbsp;mm and the beam crosses the axis
          100&nbsp;mm away, set 200&nbsp;mm and it crosses at 200. Negative values make it
          convex, so the return beam diverges from a virtual focus behind the surface.
          Leave it at zero for a flat mirror.</li>
          <li><strong>Tip / tilt</strong>, on the purple knob, which steers the reflected
          beam.</li>
        </ul>
        <p>Pair one with a <a href="../detector/">wavefront detector</a> and the correction
        becomes measurable rather than merely drawn: a flat mirror returns a collimated
        beam, a positive focal length returns a converging one, and a negative focal length
        a diverging one, with the detector naming the state and reporting the cone
        angle.</p>

        <h3>One convention to know</h3>
        <p>The <strong>Tip / tilt</strong> control applies its angle directly to the
        outgoing beam: set 5° and the reflected beam leaves 5° away from where it would have
        gone. That is the <em>beam deviation</em>, not the mechanical tilt of the surface —
        a real mirror tilted by 5° would deflect the beam by 10°. Rotating the whole element
        on the canvas does behave physically, giving the usual factor of two, so the two
        routes to a tilt are not equivalent. If you are reasoning about actuator stroke,
        halve the number.</p>`,
      limitations: `<p>Only <strong>tip, tilt, and defocus</strong> are modelled — the
        lowest Zernike orders. There is no astigmatism, coma, spherical aberration, or
        arbitrary surface shape, which is awkward given that correcting exactly those higher
        orders is the reason deformable mirrors exist; this element captures what they do
        first, not what makes them special. Nothing represents the mechanism either: no
        actuators, no actuator count or pitch, no influence functions or inter-actuator
        coupling, no stroke limit, and therefore no fitting error. The surface is perfectly
        smooth, so segment gaps and print-through never diffract, and there is no temporal
        response — the shape changes instantly rather than over the milliseconds a real
        mirror needs. Nothing closes the loop: there is no sensor driving the correction, so
        the shape is one you set by hand rather than one the system finds.</p>`,
    },
    related: ['slm', 'dmd', 'cmirror', 'detector'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Adaptive Optics', url: 'https://www.rp-photonics.com/adaptive_optics.html' },
      { label: 'RP Photonics Encyclopedia — Deformable Mirrors', url: 'https://www.rp-photonics.com/deformable_mirrors.html' },
    ],
  },
  {
    type: 'aotf',
    summary: "Selects spectral lines from incoming light, either simultaneously or sequentially, and routes the remaining spectrum toward a separately configurable deflected output.",
    title: 'Acousto-optic tunable filter',
    category: 'Modulators',
    realWorld: {
      html: `
        <p>An AOTF selects colours electronically. Sound travelling through a crystal
        compresses and rarefies it, and since the refractive index follows density, an
        acoustic wave is a moving index grating that light can diffract from. That much it
        shares with an <a href="../aom/">acousto-optic modulator</a>. The difference — and
        the whole point of the device — is that an AOTF arranges the interaction so only
        <em>one wavelength at a time</em> can diffract from a given tone.</p>
        <p>It does this in a <strong>birefringent</strong> crystal, usually tellurium
        dioxide, in a geometry where the diffracted light emerges in the orthogonal
        polarization state. Because the two states have different refractive indices, the
        momentum-matching condition between the optical and acoustic waves is satisfied at
        only one optical wavelength per acoustic frequency. An AOM diffracts whatever you
        send it; an AOTF picks a line out of it.</p>
        <p>Change the RF drive frequency and you change the line. That is the tuning
        mechanism, and it is purely electronic — no filter wheel to rotate, no grating to
        turn. The RF <em>power</em> sets the diffraction efficiency, so the same device
        controls how much of that line gets through.</p>`,
      formulas: [
        { tex: '\\tau \\approx \\frac{D}{v_{a}}', caption: 'Switching time is the acoustic transit across the beam. In TeO₂ the shear wave travels around 650 m/s, so a 1 mm beam switches in roughly 1.5 µs — against the tens of milliseconds a filter wheel needs.' },
        { tex: 'P_{\\text{line}} \\approx P_{\\text{in}}\\,\\frac{\\Delta\\lambda}{\\Delta\\lambda_{\\text{source}}}\\,\\eta', caption: 'What a narrow selection actually costs: picking 2 nm out of a 280 nm supercontinuum keeps well under 1% of the power, however efficient the diffraction is.' },
      ],
      html2: `
        <h3>Multiplexed and sequential drive</h3>
        <p>The property that makes AOTFs indispensable is that the crystal does not have to
        be driven with one tone. Apply <strong>several RF frequencies simultaneously</strong>
        and each selects its own wavelength, with its own amplitude setting that line's
        intensity independently. That is <strong>multiplexing</strong>: every selected line
        is present in the output at the same time. One small crystal thereby replaces a rack
        of shutters, filters, and attenuators — which is why the laser combiner in a confocal
        or multiphoton microscope is almost always an AOTF.</p>
        <p>Driving one tone at a time instead, stepping from line to line, is
        <strong>sequential</strong> operation. Only one wavelength is present at any instant.
        Because switching takes microseconds, the sequence can be faster than a pixel dwell,
        so a scan can step excitation wavelengths line by line or even pixel by pixel and
        build a separate image per colour — which is exactly what multiplexed drive cannot
        do, since there every colour arrives at once and the detector cannot tell them
        apart.</p>
        <p>Typical passbands are one to a few nanometres — narrow enough to isolate one
        laser line from its neighbour. The light that is not selected is not absorbed; it
        simply fails to diffract and continues on, which means a real installation always
        has somewhere for it to go, usually a <a href="../beamdump/">beam dump</a>.</p>
        <p>Beyond microscopy, AOTFs appear in hyperspectral and multispectral imaging, Raman
        instruments, fluorescence spectroscopy, and space-borne instruments where a filter
        wheel's mass and mechanism are unwelcome.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The element is built around a list of <strong>selected lines</strong>, one per RF
        tone, in the same spirit as the <a href="../slm/">SLM's</a> stacked functions. A
        fresh AOTF has a single line; press <em>Add line</em> to stack more, up to sixteen.
        Each line carries its own wavelength and efficiency, so a weak line and a strong one
        can be selected together, while the passband is a property of the device and is
        shared by all of them — as it is in a real crystal, where the resolution follows
        from the interaction length rather than from which tone is applied.</p>
        <p>That passband is a sinc², the phase-matching response of the acousto-optic
        interaction itself. The width set in the inspector is its full width at half
        maximum; either side of the central lobe it passes through true zeros, with
        sidelobes at 4.7% and 1.7% of the peak between them. Those sidelobes are the
        device's real rejection floor: a line sitting in the first one still gets a few
        percent through, which no rectangular passband would ever show.</p>

        <h3>Where the light goes</h3>
        <p>The selected lines leave along the <strong>incoming axis</strong>, so the
        selection stays on the optical axis and the rest of a setup can be built downstream
        of it in a straight line. Everything not selected — the beam
        <strong>depleted</strong> of those lines — is deflected to an angle you choose.</p>
        <p>That depleted beam is <strong>hidden by default</strong>, because in a working
        instrument it goes straight into a dump and drawing it only clutters the figure.
        Turn on <em>Show depleted beam</em> while designing and it is traced to wherever it
        actually goes, so you can confirm nothing downstream is sitting in its path and put
        a <a href="../beamdump/">beam dump</a> there. Hiding it changes only the drawing:
        the power accounting is the same either way.</p>

        <h3>Driving the lines</h3>
        <p><strong>Multiplexed</strong> drive opens every selected line at once, so all of
        them are in the output together and a spectrometer downstream shows the whole set.
        <strong>Sequential</strong> drive steps through them one at a time at a rate you set,
        so exactly one line is present at any instant and the spectrometer shows it change
        as the sequence advances.</p>
        <p>The sequence runs on the canvas clock, slowed to a step or two a second — a real
        driver steps at kilohertz, far too fast to read — in the same illustrative spirit as
        a scanning galvo or a chopper wheel. Each line is fully open while it is its turn;
        the sequence chooses <em>which</em> line, not how much of it gets through.</p>

        <h3>What the numbers do</h3>
        <p>Selection is exact and conserves energy. A 20&nbsp;nm window on a 420–700&nbsp;nm
        supercontinuum passes 20/280 of the power and the depleted port carries the rest,
        summing to one. Efficiency multiplies on top, so three multiplexed lines at 0.9
        selected from three matching laser lines deliver 2.7× a single line's worth. Narrow
        selections work too: a 0.5&nbsp;nm line out of that supercontinuum is 0.18% of the
        beam and still traces correctly rather than being discarded as negligible.</p>
        <p>Lines whose passbands overlap share the light between them: where together they
        ask for more than is there, they divide it in proportion, so the selected and
        depleted beams never add up to more than came in. The depleted beam is the incoming
        spectrum with each line's passband taken out of it, colour by colour, so a filter
        placed in it finds a gap where a line was selected.</p>`,
      limitations: `<p><strong>The geometry is the reverse of a physical device.</strong> In
        a real AOTF the selected light is the <em>diffracted</em> first order and leaves at
        an angle, while the remainder passes straight through as the zeroth order. This
        element draws the opposite assignment — the selection continues along the incoming
        axis and the remainder is deflected — because it keeps a multi-line selection on the
        optical axis where the rest of a setup is built. The power accounting is identical
        either way; only which port is bent differs.</p>
        <p>The passband is set directly rather than following from an acoustic frequency:
        in a real device one RF tone fixes the selected wavelength, the diffraction angle,
        and the polarization rotation together through phase matching, so a combination set
        here need not correspond to any crystal. Its <em>shape</em> is modelled — the
        sinc² below — but its sidelobes are truncated at the third zero rather than
        continuing to fall away forever, so the deepest rejection a real device gives out
        in the far wings is not reproduced. The
        polarization rotation itself is not modelled, so the selected light leaves in the
        state it arrived and cannot be cleaned up with a <a href="../polarizer/">polarizer</a>
        the way a real one is. There is no relation between RF power and efficiency, no
        acoustic transit time — lines switch instantly — and no crystal transmission range,
        so a line can be selected at any wavelength the source provides.</p>`,
    },
    related: ['aom', 'aod', 'eom', 'filter', 'beamdump'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Acousto-optic Tunable Filters', url: 'https://www.rp-photonics.com/acousto_optic_tunable_filters.html' },
      { label: 'RP Photonics Encyclopedia — Acousto-optic Modulators', url: 'https://www.rp-photonics.com/acousto_optic_modulators.html' },
    ],
  },
  {
    type: 'detector',
    summary: "Measures the relative intensity of light reaching its active surface.",
    title: 'Photodetector',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A photodetector is a semiconductor <strong>photodiode</strong>: a p-n (or p-i-n)
        junction that absorbs a photon and, if the photon carries enough energy to cross the
        material's bandgap, promotes an electron into the conduction band. The junction's
        built-in field sweeps that electron and the hole it left behind apart before they can
        recombine, and the result is a photocurrent proportional to the incident optical
        power. How efficiently that conversion happens is the <strong>quantum efficiency</strong>
        <span class="w">η</span> — the fraction of incident photons that produce a
        collected charge carrier — and how much current comes out per watt of light in is
        the <strong>responsivity</strong> <span class="w">R</span>:</p>`,
      formulas: [
        { tex: 'R = \\frac{\\eta e}{h\\nu} = \\frac{\\eta e \\lambda}{hc} \\quad [\\text{A/W}]', caption: 'Responsivity at optical frequency ν (equivalently, wavelength λ). For a fixed η, R rises with wavelength — a 1550 nm photon carries less energy than a 500 nm one, so the same absorbed photon flux yields more amps per watt at the longer wavelength.' },
      ],
      html2: `
        <h3>Sensor material sets the usable colours</h3>
        <p>η is not a constant — it is a function of wavelength set by the semiconductor's
        <strong>bandgap</strong>, and it is the reason a detector has to be chosen for the
        wavelength it needs to see rather than assumed to work everywhere. A photon below the
        bandgap energy simply cannot promote an electron, however bright the beam: η drops to
        zero at a sharp cutoff wavelength, not a gentle roll-off.</p>
        <p><strong>Silicon</strong> is the default choice for anything visible or near-infrared.
        Its 1.12 eV bandgap gives it a cutoff around 1100&nbsp;nm, and a typical
        commercial Si photodiode's responsivity climbs from a few tenths of an A/W in the
        visible to a peak near 0.5–0.6&nbsp;A/W around 900–1000&nbsp;nm, right before that
        cutoff${cite(1)}. It covers essentially every laser wavelength in this app's own
        palette below 1064&nbsp;nm.</p>
        <p><strong>InGaAs</strong> (indium gallium arsenide) is the standard choice once a
        setup reaches into the <strong>short-wave infrared</strong> — the telecom bands
        around 1310 and 1550&nbsp;nm, or Er-doped fiber sources. Its smaller ~0.75 eV
        bandgap pushes the cutoff out to roughly 1.7&nbsp;µm, with peak responsivity around
        0.9–1.0&nbsp;A/W near 1550&nbsp;nm${cite(1)} — silicon is completely blind out
        there; those photons simply don't carry enough energy to cross its wider gap.</p>
        <p><strong>Germanium</strong> was the original short-wave infrared material, and is
        still around: a smaller ~0.67 eV bandgap stretches its cutoff out to roughly
        1.8&nbsp;µm, past even InGaAs, with peak responsivity around 0.7–0.8&nbsp;A/W near
        1.5–1.6&nbsp;µm${cite(1)}. What displaced it from most telecom and low-light work is
        dark current — the reverse-bias leakage current a photodiode carries with no light at
        all, which competes directly with a weak real signal. Germanium's is roughly
        two to three orders of magnitude higher than InGaAs at the same reverse bias and room
        temperature${cite(1)}, so germanium detectors usually need cooling to be
        useful for anything faint, while InGaAs does not. It remains a cheaper option where
        that noise floor doesn't matter. Beyond these three, extended-range InGaAs and HgCdTe
        push further into the mid-infrared at the cost of even more dark current and, for
        HgCdTe, mandatory cooling — but silicon, InGaAs, and germanium between them cover the
        overwhelming majority of laboratory optics.</p>
        <h3>Frequency response</h3>
        <p>A photodiode also cannot follow an arbitrarily fast amplitude modulation. Its
        junction behaves as a capacitor <span class="w">C_j</span> discharging through a load
        resistance <span class="w">R_L</span>, and that RC time constant — together with how
        long a photo-generated carrier takes to drift across the depletion region — sets a
        3 dB electrical bandwidth beyond which the output can no longer track the optical
        signal:</p>`,
      formulas2: [
        { tex: 'f_{3\\text{dB}} \\approx \\frac{1}{2\\pi R_L C_j}', caption: 'A larger sensor area collects more light but adds junction capacitance Cⱼ, so higher sensitivity and higher speed pull in opposite directions — which is why detector datasheets fork into two families that rarely overlap.' },
      ],
      html3: `
        <p>A large-area photodiode built for power metering — like the
        <a href="../powermeter/">power meter</a> in this palette — trades bandwidth for active
        area and sensitivity, and is typically limited to the kHz range or slower. A
        telecom-grade InGaAs photodiode with a 250&nbsp;µm active area, by contrast, is built
        for the opposite trade and can exceed 10&nbsp;GHz${cite(2)} — fast enough to demodulate
        a digital data stream, but far too small and insensitive to usefully catch a divergent
        free-space beam. Choosing a photodetector for a real setup means picking a point on
        that speed-versus-area curve, not just a material.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The photodetector reports a <em>qualitative</em> relative signal — the sum of every
        ray's power reaching its front face, in arbitrary units — plus the wavelength or
        detected spectral band, polarization state, and spot extent of whatever light
        arrives, all read directly off the traced rays. If the arriving light is pulsed, it
        also reports the accumulated <a href="../pulsecompressor/">GDD</a>, optical path
        delay, and arrival spread, the same as every other instrument in the Detectors
        category. This is genuinely useful for seeing <em>whether</em> light reaches a given
        point, roughly how strong it is relative to other configurations, and what its
        spectral or polarization content is — regardless of what real sensor a lab bench
        would need there.</p>
        <h3>The oscilloscope, and why it has a floor</h3>
        <p>Pulsed light turns the readout into a scope trace: the pulse train against time,
        with any chopper or modulator envelope behind it. The window defaults to two periods
        of the slowest thing on the beam, and <strong>Time interval</strong> and
        <strong>Time offset</strong> override it.</p>
        <p>What that trace shows is the train <em>convolved with the detector's own
        response</em>, set by <strong>Response time</strong> and defaulting to 1&nbsp;ns.
        This is not decoration. Two pulses closer together than the response merge into one
        bump, exactly as they would on a bench, and a detector slower than the pulse spacing
        stops resolving the train at all and reads the flat average instead — put a 15&nbsp;ns
        response on an 80&nbsp;MHz train and the trace goes level, which is what such a
        detector really outputs. The window will not zoom below five response times either,
        because nothing there is anything the instrument could have seen.</p>
        <p><strong>Sync</strong> puts several detectors on one axis <em>and one time origin</em>,
        so light that took a longer route is drawn where it actually arrives. That is where the
        limit bites hardest, and where it is most worth understanding: an arm 50&nbsp;mm longer
        delays its pulses by 167&nbsp;ps, and a 1&nbsp;ns photodiode cannot see that — the
        readout names the delay but marks it <strong>unresolved</strong>, because the geometry
        knows it and the instrument does not. Give the detector a 50&nbsp;ps response, as a
        small fibre-coupled diode really has, and the same shift is resolved. This is precisely
        why timing two ultrashort pulse trains against each other is a job for an
        <a href="../autocorrelator/">autocorrelator</a> rather than a photodiode and a scope:
        the autocorrelator sidesteps detector speed entirely by using the pulses themselves as
        the clock.</p>`,
      formulas: [],
      limitations: `<p>The reported signal is not calibrated to any real unit, and there is no
        concept of sensor material at all: a photodetector in this app reads every wavelength
        in its traced light with equal weight, whether that light is 405&nbsp;nm (well inside
        silicon's range) or 1550&nbsp;nm (which silicon cannot detect at all and would need
        InGaAs). There is no responsivity curve, no bandgap cutoff, and no way to configure or
        even see which material is assumed. The response time shapes the <em>time trace</em>
        and sets how finely the axis can be read, but it is not a filter on anything else: the
        relative signal is still an instantaneous sum, so a beam modulated far beyond what the
        configured response could follow still reads at full strength as a single number, and
        there is no roll-off, no 3&nbsp;dB point, and no phase response. Nor is the response
        tied to the active area, though on a real device those trade against each other
        directly. Dark
        current, noise-equivalent power, and saturation are likewise not modeled here; the
        PMT variant is the only detector in this category with any qualitative gain/saturation
        behavior at all. Treat every reading as relative and instantaneous, never as a
        prediction of what a specific real sensor would output.</p>`,
    },
    related: ['pmt', 'camera', 'powermeter', 'eye'],
    citations: [
      { label: 'Thorlabs — Photodiode Tutorial (responsivity vs. wavelength for Si, Ge, and InGaAs detectors)', url: 'https://www.thorlabs.com/newgrouppage9.cfm?objectgroup_id=285' },
      { label: 'RP Photonics Encyclopedia — Photodiodes', url: 'https://www.rp-photonics.com/photodiodes.html' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Photodetectors', url: 'https://www.rp-photonics.com/photodetectors.html' },
      { label: 'RP Photonics Encyclopedia — Responsivity', url: 'https://www.rp-photonics.com/responsivity.html' },
    ],
  },

  {
    type: 'pmt',
    summary: "Amplifies weak incident light with adjustable gain, dark floor, and saturation, for exploring qualitative signal, noise floor and saturation in fluorescence and other low-light setups.",
    title: 'Photomultiplier (PMT)',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A <a href="../detector/">photodiode</a> turns one absorbed photon into one
        electron. That is a vanishingly small amount of charge, and once the signal is
        weak enough, the amplifier reading it contributes more electrical noise than the
        light contributes current — the measurement stops being about the light at all. A
        <strong>photomultiplier tube</strong> solves this by amplifying the photoelectron
        <em>before</em> any electronics touch it.</p>
        <p>Light lands on a <strong>photocathode</strong>, a thin film in an evacuated glass
        envelope, and ejects a photoelectron. A strong electric field accelerates it onto a
        <strong>dynode</strong> — an electrode held at a few hundred volts more positive —
        hard enough that the impact knocks loose several <em>secondary</em> electrons. Those
        are accelerated onto the next dynode, and so on down a chain of typically 8 to 12
        stages before the whole shower is collected at the anode. If each stage yields
        <span class="w">δ</span> secondary electrons per incident one, the total gain over
        <span class="w">n</span> stages compounds:</p>`,
      formulas: [
        { tex: 'G = \\delta^{\\,n}, \\qquad \\delta \\propto V_{\\text{stage}}^{\\,k}', caption: 'A modest per-stage yield compounds into an enormous total: δ ≈ 4 over 10 dynodes is a gain near 10⁶. Because δ depends on the accelerating voltage, gain is set by the supply voltage — and is steeply sensitive to it, which is why PMT gain is always plotted on a log axis against voltage.' },
      ],
      html2: `
        <p>A single photoelectron therefore arrives at the anode as a pulse of ~10⁶
        electrons — far above the noise of any reasonable amplifier. This is what makes a PMT
        able to register <strong>individual photons</strong>, and it is the entire reason the
        instrument exists.</p>

        <h3>Gain is not sensitivity</h3>
        <p>The most common misconception about PMTs is that turning up the gain makes the
        instrument more sensitive. It does not. Gain multiplies everything arriving at the
        first dynode — the signal and the tube's own noise alike — so the ratio between them
        is fixed before any amplification happens.</p>
        <p>That noise has a specific source. The photocathode is warm, so electrons
        occasionally escape it by thermal energy alone, with no photon involved. Each one is
        amplified into a full-size output pulse indistinguishable from a real detection. This
        is <strong>dark current</strong>, and its rate is what a datasheet quotes as
        <strong>dark counts</strong> per second. Cooling the tube reduces it — which is why
        photon-counting instruments often run their PMTs cooled — but no amount of gain will,
        because gain amplifies the dark electrons by exactly the same factor.</p>
        <p>So the useful figure of merit is the ratio of signal to dark, and the only ways to
        improve it are to collect more light or to lower the dark rate. Where the gain
        genuinely matters is in getting the signal clear of the <em>downstream</em>
        electronics' noise floor — which it does spectacularly well.</p>

        <h3>What it costs</h3>
        <p>A PMT is not simply a better photodiode. Its photocathode <strong>quantum
        efficiency</strong> — the fraction of arriving photons that eject a photoelectron at
        all — is typically only 20–40% at its peak, and falls off sharply outside the band the
        cathode material was chosen for${cite(1)}. A silicon photodiode reaches 80–90%
        over a much broader range. The PMT wins not by converting more photons, but by
        amplifying the few it does convert before anything can bury them.</p>
        <p>Photocathode material sets the accessible band much as semiconductor bandgap does
        for a photodiode: bialkali cathodes peak in the blue and are effectively blind past
        ~650&nbsp;nm, while extended-red and multialkali types reach into the near
        infrared${cite(1)}. Beyond roughly 900&nbsp;nm there is no practical photocathode at
        all, which is why near-infrared work returns to semiconductor detectors.</p>
        <p>Two practical constraints matter on a real bench. Output is linear only up to a
        maximum anode current; beyond it, space charge in the last dynode stages compresses
        the response and a brighter input stops reading brighter. And a PMT exposed to room
        light while powered can be <strong>permanently damaged</strong> — which is why they
        live in light-tight housings, are interlocked to the room lights in some labs, and are
        always powered down before anything is opened.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The PMT reads the same relative ray weight every detector in this palette does,
        then applies an <strong>electron gain</strong> to it. Gain is set as a power of ten,
        from ×1 to ×10⁷, matching how a real tube's gain-versus-voltage curve is specified.
        This is the element to reach for when a signal is genuinely faint: specimen
        fluorescence collected through an objective typically arrives carrying somewhere
        around 10⁻⁴ to 10⁻³ of relative weight, which a plain photodetector reports as a
        number too small to compare against anything. A gain of 10⁵ lifts exactly that
        signal into a readable range.</p>

        <h3>Speed, and the transit-time limit</h3>
        <p>Pulsed light gives the PMT the same scope trace the
        <a href="../detector/">photodetector</a> draws, with the same Time interval, Time
        offset and Sync controls — and the same convolution with its own
        <strong>Response time</strong>, which here defaults to 2&nbsp;ns. That default is not
        arbitrary: a photomultiplier's speed is limited by the <em>spread</em> in how long
        electrons take to cross the tube, which for a standard electrode design can put the
        rise time above 10&nbsp;ns, while optimized designs reach well below
        1&nbsp;ns${cite(2)}. A slow tube on a fast train does not draw a blurred train — it
        draws a flat level, because it never resolved the pulses at all.</p>
        <h3>The dark floor, and why gain cannot beat it</h3>
        <p>The <strong>equivalent dark input</strong> is the tube's own dark current
        expressed as the light level that would produce the same output — referred to the
        photocathode, so it sits alongside the signal and is amplified by the same gain. The
        panel reports both the amplified dark floor and the <strong>signal / dark</strong>
        ratio, and that ratio is deliberately <em>independent of gain</em>: sweep the gain
        across every decade it offers and the ratio does not move at all. Lower the dark
        floor, or collect more light, and it does. That is the single most useful thing this
        model has to say.</p>
        <p>The state line answers the questions in the order they matter. <strong>Saturated</strong>
        comes first, because once the output clips at the configured maximum the number is no
        longer trustworthy at all — a brighter input reads the same as a dimmer one.
        Otherwise it reports whether the signal clears the dark floor:
        <strong>below dark floor</strong> when the tube's own noise is larger than the signal,
        <strong>marginal</strong> when it is less than three times larger, and
        <strong>linear range</strong> when it is comfortably measurable.</p>`,
      formulas: [
        { tex: '\\text{output} = \\min(\\text{max}, \\; \\Sigma w \\cdot G), \\qquad \\frac{S}{D} = \\frac{\\Sigma w}{d}', caption: 'Amplified output clips at the configured maximum. The signal-to-dark ratio divides the summed ray weight by the equivalent dark input — G cancels, which is exactly the point.' },
      ],
      limitations: `<p>Gain here is a plain multiplier on relative ray weight, not a dynode
        cascade: there is no supply voltage, no stage count, no δ, and no gain drift with
        voltage or temperature. The dark floor is a fixed threshold you set, not a rate — the
        tracer is deterministic, so nothing fluctuates, there are no dark <em>counts</em> to
        integrate, and no shot noise on the signal itself. That means the reported ratio is a
        clean comparison of two configured levels, not a predicted measurement SNR, and it
        will never reproduce the √N behaviour that governs how long a real experiment must
        integrate.</p>
        <p>Nothing about the photocathode is modelled: no quantum efficiency, no spectral
        response, and no blindness past the red cutoff — so a PMT here reads 900&nbsp;nm light
        exactly as readily as 400&nbsp;nm, which no real bialkali tube would. Saturation is a
        hard clip rather than the gradual space-charge compression of a real tube, there is no
        afterpulsing, no dead time, no dynode fatigue, and no damage from overexposure.
        Compare readings between configurations, never as an absolute count rate.</p>`,
    },
    related: ['detector', 'camera', 'powermeter', 'sample', 'objective'],
    citations: [
      { label: 'Hamamatsu — Photomultiplier Tubes: Basics and Applications (photocathode quantum efficiency and spectral response)', url: 'https://www.hamamatsu.com/content/dam/hamamatsu-photonics/sites/documents/99_SALES_LIBRARY/etd/PMT_handbook_v4E.pdf' },
      { label: 'R. Paschotta, “Photomultipliers,” RP Photonics Encyclopedia — electron transit time spread, and the rise time that follows from it', url: 'https://www.rp-photonics.com/photomultipliers.html' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Photon Counting', url: 'https://www.rp-photonics.com/photon_counting.html' },
    ],
  },

  {
    type: 'powermeter',
    summary: "Reports optical power from the configured source watts and traced losses, for comparing how filters, splitters, and apertures affect power at the sensor.",
    title: 'Power meter',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A <a href="../detector/">photodetector</a> reports a photocurrent; a power meter
        reports <strong>watts</strong>. The difference is calibration: a power meter's sensor
        has a known, measured relationship between what it outputs and the optical power that
        produced it, so the console can show an absolute number instead of an arbitrary one. Every
        commercial power meter is really two parts — a sensor head and a console that knows how
        to read it — and the sensor is where the real design tradeoff lives.</p>
        <p>A <strong>photodiode sensor</strong> is the same physical device as a plain
        photodetector, just factory-calibrated: its responsivity <span class="w">R(λ)</span>
        is measured at each wavelength, so the console can recover power from photocurrent.
        That calibration is the whole catch — <span class="w">R(λ)</span> is not flat, exactly as
        on the <a href="../detector/">photodetector page</a>, so the meter has to be told which
        wavelength it's reading. Set the wrong one and the number is wrong by the ratio of the
        two responsivities, silently.</p>`,
      formulas: [
        { tex: 'P = \\frac{I_{\\text{pd}}}{R(\\lambda)}', caption: 'A photodiode sensor recovers power by dividing the measured photocurrent by the responsivity at the configured wavelength. The reading is only as correct as that wavelength setting.' },
      ],
      html2: `
        <p>A <strong>thermal sensor</strong> — a thermopile, or a pyroelectric detector for
        single pulses — sidesteps that problem entirely. Incident light is absorbed by a black
        coating and converted to heat, and the sensor reads the resulting temperature rise (or,
        for a pyroelectric, the heat pulse from one shot). Absorption into heat is, to good
        approximation, the same process at every wavelength, so a thermal sensor's calibration
        holds across a broad spectral range with no wavelength setting to get wrong${cite(1)}.
        The tradeoff is speed: a thermopile takes seconds to reach thermal equilibrium, against
        microseconds for a photodiode, and needs more power to produce a measurable temperature
        rise at all — which is why thermal sensors dominate at higher powers and photodiode
        sensors dominate at low ones.</p>
        <p>Either sensor has a hard <strong>damage threshold</strong>. A photodiode sensor can
        saturate or be burned out by too much continuous power — or, just as easily, by the
        instantaneous peak power of a pulsed beam whose <em>average</em> power looks perfectly
        safe. A thermal sensor's coating can be scorched by a tightly focused beam even within
        its rated average-power range. Every real power meter publishes a maximum power (and
        often a maximum power <em>density</em>) that the reading itself gives no warning of
        approaching.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The power meter measures the same relative ray weight every detector in this
        palette does. On its own — selected in the canvas, read from its inspector panel — that
        relative number is all it shows, identical to a plain photodetector. The Watts reading
        appears once it drives a <a href="../display/">detector screen</a> ("Connect to a
        detector screen" in its inspector does this in one click).</p>
        <p>That figure is built per source. Every source launches rays whose weights sum to
        one, and each interaction along the way scales that weight by what it actually
        transmits — a beamsplitter's ratio, a filter's transmission, an aperture that clips
        part of the beam, a chopper's duty cycle, a nonlinear crystal's conversion efficiency.
        The weight that survives to the sensor face is therefore the whole source-to-detector
        efficiency chain in one number, and multiplying it by that source's
        <strong>Average power (W)</strong> gives the watts it delivered here. Several sources
        landing on the same meter simply add:</p>`,
      formulas: [
        { tex: 'P_{\\text{det}} = \\sum_{s\\,\\to\\,\\text{det}} \\eta_{s}\\, P_{s}, \\qquad \\eta_{s} = \\!\\!\\sum_{\\text{rays from } s} \\!\\! w_{\\text{ray}}', caption: 'Only sources whose light actually arrives contribute. η is the surviving fraction of that source\'s own emitted power, so a 100 mW laser behind two filters passing 50% and 25% reads 12.5 mW, and a second laser on the same meter adds its own term.' },
      ],
      html2: `
        <p>Attribution follows the light through wavelength changes too. When a specimen
        fluoresces, the emission is new light at a new colour, but its power is still a
        fraction of the laser that pumped it — so it is charged to that laser, not to the
        specimen. In the <a href="../pmt/">PMT</a>'s fluorescence example the meter would read
        the pump power times the roughly 2&times;10⁻³ that survives excitation focusing,
        conversion efficiency, collection solid angle, and the emission filter.</p>
        <p>Light a crystal mixes from two lasers is made of both beams, so each part counts at
        the power of the laser it came from: 40% of a 1&nbsp;W beam and 40% of a 100&nbsp;mW beam
        make 440&nbsp;mW of sum frequency.</p>
        <p>If some of the light arriving carries no power rating at all — the point source has
        no Average power field — the screen reports the rated contribution and marks the
        reading <em>+ unrated source</em>, because that number is then a floor rather than the
        total. When nothing arriving is rated, it falls back to showing relative weight.</p>`,
      limitations: `<p>The conversion is wavelength-flat: one watt of 400&nbsp;nm and one watt
        of 1550&nbsp;nm read identically, so the element behaves like an idealized broadband
        thermal sensor no matter which real sensor type you have in mind, and there is no way
        to select one or to get the wavelength-setting error that a real photodiode meter
        punishes you for. Power is average power only — a pulsed and a CW source of the same
        average read the same, with no peak-power figure and no notion of a pulsed beam
        damaging a sensor a CW beam of equal average power would not.</p>
        <p>There is no damage threshold, no saturation, no noise floor, and no response time,
        so nothing distinguishes a thermopile's seconds-long settling from a photodiode's
        microseconds. The watts are exact arithmetic on the traced efficiencies rather than a
        measurement: they inherit every idealization upstream of them — hard-edged filter
        passbands, flat per-surface transmission instead of Fresnel losses, no scatter and no
        absorption that the tracer was not told about — so treat the number as what this
        idealized bench delivers, not as what a real one would.</p>`,
    },
    related: ['detector', 'pmt', 'display', 'cwlaser'],
    citations: [
      { label: 'RP Photonics Encyclopedia — Thermal Detectors', url: 'https://www.rp-photonics.com/thermal_detectors.html' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Optical Power Meters', url: 'https://www.rp-photonics.com/optical_power_meters.html' },
      { label: 'RP Photonics Encyclopedia — Photodiodes', url: 'https://www.rp-photonics.com/photodiodes.html' },
    ],
  },

  {
    type: 'wavefrontdetector',
    summary: "Reads beam convergence from ray angle versus position: collimated, converging or diverging with the full cone angle, or a focus plane with its Gaussian waist and Rayleigh range.",
    title: 'Wavefront detector',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>Every other detector on this bench answers <em>how much</em> light arrived, and
        maybe what colour it was. A wavefront sensor answers a different question entirely:
        <strong>what shape</strong> is the light. A beam's wavefront is the surface joining
        points of equal phase, and it is always perpendicular to the local direction of
        travel. A perfectly collimated beam has flat wavefronts; a beam converging to a focus
        has spherical ones centred on that focus. Real optics never produce either exactly —
        aberrations, thermal lensing, atmospheric turbulence and mounting stress all leave the
        wavefront misshapen, and that misshape is what limits how tightly a beam can be
        focused.</p>
        <p>You cannot photograph a wavefront. Detectors respond to intensity, and phase
        information is lost the instant light is absorbed. So every wavefront sensor works
        indirectly, by converting phase structure into something an intensity detector
        <em>can</em> see. The <strong>Shack–Hartmann sensor</strong> does it by measuring
        direction.</p>

        <h3>From Hartmann's mask to Shack's lenslets</h3>
        <p>The lineage starts with a mask. In 1904 Johannes Hartmann tested telescope optics
        by covering the aperture with a screen of holes and photographing where each pencil of
        light landed${cite(1)} — displaced spots meant the rays were not going where a perfect
        optic would send them. The method worked but wasted almost all the light and gave
        fuzzy shadow spots that were hard to locate precisely.</p>
        <p>In the late 1960s Roland Shack and Ben Platt made the change that turned it into an
        instrument: they replaced each hole with a small <strong>lenslet</strong>${cite(1)}.
        A hole casts a shadow; a lenslet <em>focuses</em>. The array now uses essentially all
        the incident light, and each sub-aperture produces a tight, bright spot whose centroid
        can be located to a small fraction of a pixel. That single substitution is what makes
        the modern sensor both efficient and precise.</p>

        <h3>What the spots actually measure</h3>
        <p>Each lenslet samples one small patch of the incoming wavefront. Over a patch that
        small the wavefront is essentially a tilted plane, and a tilted plane wave focuses to a
        spot displaced from the lenslet's axis in proportion to that tilt. With lenslet focal
        length <span class="w">f</span>, a local wavefront slope <span class="w">θ</span>
        moves the spot by</p>`,
      formulas: [
        { tex: '\\Delta x = f\\,\\theta = f\\,\\frac{\\partial W}{\\partial x}', caption: 'Spot displacement measures the local gradient of the wavefront W, not the wavefront itself. Every lenslet returns one slope sample; the surface has to be reconstructed from the whole map of them.' },
      ],
      html2: `
        <p>So a Shack–Hartmann sensor is fundamentally a <strong>gradient</strong> sensor. It
        returns an array of local slopes, and the wavefront is recovered afterwards by
        integrating them — either zonally, stitching patch to patch, or modally, by
        least-squares fitting an orthogonal set such as the <strong>Zernike
        polynomials</strong>, whose low-order terms are the familiar named aberrations: tilt,
        defocus, astigmatism, coma, spherical. Reporting a beam as "0.2 waves RMS with 0.15
        waves of coma" means exactly this fit was performed on the slope map.</p>

        <h3>The tradeoff every design lives with</h3>
        <p>Two numbers fight each other. <strong>Sensitivity</strong> improves with lenslet
        focal length, since a longer <span class="w">f</span> converts the same small slope
        into a larger, more measurable displacement. <strong>Dynamic range</strong> works the
        other way: a spot must stay inside its own sub-aperture cell to remain attributable to
        its lenslet, so the largest measurable slope is roughly the lenslet pitch
        <span class="w">p</span> over twice the focal length${cite(2)}.</p>`,
      formulas2: [
        { tex: '\\theta_{\\max} \\approx \\frac{p}{2f}, \\qquad \\delta\\theta_{\\min} \\approx \\frac{\\delta x_{\\text{centroid}}}{f}', caption: 'Longer lenslets measure smaller slopes but tolerate a narrower range of them. Finer spatial sampling means smaller p, which shortens f as well — so resolution, sensitivity and dynamic range cannot all be maximised at once.' },
      ],
      html3: `
        <p>Spatial resolution is a third constraint: the wavefront is only sampled once per
        lenslet, so structure finer than the pitch is simply averaged away. Conventional
        refractive arrays sit around a hundred lenslets per square millimetre, which is why
        classical Shack–Hartmann sensors suit smooth, slowly varying wavefronts and not sharply
        structured ones. Recent work replaces the refractive lenslets with
        <a href="../metasurface/">metasurfaces</a>, which set phase by subwavelength structure
        rather than by curvature and so decouple the packing density from the focal length: a
        2024 demonstration reached a sampling density of 5963&nbsp;lenslets/mm² with an 8°
        acceptance angle, and used it for single-shot phase imaging of biological
        tissue${cite(3)}.</p>
        <p>One limit is structural rather than technical. Because the instrument measures a
        gradient, a genuine <strong>discontinuity</strong> in the wavefront is invisible to
        it${cite(1)} — a step or a branch point has no finite slope to sample, so no amount of
        sensitivity or sampling density recovers it.</p>

        <h3>Where they are used</h3>
        <p>In <strong>adaptive optics</strong>, a wavefront sensor and a
        <a href="../dm/">deformable mirror</a> form a closed loop: the sensor measures the
        distortion, the mirror applies its negative, and an astronomical telescope recovers
        near-diffraction-limited imaging through atmospheric turbulence. The same loop
        sharpens deep imaging in multiphoton microscopy, where the specimen itself is the
        aberrating medium. In <strong>ophthalmology</strong>, aberrometry of the eye's own
        wavefront is what makes wavefront-guided LASIK and PRK possible${cite(1)}. And in the
        laboratory, wavefront sensors characterise laser beam quality and
        <span class="w">M²</span>, verify collimation, test optical surfaces in transmission or
        double-pass reflection, and align systems in real time${cite(4)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>OpticalSetup traces rays, and a ray is by definition perpendicular to the
        wavefront — so ray direction <em>is</em> local wavefront slope, already available
        without any lenslets. The wavefront detector uses that directly: at its sensor face it
        takes every arriving ray's height <span class="w">h</span> across the face and its
        angle <span class="w">θ</span> to the face normal, and least-squares fits a straight
        line through the resulting <span class="w">θ(h)</span>.</p>
        <p>That fit is the measurement. Its <em>intercept</em> is the mean tilt of the whole
        bundle and is discarded, which is why steering the beam in at an angle does not change
        the reading — a tilted flat wavefront is still flat. Its <em>gradient</em>
        <span class="w">dθ/dh</span> is the wavefront curvature, and its sign says which way:
        negative for a converging beam, positive for a diverging one, and a magnitude below
        0.05° across the beam reports as collimated.</p>`,
      formulas: [
        { tex: '\\frac{d\\theta}{dh} = \\frac{1}{R}, \\qquad \\Theta_{\\text{full}} = \\left|\\frac{d\\theta}{dh}\\right| \\cdot D', caption: 'The fitted gradient is the reciprocal of the wavefront radius of curvature R, and multiplying it by the illuminated diameter D gives the full convergence or divergence cone angle — the number the panel reports.' },
      ],
      html2: `
        <p>Both quantities come out exact rather than approximate. A 20&nbsp;mm beam through
        an <span class="w">f</span>&nbsp;=&nbsp;100&nbsp;mm lens gives a measured full angle of
        11.43°, against 11.42° from the geometry; and the fitted
        <span class="w">1/R</span> tracks the signed distance to focus to the tenth of a
        millimetre — −20.0&nbsp;mm when the sensor face sits 80&nbsp;mm past that lens, +5.0&nbsp;mm
        when it sits 5&nbsp;mm beyond the focus. The reported cone angle is constant on both
        sides of the focus, as it should be: the beam narrows and re-expands, but the cone it
        belongs to does not change.</p>
        <p>With the sensor face exactly on the focus every ray lands at the same height, and
        there is no line to fit. The panel then reads <strong>FOCUS PLANE</strong>: the cone
        comes from the spread of the arriving angles alone, weighed by power like the fitted
        cone either side. For a slow cone the two agree, so the reading runs on continuously
        through the focus; for a steep one they do not, because the fit takes angle as linear
        in height, which overstates a wide cone. A 30&nbsp;mm beam through an
        <span class="w">f</span>&nbsp;=&nbsp;10&nbsp;mm lens reads 127.4° a hundredth of a
        millimetre either side of the focus, and 112.6° on it, the true
        2&nbsp;atan(15/10). The traced spot there
        is a point, which no real beam reaches, so the panel also gives the
        <strong>waist</strong> <span class="w">w₀</span> and <strong>Rayleigh range</strong>
        <span class="w">z<sub>R</sub></span>: those of the laser's propagated Gaussian beam
        where one arrives (see the CW Laser), otherwise those of an ideal Gaussian beam focused
        in that cone at the light's mean wavelength, marked <strong>CONE EST.</strong> The
        10&nbsp;mm, 532&nbsp;nm beam of a <span class="w">f</span>&nbsp;=&nbsp;100&nbsp;mm lens
        reads a 5.72° cone, <span class="w">w₀</span>&nbsp;=&nbsp;3.39&nbsp;µm and
        <span class="w">z<sub>R</sub></span>&nbsp;=&nbsp;67.7&nbsp;µm (the cone estimate gives
        67.9&nbsp;µm). The two part company when the beam's own Rayleigh range is not long
        against the focal length: a 1&nbsp;mm beam through an
        <span class="w">f</span>&nbsp;=&nbsp;2&nbsp;m lens has its waist, 409&nbsp;µm wide,
        1.30&nbsp;m before the geometric focus, where the cone estimate would put 677&nbsp;µm.</p>
        <p>A face placed by hand rarely lands exactly on that point, so it reads
        <strong>FOCUS PLANE</strong> anywhere within three Rayleigh ranges of the waist, where
        a Gaussian beam is at most √10 times its waist wide, and also says how far
        <strong>ahead</strong> (further along the beam) or <strong>behind</strong> the waist
        lies. The waist is placed where the rays' spread is least, and the cone, waist and
        Rayleigh range are the focus's own wherever the face sits in that zone. For that lens
        the zone is ±0.203&nbsp;mm: a face 0.1&nbsp;mm short of the focus reads the waist
        100&nbsp;µm ahead. Beyond it the fitted CONVERGING or DIVERGING 5.73° returns. A cone
        whose half-angle is under 10⁻⁴&nbsp;rad, too slow to place its focus (as for a
        specimen), reads FOCUS PLANE only on the focus itself.</p>`,
      formulas2: [
        { tex: 'w_0 = \\frac{\\lambda}{\\pi\\,\\mathrm{NA}}, \\qquad z_R = \\frac{\\pi w_0^2}{\\lambda}, \\qquad \\mathrm{NA} = \\sin\\frac{\\Theta_{\\text{full}}}{2}', caption: 'The cone estimate, used where no propagated beam arrives: the diffraction-limited waist radius and Rayleigh range of an M² = 1 Gaussian beam focused in air with the measured cone, the same model the specimens use for their focus.' },
      ],
      limitations: `<p>A straight line through <span class="w">θ(h)</span> has exactly one
        shape term in it, and that term is <strong>defocus</strong>. Tilt is fitted and thrown
        away; everything above defocus — astigmatism, coma, spherical aberration, and every
        higher Zernike — has nowhere to go. Send a deliberately aberrated beam in (a fast
        singlet with visible spherical aberration, say) and the fan of ray angles is still
        collapsed to one average slope and reported as a single clean convergence angle. The
        aberration is precisely the departure from that straight line, and it is exactly what
        the fit discards. This instrument tells you whether a beam is converging, diverging or
        collimated, and how hard; it does not tell you whether it is any good.</p>
        <p>Some of that is structural rather than unimplemented. The tracer is a 2D meridional
        section with one transverse axis, so astigmatism — different curvature in
        <span class="w">x</span> and <span class="w">y</span> — is not representable in the
        first place, and neither is any azimuthal aberration. There is also no sensor:
        no lenslet array, no spots, no centroiding, no pixel noise, and therefore none of the
        sensitivity-versus-dynamic-range tradeoff that dominates real instrument design. Every
        arriving ray is used at full precision, so there is no maximum measurable slope and no
        minimum detectable one.</p>
        <p>The reading is geometric throughout: an angle in degrees, never an optical path
        difference in waves. Only the focus plane's waist and Rayleigh range use the
        wavelength, and they describe an ideal Gaussian beam in the traced cone, not the light
        actually traced: they ignore M², aberrations and the medium's index, and a broadband
        focus gives them at its mean wavelength. The zone around the focus is drawn from that
        ideal beam too: an aberrated focus, whose rays never meet at one point, still reads
        a waist at its plane of least spread. Any rays
        meeting at one point count, so two separate beams crossing on the face read as a focus,
        as they read as one converging bundle off it. There is no RMS or peak-to-valley
        wavefront error, no Zernike decomposition, and no Strehl ratio. Finally, the fit needs
        at least two rays at different heights or angles — a single ray, or a source in line
        mode, has no gradient to measure and reports collimated by default rather than
        declining to answer.</p>`,
    },
    related: ['dm', 'detector', 'camera', 'lens', 'metasurface'],
    citations: [
      { label: 'Shack–Hartmann wavefront sensor — Wikipedia (Hartmann’s 1904 mask, Shack and Platt’s lenslet substitution, insensitivity to wavefront discontinuities, ophthalmic and astronomical use)', url: 'https://en.wikipedia.org/wiki/Shack%E2%80%93Hartmann_wavefront_sensor' },
      { label: 'RP Photonics Encyclopedia — Shack–Hartmann Wavefront Sensors (lenslet geometry, sensitivity and dynamic-range limits)', url: 'https://www.rp-photonics.com/shack_hartmann_wavefront_sensors.html' },
      { label: 'Go et al., “Meta Shack–Hartmann wavefront sensor with large sampling density and large angular field of view,” Light: Science & Applications 13, 187 (2024)', url: 'https://doi.org/10.1038/s41377-024-01528-9' },
      { label: 'Axiom Optics — Wavefront sensing applications (optical testing, beam diagnostics and M², adaptive optics, real-time alignment)', url: 'https://www.axiomoptics.com/application/wavefront-sensing-aaplications/' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Adaptive Optics', url: 'https://www.rp-photonics.com/adaptive_optics.html' },
      { label: 'RP Photonics Encyclopedia — Wavefronts', url: 'https://www.rp-photonics.com/wavefronts.html' },
    ],
  },

  {
    type: 'camera',
    summary: "Records a one-dimensional intensity profile across its pixels, including interference from coherent beams.",
    title: 'Camera',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A consumer camera is built to produce a pleasing picture. A scientific camera is
        built to produce a <em>number</em>: one that is proportional to how many photons
        arrived at a given place, by a known factor, with a known uncertainty. Everything
        that distinguishes the sensors below follows from that one change of purpose.</p>
        <p>The chain is short and every link loses something. Photons land on silicon and a
        fraction of them free an electron — that fraction is the <em>quantum efficiency</em>.
        The freed electrons accumulate in a potential well under each pixel for the duration
        of the exposure. At the end the accumulated charge is converted to a voltage,
        amplified, and digitised into an integer count. Read that integer back through the
        chain and you have an estimate of the photon flux, plus everything the chain added
        on the way.</p>`,
      formulas: [
        { tex: 'S_{\\text{ADU}} = \\frac{\\eta\\, N_{\\gamma} + D t}{g} + \\text{offset}', caption: 'What a pixel actually reports: incident photons N_γ scaled by quantum efficiency η, plus dark current D accumulated over exposure t, divided by the gain g in electrons per count.' },
        { tex: '\\sigma_{\\text{total}} = \\sqrt{\\underbrace{\\eta N_{\\gamma}}_{\\text{shot}} + \\underbrace{D t}_{\\text{dark}} + \\underbrace{\\sigma_{\\text{read}}^{2}}_{\\text{read}}}', caption: 'The three noise sources add in quadrature, in electrons. Shot noise is the photons themselves and cannot be engineered away; the other two are what a camera is designed to minimise.' },
      ],
      html2: `
        <p>Because shot noise grows as the square root of the signal, it dominates in bright
        light and read noise dominates in dim light. That single fact explains why scientific
        cameras are specified the way they are, and why the three architectures below
        divide the work between them.</p>
        <h3>CCD</h3>
        <p>A charge-coupled device shifts the charge packet from pixel to pixel across the
        chip to a single readout node, where one amplifier converts every pixel in
        turn${cite(1)}. One amplifier for the whole sensor is what makes a CCD so uniform —
        there is no pixel-to-pixel variation in gain or offset to calibrate, because every
        pixel is measured by the same electronics. Back-thinned devices, illuminated from
        the rear so light does not cross the wiring layers, reach a quantum efficiency
        around 95% near 550&nbsp;nm${cite(1)}. The cost is speed: serialising millions of
        pixels through one amplifier is slow, and reading faster raises the read noise.</p>
        <h3>EMCCD</h3>
        <p>The electron-multiplying CCD, introduced around 2001, attacks read noise by
        amplifying the signal <em>before</em> it reaches the amplifier. Charge is clocked
        through a long multiplication register — 536 elements in the e2v CCD97 — where a
        high voltage gives each transfer a small probability of impact ionisation, so the
        packet grows geometrically${cite(1)}. With 30 electrons of read noise and a gain of
        100, the noise referred back to the input is 0.3 electrons.</p>
        <p>The catch is that multiplication is itself stochastic. Each electron either does
        or does not multiply at each stage, and that randomness adds a noise contribution of
        its own — an excess noise factor of √2, conventionally handled by treating the camera
        as though its quantum efficiency were <em>halved</em>${cite(1)}${cite(3)}. A 95% QE
        back-illuminated EMCCD is therefore quoted with an effective QE near 0.48 when it is
        run at high gain${cite(3)}. It buys the ability to count almost nothing at the price
        of counting everything else less well.</p>
        <h3>sCMOS</h3>
        <p>Scientific CMOS reverses the CCD's arrangement: each pixel carries its own
        amplifier, and each column its own analogue-to-digital converter, so millions of
        pixels are converted in parallel rather than in series${cite(1)}. The technology
        arrived in 2009 from a consortium of Fairchild Imaging, Andor and PCO, combining
        properties that had not previously coexisted — read noise near one electron,
        quantum efficiency of 60–70% or more, high frame rate, high resolution and wide
        dynamic range at once${cite(2)}.</p>
        <p>A current sensor reads about 5 megapixels at 100 frames per second with an
        effective read noise around one electron and a peak QE of 82%, linear across almost
        four orders of magnitude${cite(1)}. Read noise is not even uniform: on a measured
        sCMOS sensor the median is around 0.9&nbsp;electrons, and more than half the pixels
        contribute either one noise electron or none in a given frame${cite(2)}. The price of
        per-pixel amplifiers is that every pixel has its own gain, offset and dark current,
        so a scientific camera ships with a per-pixel calibration applied in firmware —
        which is a large part of what separates a scientific sensor from the same silicon
        sold as an industrial one${cite(3)}.</p>
        <h3>Which one wins</h3>
        <p>Less obvious than the datasheets suggest. A controlled comparison that put an
        sCMOS, an EMCCD and an industry-grade CMOS camera on the two arms of one 50/50
        beamsplitter — so all three saw the same photons frame by frame — found the sCMOS
        delivering 1.5× to 2.4× the signal-to-noise of the industrial CMOS, but the
        industrial CMOS <em>slightly outperforming</em> the EMCCD, by 1.2× to 1.4×, at the
        photon levels of fluorescence fluctuation imaging${cite(3)}. The EMCCD's higher
        quantum efficiency could not compensate for the excess noise of its multiplication
        stage. EMCCDs remain the right answer where the photon count really is very low —
        spinning-disk confocal is the standard example${cite(1)}${cite(3)} — while sCMOS
        wins wherever field of view and speed matter, which is most of super-resolution and
        light-sheet imaging${cite(1)}.</p>
        <p>The same comparison found one thing that no datasheet reports: the industrial
        camera introduced spurious correlations between neighbouring pixels, which the
        calibrated scientific sensors did not${cite(3)}. For any method that reads
        <em>correlations</em> rather than intensities, that is disqualifying regardless of
        how good the SNR looks.</p>
        <h3>Full well capacity and bit depth</h3>
        <p>Two numbers set the range of a scientific camera, and they are routinely
        confused with each other.</p>
        <p>The <strong>full well capacity</strong> is a property of the silicon: the maximum
        number of charge carriers a pixel can hold before it overflows${cite(2)}. Fill it and
        the pixel saturates — further photons are simply not recorded, and on a CCD the
        excess charge can spill into neighbours as blooming. It scales with pixel area,
        which is one of the real reasons EMCCDs use large 16&nbsp;µm pixels where sCMOS uses
        6.5&nbsp;µm${cite(1)}${cite(3)}. Typical sCMOS sensors hold around 30&nbsp;000
        electrons${cite(2)}.</p>
        <p>Divide that ceiling by the smallest signal the camera can distinguish — its read
        noise — and you have the <strong>dynamic range</strong>, the ratio of the brightest
        to the faintest thing measurable in one exposure${cite(2)}.</p>`,
      formulas2: [
        { tex: '\\mathrm{DR} = \\frac{N_{\\text{well}}}{\\sigma_{\\text{read}}} \\qquad\\Longrightarrow\\qquad N_{\\text{bits}} \\ge \\log_{2}\\mathrm{DR}', caption: 'Intra-scene dynamic range, and the number of bits an ADC needs before it stops being the limiting element. Published sCMOS figures run from about 1:5000 to 1:33 000.' },
      ],
      html3: `
        <p><strong>Bit depth</strong> is a property of the electronics, not the silicon: how
        many discrete levels the converter divides the signal into. It does not create
        dynamic range, it only decides whether the sensor's own range survives digitisation.
        The link between the two is the <em>gain</em>, in electrons per count.</p>
        <p>Take a sensor holding 30&nbsp;000 electrons with 1.1 electrons of read noise —
        a dynamic range near 27&nbsp;000:1${cite(2)}. Since log₂(27&nbsp;000) ≈ 14.7, a
        16-bit converter carries it comfortably, at about 0.46 electrons per count. A 12-bit
        converter has only 4096 levels, so each count is worth about 7.3 electrons: the
        quantisation step alone is now several times the read noise, and the low-light
        performance the sensor was built for has been discarded in the last stage of the
        chain. More bits than the dynamic range justifies is equally pointless — it digitises
        noise into finer and finer slices without adding information.</p>
        <p>The engineering difficulty is that a fast converter with many bits is itself
        noisy. The solution now standard in sCMOS is to stop trying: each column carries
        <em>two</em> amplifier–converter pairs, one high-gain and low-noise for small
        signals, one low-gain and high-capacity for large ones, sampling every pixel
        simultaneously and reconstructing one image from both. Two 11-bit converters used
        this way contribute less noise than a single faster 16-bit converter would, while
        the combined output still spans a 16-bit range${cite(2)}.</p>
        <p>One consequence catches people out, and it is a display problem rather than a
        camera one: 16-bit data has to be squeezed into the 8-bit range of an ordinary
        monitor before anyone can look at it, so choosing which part of the range to show is
        a decision the user has to make and can easily make badly${cite(2)}.</p>
        <p>A related trap appears whenever two cameras are compared by swapping them onto
        the same port. If their pixel sizes differ, they are not seeing the same thing: a
        signal that filled one 12&nbsp;µm pixel is divided among four 6&nbsp;µm pixels, so
        the smaller-pixel camera reports a quarter of the signal per pixel and looks less
        sensitive than it is${cite(2)}. A fair comparison matches the projected pixel size
        through the optics, which is exactly what the SOFI study did — it set each camera's
        tube lens so all three landed within 97–102&nbsp;nm at the sample${cite(3)}.</p>
        <p>Finally, most scientific cameras are monochrome by design, and deliberately so. A
        colour sensor puts a mosaic of filters over the pixels — the Bayer pattern gives half
        the pixels to green and a quarter each to red and blue — so each pixel measures only
        about a third of the spectrum and the missing values are interpolated, a step that
        introduces artefacts of its own and is usually accompanied by a deliberate blur
        filter to suppress them${cite(4)}. For quantitative work, the wavelength is selected
        by a filter in front of an unfiltered sensor instead: every pixel then measures the
        same band, with no interpolation and no sampling artefacts. It is worth noting that
        this is also why silicon's response varies so strongly across the spectrum — short
        wavelengths are absorbed within a fraction of a micrometre of the surface while red
        and near-infrared light penetrates several micrometres before being absorbed, if it
        is absorbed at all${cite(4)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The Camera measures a <strong>one-dimensional intensity profile</strong> across
        its sensor face. Its two geometric settings are the sensor height and the number of
        pixels that height is divided into; each ray that lands is deposited into the pixels
        its ray tube actually covers, rather than being counted at a single point, so a beam
        that falls between two pixel centres still contributes to both.</p>
        <p>That is what makes the profile a measurement rather than a histogram of ray
        arrivals: the number under it is conserved, and a beam clipped by an aperture
        upstream reports exactly the fraction that survived. The reading is reported as
        Σw, a fraction of one source's emitted power, and a linked Detector screen draws the
        profile.</p>`,
      formulas: [],
      html2: `
        <p>When the interference option is on, the camera resolves fringes formed by a sized
        monochromatic CW laser, or an enabled sized pulsed/supercontinuum source, whose routes recombine with a modelled carrier phase — the
        two ports of an interferometer come out complementary, and a phase object in one arm
        writes a real pattern across the pixels. Where a route's phase cannot be
        reconstructed, the camera falls back to depositing intensity conservatively rather
        than inventing a fringe, and says so in its reading.</p>
        <p>Profile height can track the reading absolutely, so a port carrying a tenth of
        the light draws a tenth as tall, or auto-fit to its own peak when only the shape
        matters.</p>`,
      limitations: `<p>This is a geometric intensity model, not a sensor model. Nothing above
        about noise, sensitivity or dynamic range is simulated: there is no quantum
        efficiency, so every ray is detected with equal weight at every wavelength; no read
        noise, dark current, or shot noise, so repeating an exposure gives an identical
        answer; and no full well capacity, so a pixel never saturates, never blooms, and
        responds linearly without limit. There is no bit depth either — readings are
        continuous numbers, never quantised into counts — which means none of the
        full-well-versus-gain reasoning above can be demonstrated here.</p>
        <p>The sensor is one-dimensional, matching the tracer's 2D meridional plane, so
        there is no second transverse axis and no image in the ordinary sense: a
        “camera image” here is a line profile, not a picture. It is monochrome with no
        colour filter array, has no exposure time, no frame rate, and no shutter — global or
        rolling — so the rolling-shutter distortions and synchronisation problems that
        dominate real fast imaging cannot appear. Pixels are perfectly uniform, with no
        per-pixel gain or offset variation, no hot or blinking pixels, and no inter-pixel
        crosstalk, which is precisely the set of imperfections that separates camera
        technologies from one another in practice.</p>`,
    },
    related: ['detector', 'pmt', 'display', 'phaseplate', 'bs'],
    citations: [
      { label: 'N. Stuurman and R. D. Vale, “Impact of new camera technologies on discoveries in cell biology,” The Biological Bulletin 231(1), 5–13 (2016)', url: 'https://doi.org/10.1086/689587' },
      { label: 'G. Holst, “Scientific CMOS camera technology: a breeding ground for new microscopy techniques,” Microscopy and Analysis 28(1), S4–S12 (2014)', url: 'https://analyticalscience.wiley.com/content/article-do/scientific-cmos-camera-technology-breeding-ground-new-microscopy-techniques' },
      { label: 'R. Van den Eynde, A. Sandmeyer, W. Vandenberg, S. Duwé, W. Hübner, T. Huser, P. Dedecker and M. Müller, “Quantitative comparison of camera technologies for cost-effective super-resolution optical fluctuation imaging (SOFI),” Journal of Physics: Photonics 1, 044001 (2019)', url: 'https://doi.org/10.1088/2515-7647/ab36ae' },
      { label: 'R. F. Lyon and P. M. Hubel, “Eyeing the camera: into the next century,” Proc. IS&amp;T/SID 10th Color Imaging Conference, 349–355 (2002)', url: 'https://doi.org/10.2352/CIC.2002.10.1.art00064' },
    ],
    resources: [
      { label: 'Andor / Oxford Instruments — Dual Amplifier Dynamic Range (how the split-gain sCMOS readout works)', url: 'https://andor.oxinst.com/learning/view/article/dual-amplifier-dynamic-range' },
      { label: 'Hamamatsu — Photon counting and camera noise fundamentals', url: 'https://camera.hamamatsu.com/jp/en/learns_more/technical_guides.html' },
    ],
  },
  {
    type: 'phaseplate',
    summary: "Adds optical path across part of a beam without deflecting it, creating a spatial phase pattern that a supported interferometer can reveal.",
    title: 'Phase object',
    category: 'Specimens',
    realWorld: {
      html: `
        <p>Most of what a microscope is pointed at does not absorb light. A living cell in
        culture medium, a gas flow, a flame, a fibre being drawn, a layer of transparent
        polymer — all of them are close to perfectly clear. Shine light through and almost
        exactly as much comes out the other side, so a detector that measures intensity
        sees nothing at all. Such an object is called a <em>phase object</em>: it is
        invisible not because it fails to affect the light, but because everything it does
        happens in a quantity ordinary detection throws away.</p>
        <p>What it does affect is the arrival time. Light slows in a medium of refractive
        index <span class="w">n</span>, so a thickness <span class="w">t</span> of material
        with an index different from its surroundings advances or retards the wave that
        crosses it relative to the wave beside it. The accumulated optical path difference
        is</p>`,
      formulas: [
        { tex: '\\mathrm{OPD} = (n_{\\text{object}} - n_{\\text{medium}})\\, t', caption: 'Optical path difference written by a transparent object of thickness t.' },
        { tex: '\\Delta\\varphi = \\frac{2\\pi}{\\lambda}\\,\\mathrm{OPD}', caption: 'The phase shift that path difference corresponds to, at vacuum wavelength λ.' },
      ],
      html2: `
        <p>The numbers involved are small and stubbornly invisible. A typical cell is
        perhaps 5&nbsp;µm thick with an index around 1.37 in medium of index 1.33, giving
        an OPD near 0.2&nbsp;µm — well under half a wavelength of green light. No amount of
        contrast stretching recovers it from an intensity image, because the intensity
        image genuinely does not contain it.</p>
        <p>Every technique for seeing such an object works the same way underneath:
        interfere the light that passed through it with a reference that did not, so the
        phase difference becomes a difference in brightness. Two beams of intensity
        <span class="w">I₁</span> and <span class="w">I₂</span> meeting with a phase
        difference <span class="w">Δφ</span> give</p>`,
      formulas2: [
        { tex: 'I = I_1 + I_2 + 2\\sqrt{I_1 I_2}\\,\\cos\\Delta\\varphi', caption: 'Two-beam interference: the cross term is what carries the phase into intensity.' },
      ],
      html3: `
        <p>Frits Zernike built the first practical instrument on exactly this idea. His
        phase-contrast microscope splits the light a specimen scatters from the light that
        passes it undisturbed, retards one against the other by a quarter wave in a ring
        etched into a glass plate at the back focal plane, and lets them recombine — turning
        a phase object into a bright-and-dark image without staining or killing it. It won
        the 1953 Nobel Prize in Physics and remains the reason live-cell microscopy is
        possible at all${cite(1)}.</p>
        <p>The same principle scales far beyond a microscope. Differential interference
        contrast interferes each point of the specimen with a slightly sheared copy of
        itself, so the image reports the phase <em>gradient</em>. Quantitative phase imaging
        recovers the OPD map as a calibrated number per pixel, which for a cell of known
        index is essentially a dry-mass measurement. And a Mach–Zehnder interferometer with
        a wind tunnel in one arm turns the density field of a shock wave into countable
        fringes${cite(2)} — the technique that made compressible flow visible long before
        computational fluid dynamics.</p>
        <p>The practical rule in every one of these is the same. A phase object shifted by a
        whole wavelength is indistinguishable from no object at all, because the wave
        recombines exactly as it started. Contrast is maximised near half a wave, where the
        recombination is fully destructive, and that is the condition instruments are
        designed around.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The Phase object writes optical path across the beam without bending it. It has
        no index and no thickness to configure; it is specified directly by the quantity
        that matters, the peak path difference it adds, and by how that path is distributed
        across its clear aperture. Four profiles are available:</p>
        <ul>
          <li><strong>Central bar</strong> — the middle third of the aperture retarded, the
          rest untouched. A phase-contrast test object, and the default.</li>
          <li><strong>Wedge</strong> — path rising linearly from one edge to the other, the
          classic tilted-plate fringe generator.</li>
          <li><strong>Step</strong> — half the aperture retarded, half clear.</li>
          <li><strong>Curved</strong> — quadratic, thickest at the centre and falling to
          zero at both edges, like a lenslet or a droplet.</li>
        </ul>
        <p>Each ray crossing the plate picks up the path its own crossing point calls for,
        so the phase written across the beam is a real spatial pattern rather than a single
        number. Recombine that arm against a reference and the pattern becomes intensity —
        which is the whole reason the element exists. The default is a central bar of
        0.27&nbsp;µm, half a wave at 532&nbsp;nm: the phase-contrast condition.</p>`,
      formulas: [
        { tex: 'N_{\\text{fringes}} = \\frac{\\mathrm{OPD}_{\\text{peak}}}{\\lambda}\\times\\frac{d_{\\text{beam}}}{d_{\\text{aperture}}}', caption: 'What the inspector reports as “Fringes across the beam”: only the illuminated part of the profile is written onto the light.' },
      ],
      html2: `
        <p>Two behaviours surprise people, and both are real optics rather than
        simplifications.</p>
        <p><strong>The profile spans the clear aperture, not the beam.</strong> A narrow
        beam through a wide wedge samples only a short section of the ramp and picks up an
        almost uniform delay — a piston, not a tilt, and pistons produce no fringes. Match
        the aperture to the beam and the full profile is written. The inspector's “Fringes
        across the beam” readout uses the span the trace actually lit, so it reports what
        the light picks up rather than what the plate could write.</p>
        <p><strong>Some settings move a port total and some cannot, and the difference is
        not about strength.</strong> Averaging the two-beam formula across the beam leaves
        the port at half the light plus a term that swings with the reference arm, and the
        size of that swing is the length of the mean phasor of the written phase —
        <span class="w">|⟨e<sup>iΔφ(u)</sup>⟩|</span> over the illuminated aperture. When
        the phases written across the beam cancel as a phasor, the total is pinned at half
        the light however the reference is set, and the fringes merely slide sideways
        underneath an unchanging number.</p>
        <p>That happens at particular settings rather than for particular profiles. A wedge
        spanning exactly one whole fringe cancels, and so does one spanning two, or twenty;
        but the same wedge at <em>half</em> a fringe swings harder than anything else here,
        between 0.19 and 0.81 of the input. A half-aperture step cancels when its step is
        exactly half a wave, and swings once it is not. The central bar is asymmetric — a
        third of the beam against two thirds — so it swings by a third, between 0.67 and
        0.33, which is why it makes the most legible default. When the current setting
        genuinely cannot move the total, the readout says <em>total stays put, read the
        profile</em> rather than leaving the element looking inert.</p>
        <p>The added path is genuine, not a bookkeeping phase: a pulse crossing the plate
        arrives later by OPD/c, which a photodetector or autocorrelator downstream will
        report. And on its own the element is exactly as invisible as its physical
        counterpart — put a detector straight after it at any setting and the reading is
        unchanged. It takes a reference arm to reveal it.</p>`,
      limitations: `<p>This is a pure phase screen. It has no absorption and, more
        significantly, no refraction: a real transparent object with an index step both
        delays light <em>and</em> bends it, and a strong phase gradient deflects a ray by an
        angle this element does not apply. The rays leave exactly parallel to how they
        arrived, carrying only the added path.</p>
        <p>The profile is one-dimensional across the aperture, matching the tracer's 2D
        meridional plane — there is no second transverse axis, so a true 2D phase map such
        as a real cell presents cannot be authored. The four shapes are fixed; arbitrary
        OPD maps, measured phase data, and the Zernike quarter-wave <em>ring</em> at a back
        focal plane are not available, so the phase-contrast <em>microscope</em> cannot be
        reproduced as an instrument even though the physics it exploits is here.</p>
        <p>The path difference is specified in micrometres and held fixed across
        wavelength, which correctly makes the resulting phase scale as 1/λ but means the
        element carries no material dispersion of its own: a real object's index varies with
        wavelength and its OPD varies with it. Nothing scatters, and there is no partially
        coherent imaging theory — the fringes come from the tracer's coherent recombination,
        so the contrast a real instrument loses to finite condenser aperture and source
        extent is not modelled.</p>`,
    },
    related: ['sample', 'stage', 'camera', 'bs', 'delayline'],
    citations: [
      { label: 'F. Zernike, “How I discovered phase contrast,” Science 121(3141), 345–349 (1955) — the Nobel lecture account of the method', url: 'https://doi.org/10.1126/science.121.3141.345' },
      { label: 'W. Merzkirch, “Flow Visualization,” 2nd ed., Academic Press (1987) — interferometric density measurement in compressible flow', url: 'https://www.sciencedirect.com/book/9780124913516/flow-visualization' },
    ],
    resources: [
      { label: 'Nikon MicroscopyU — Introduction to Phase Contrast Microscopy', url: 'https://www.microscopyu.com/techniques/phase-contrast/introduction-to-phase-contrast-microscopy' },
      { label: 'RP Photonics Encyclopedia — Optical Path Length', url: 'https://www.rp-photonics.com/optical_path_length.html' },
    ],
  },
  {
    type: 'spectrometer',
    summary: "Reports the wavelength range, centre wavelength, and bandwidth of arriving light, with a plotted spectrum for comparing sources and spectral filtering.",
    title: 'Spectrometer',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A spectrometer answers one question: how is this light's power distributed
        across wavelength? That is enough to characterise a laser or an LED, to check the
        channels of a wavelength-division-multiplexed link and their signal-to-noise
        ratios, to measure a component's transmission by comparing spectra taken with and
        without it, and to read the wavelength-dependent gain and noise figure of a fibre
        amplifier${cite(1)}.</p>
        <p>What is worth knowing is that instruments answering that one question are built
        on several quite different principles, and the principle decides what the
        instrument is good at${cite(1)}.</p>
        <h3>Spectrograph</h3>
        <p>A grating disperses the light and a detector array — a photodiode array, or a
        linear CCD — catches all the wavelengths at once. Nothing moves, so acquisition is
        fast, and the resolution is set by the detector rather than by the optics. The
        costs are that spatially resolving detectors exist only for limited spectral
        regions, poorly into the infrared, and that stray light inside the instrument caps
        the dynamic range${cite(1)}. This is the compact instrument most people mean by
        "a spectrometer", and the pattern behind the small, inexpensive designs that put a
        grating and a scanning reflector in a package a few centimetres
        across${cite(3)}.</p>
        <h3>Scanning monochromator</h3>
        <p>Rather than catching every wavelength at once, send the light through a tunable
        bandpass filter and measure the transmitted power with a single detector, sweeping
        the filter across the range of interest${cite(1)}. The filter is a grating
        monochromator — Czerny–Turner, typically — turned by a precise motor, and the
        resolution is set by its slit width and grating.</p>
        <p>This is how high-performance instruments are built, and the reason is dynamic
        range. One monochromator manages perhaps 30&nbsp;dB, because strong light at one
        wavelength scatters inside it and lifts the reading everywhere else. Two in series,
        held on the same wavelength, reach beyond 70&nbsp;dB${cite(1)}. The price is time:
        a sweep takes longer for finer resolution, and longer again for more sensitivity.</p>
        <h3>Fourier transform</h3>
        <p>A Michelson interferometer measures something else entirely — the output power
        against arm-length difference — and Fourier transforms it${cite(1)}. Monochromatic
        light gives a sinusoid whose period is the wavelength, which is how a wavemeter
        works. Here the resolution is set by how far the arm was scanned, not by any slit:
        the wavenumber resolution is simply the inverse of the path-difference range, so a
        15&nbsp;mm scan gives about 10&nbsp;GHz, roughly 0.03&nbsp;nm at 1&nbsp;µm${cite(1)}.</p>
        <p>Its weakness is instructive. A strong line does not produce a perfectly clean
        sinusoid, and the noise on it transforms into a background spread across the whole
        spectrum — so sensitivity to a weak line gets <em>worse</em> when a strong one is
        present, and no amount of extra scan range fixes it. Dynamic range lands around
        30–40&nbsp;dB${cite(1)}.</p>
        <h3>Acousto-optic</h3>
        <p>A diffraction grating is not the only way to disperse light. A Bragg cell driven
        by a surface acoustic wave diffracts each optical frequency to its own angle, and
        integrated-optic spectrum analysers were built on exactly that — a guided wave
        interacting with a surface acoustic wave on a single chip${cite(5)}. The same
        interaction, run as a filter rather than as a disperser, is the
        <a href="../aotf/">AOTF</a>.</p>`,
      formulas: [
        { tex: '\\text{PSD}(\\lambda) = \\frac{P_{\\text{measured}}}{\\text{RBW}}', caption: 'Power spectral density is the measured power divided by the resolution bandwidth the instrument was set to. It is the honest vertical axis, and the one that lets a narrow line and a broad band be compared.' },
      ],
      html2: `
        <p>That division is subtler than it looks, and it is the single most common way of
        misreading a spectrum. An analyser's vertical axis often shows measured power, not
        power spectral density${cite(1)}. Converting between them means dividing by the
        resolution bandwidth — but the calibration is usually done for quasi-monochromatic
        light, and when the bandwidth is quoted as a full width at half maximum, how well
        power-divided-by-bandwidth matches the true density depends on the shape of the
        instrument's filter${cite(1)}. Log scales in dBm are common precisely because the
        interesting range spans orders of magnitude.</p>
        <p>One warning from the same source is worth repeating: a spectrum analyser is not
        the instrument to measure optical power with. Coupling efficiencies in the delivery
        path are rarely known well enough. Use a <a href="../powermeter/">power
        meter</a>${cite(1)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The Spectrometer reports the centre wavelength, the detected range, the
        bandwidth, and a plotted spectrum of everything reaching its face. Wire it to a
        <a href="../display/">Detector screen</a> to see the spectrum drawn.</p>
        <p>Its vertical axis offers exactly the choice above. <strong>Spectral density</strong>
        is the honest one — power per nanometre, so a band's height does not depend on how
        finely it happened to be sampled. Light from several sources is weighed by the watts
        each one delivers, so a 1&nbsp;W pump stands a million times taller than a 1&nbsp;µW
        seed beside it; when a source has no power setting there are no watts to compare,
        and each source counts by the share of its own emission that arrives. It carries the consequence that makes real
        instruments awkward too: a laser line has no width of its own, so it is spread over
        a nominal 0.1&nbsp;nm to give it a height at all, and it then towers over any
        continuum beside it. That is what a real spectrometer shows, and it is useless when
        the point is to see a weak Raman line next to its own pump — so
        <strong>relative</strong> mode scales each source to its own peak instead.</p>
        <p>Two behaviours are worth knowing because they were built deliberately.
        <strong>Bands that do not touch stay apart.</strong> One source can arrive carrying
        several disjoint bands — an <a href="../aotf/">AOTF</a> selecting three lines out of
        a supercontinuum is the standard case — and each is measured and drawn on its own,
        rather than being summarised across the gaps between them into a single smear.
        Overlapping passbands are one band, correctly, and the grid inside it is fine enough
        to keep whatever structure it has: several narrow lines cutting a pulsed laser's
        envelope come back as separate peaks whose heights still trace that envelope.</p>
        <p>And <strong>the axis is sized from the measurement</strong>, spanning whatever
        clears a thousandth of each feature's own peak. Per feature, not against one global
        maximum — otherwise a line's towering density would push a perfectly real broadband
        source off the plot for the crime of sharing a detector with a laser. A manual range
        is available when a fixed window is wanted.</p>`,
      formulas: [],
      limitations: `<p>This is not an instrument, it is a readout. There is no
        monochromator, no slit, and so no resolution bandwidth: a real spectrometer shows
        the true spectrum convolved with its own filter function, and reports something
        broader than reality for anything narrower than that filter. Here the modelled
        spectrum is reported directly. Nothing sets a sweep time, and there is no
        distinction between a spectrograph, a scanning instrument and a Fourier-transform
        one — all of which would answer differently.</p>
        <p>There is no dynamic range and no noise floor. Stray light does not exist, so the
        30&nbsp;dB that limits a single monochromator and the 30–40&nbsp;dB that limits a
        Fourier-transform instrument have no counterpart, and a weak line beside a strong one
        is read as easily as if it were alone — which is precisely the measurement real
        instruments find hardest. There is no logarithmic or dBm scale.</p>
        <p>The plotted samples are a display budget, not a physical resolution, and
        wavelengths are keyed to 0.1&nbsp;nm, so two lines closer together than that are
        reported as one. Readings are fractions of a source's emitted power rather than
        absolute values in watts; for power, use the <a href="../powermeter/">power
        meter</a>, which is the advice for real instruments too.</p>`,
    },
    related: ['detector', 'display', 'aotf', 'grating', 'powermeter'],
    citations: [
      { label: '“Optical Spectrum Analyzers,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/optical_spectrum_analyzers.html' },
      { label: 'Optical spectrum analyzer — ScienceDirect Topics (engineering overview)', url: 'https://www.sciencedirect.com/topics/engineering/optical-spectrum-analyzer' },
      { label: 'J. A. Moon et al., “Optical spectrum analyzer,” US patent 7,253,897 B2, Cidra Corp (granted 2007) — a compact dual-pass grating analyser with a pivoting reflector and reference mirrors', url: 'https://patents.google.com/patent/US7253897B2/en' },
      { label: 'Review article, Review of Scientific Instruments 94(8), 081501 (2023)', url: 'https://pubs.aip.org/aip/rsi/article/94/8/081501/2905189' },
      { label: 'M. Barnoski, B.-U. Chen, T. Joseph, J. Lee and O. Ramer, “Integrated-optic spectrum analyzer,” IEEE Transactions on Circuits and Systems 26(12), 1113–1124 (1979) — a Bragg analyser built from a guided wave and a surface acoustic wave', url: 'https://ieeexplore.ieee.org/abstract/document/1084599' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spectrometers', url: 'https://www.rp-photonics.com/spectrometers.html' },
      { label: 'RP Photonics Encyclopedia — Wavemeters', url: 'https://www.rp-photonics.com/wavemeters.html' },
    ],
  },

  {
    type: 'polarimeter',
    summary: "Reports the polarization of arriving light using normalized Stokes parameters and a visual state display, for comparing linear, elliptical, circular, and unpolarized illumination.",
    title: 'Polarimeter',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>Polarization is the direction the electric field oscillates in as light
        travels. Describing it fully means describing an <strong>ellipse</strong> — the
        figure the field vector traces out in the plane transverse to propagation — with its
        orientation, its ellipticity, and its handedness. The trouble is that this ellipse is
        an amplitude description, and amplitude is not something a detector can see. Detectors
        respond to intensity, so the ellipse "can neither be observed nor
        measured"${cite(1)} directly.</p>
        <p>George Gabriel Stokes solved this in 1852 by describing the polarization state
        with four quantities that are all <em>intensities</em>, and so all measurable. The
        <strong>Stokes parameters</strong> are, in the modern convention:</p>`,
      formulas: [
        { tex: '\\begin{aligned} S_0 &= I_{0°} + I_{90°} &&\\text{total intensity} \\\\ S_1 &= I_{0°} - I_{90°} &&\\text{horizontal vs. vertical} \\\\ S_2 &= I_{45°} - I_{135°} &&\\text{diagonal vs. anti-diagonal} \\\\ S_3 &= I_{\\text{RCP}} - I_{\\text{LCP}} &&\\text{right vs. left circular} \\end{aligned}', caption: 'Each parameter is a difference of two intensities through opposite analyzers, which is exactly why the set is measurable when the polarization ellipse is not. S₀ is the total power; the other three say how it is distributed between each pair of opposite states.' },
      ],
      html2: `
        <p>Dividing the last three by <span class="w">S₀</span> gives normalized parameters
        <span class="w">s₁, s₂, s₃</span>, each between −1 and +1, and these are the Cartesian
        coordinates of a point on or inside the <strong>Poincaré sphere</strong>. The equator
        holds every linear state, the poles the two circular ones, and everything between is
        elliptical. A lossless waveplate does not change how polarized the light is, only
        which state it is in, so it moves the point around the surface — which is why the
        sphere is such a natural way to think about retarders.</p>
        <p>The radius of that point is the <strong>degree of polarization</strong>:</p>`,
      formulas2: [
        { tex: 'P = \\frac{\\sqrt{S_1^{\\,2} + S_2^{\\,2} + S_3^{\\,2}}}{S_0}, \\qquad 0 \\le P \\le 1', caption: 'P = 1 is fully polarized (a point on the surface), P = 0 is unpolarized (the centre), and anything between is partially polarized. Crucially, S₁² + S₂² + S₃² < S₀² is possible — a fact no single polarization ellipse can express.' },
      ],
      html3: `
        <p>That last point is what makes the Stokes description more than a change of
        notation. Unpolarized light is not one state; it is an <em>incoherent mixture</em> of
        states, and mixtures add as Stokes vectors. Two equally strong orthogonal beams
        superposed give <span class="w">S₁ = S₂ = S₃ = 0</span> with
        <span class="w">S₀</span> unchanged: the sphere's centre, genuinely unpolarized. No
        single ellipse can represent that, which is why real sources — sunlight, a lamp, an
        LED — need the Stokes formalism and not the ellipse.</p>

        <h3>Measuring the four parameters</h3>
        <p>A polarimeter is whatever apparatus turns the four definitions above into four
        numbers. The <strong>classical method</strong> follows them almost literally: send the
        beam through a rotatable linear polarizer onto a power meter and record the
        transmitted intensity at a few analyzer angles. With the analyzer at
        <span class="w">θ</span> and an optional waveplate of retardance
        <span class="w">φ</span> in front of it, the transmitted intensity
        is${cite(1)}</p>`,
      formulas3: [
        { tex: 'I(\\theta, \\varphi) = \\tfrac{1}{2}\\left(S_0 + S_1\\cos 2\\theta + S_2 \\sin 2\\theta \\cos\\varphi + S_3 \\sin 2\\theta \\sin\\varphi \\right)', caption: 'Three measurements with no waveplate (θ = 0°, 45°, 90°) give S₀, S₁ and S₂; a fourth with a quarter-wave plate inserted (φ = 90°, fast axis at 0°) at θ = 45° gives S₃, since S₃ = 2I(45°, 90°) − S₀. The sign of the S₃ term follows this app\'s convention, S₃ > 0 for right circular (Born and Wolf); under the opposite handedness convention the term changes sign.' },
      ],
      html4: `
        <p>It works, but Schaefer and colleagues list its weaknesses plainly${cite(1)}: the
        analyzer has to be aligned accurately at each angle, the waveplate has to be inserted
        and aligned for the last reading, inserting it absorbs light and so changes the very
        equations being used, and only four data points are taken — so a single bad reading
        has nothing to average against.</p>
        <p>The <strong>rotating quarter-wave plate method</strong> fixes all four at once. Put
        the waveplate <em>first</em> and rotate it through an angle
        <span class="w">θ</span>, keep the analyzer fixed, and record intensity continuously.
        Nothing is inserted or removed mid-measurement, only one element moves, and the
        transmitted intensity becomes a truncated Fourier series${cite(1)}:</p>`,
      formulas4: [
        { tex: 'I(\\theta) = \\tfrac{1}{2}\\left(A + B\\sin 2\\theta + C\\cos 4\\theta + D\\sin 4\\theta\\right), \\qquad \\begin{aligned} S_0 &= A - C & S_1 &= 2C \\\\ S_2 &= 2D & S_3 &= -B \\end{aligned}', caption: 'All four parameters fall out of the harmonic content of one continuous scan, with the analyzer at 0°. S₃ = −B in this app\'s convention (S₃ > 0 right circular); under the opposite handedness convention it reads S₃ = B. Because the highest term is the fourth harmonic, Nyquist requires at least eight samples per rotation — and in practice many more are taken and least-squares fitted, so every point improves the result instead of one point being decisive.' },
      ],
      html5: `
        <p>Thorlabs have a short build video that walks through both methods on a real bench,
        with a polarizer, a quarter-wave plate and a power meter, and shows the actual mounts
        and the data reduction${cite(2)} — a good companion to the algebra above if you intend
        to assemble one.</p>
        <p>Commercial polarimeters mostly avoid moving parts altogether: a division-of-amplitude
        instrument splits the beam into four paths with fixed analyzers and reads all four
        detectors at once, and rotating-waveplate designs are still common where speed matters
        less than cost. Polarimetry underpins fiber and telecom monitoring, stress birefringence
        measurement in glass and plastics, ellipsometry for thin-film thickness, remote sensing,
        and polarization-resolved microscopy of ordered biological structure such as collagen.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Every ray in OpticalSetup carries a normalized Stokes vector, and the polarization
        elements transform it exactly as the Poincaré-sphere picture says they should. A
        <a href="../polarizer/">polarizer</a> projects onto its axis by Malus's law in Stokes
        form, and a <a href="../qwp/">waveplate</a> rotates the vector about the axis set by
        its own fast axis, through an angle equal to its retardance. Prepared states land
        where they should: a linear source reads
        <span class="w">(1, 0, 0)</span>, the same beam through a quarter-wave plate at 45°
        reads <span class="w">(0, 0, 1)</span> — right circular — and at 22.5° reads
        <span class="w">(0.5, 0.5, 0.707)</span>, still fully polarized.</p>
        <p>The polarimeter reports <span class="w">S₀</span> as the power that arrives, in
        watts (in the tracer's relative units when a source has no power setting), the other
        three in the same unit, each to two decimals, the degree of polarization, and a plain
        description of the state, and it plots that state on a Poincaré sphere, small on its
        detector screen and larger in the inspector. The sphere is seen obliquely, with
        <span class="w">+S₁</span> (linear 0°) coming out of the page to the lower left,
        <span class="w">+S₂</span> (linear 45°) to the right and <span class="w">+S₃</span>
        (right circular) up; a state behind the centre is drawn hollow, and a dashed drop to
        the equator shows how far it lies above or below it. It gets those from the mean of every ray
        landing on its face, weighed by the watts each source delivers — which means
        <strong>partially polarized and unpolarized light are representable</strong>. A ray from
        an unpolarized source such as an LED counts as the centre of the sphere. Two equally
        strong counter-polarized beams on one face average to that centre and are correctly
        reported as unpolarized, with <span class="w">S₀</span> undiminished; a 3 mW LED beside a
        1 mW laser polarized at 0° reads <span class="w">(0.25, 0, 0)</span>, “Partly linear 0°”.</p>

        <h3>The instrument is a shortcut, not a separate physics</h3>
        <p>This element does not measure anything: it reads out a vector the tracer has been
        carrying all along. The measurement it stands in for can nevertheless be performed
        properly on the bench, out of ordinary parts, because the polarizer really does
        implement <span class="w">I = ½(S₀ + S₁cos2θ + S₂sin2θ)</span> — the same equation the
        classical method inverts.</p>
        <p>Both published methods have been checked against it. Building the classical
        four-intensity measurement out of a polarizer, a quarter-wave plate and a plain
        <a href="../detector/">photodetector</a>, then applying
        <span class="w">S₀ = I(0°)+I(90°)</span> and the rest, with the signs above, recovers the polarimeter's own
        numbers to better than one part in 10¹⁵. So does the rotating-waveplate method:
        sixteen intensities through a rotating quarter-wave plate and a fixed analyzer,
        Fourier-analyzed into <span class="w">A, B, C, D</span>, give back the same Stokes
        vector. Both are locked in as regression tests, so the shortcut and the honest
        measurement cannot drift apart.</p>`,
      limitations: `<p>Waveplates here are perfectly achromatic: a quarter-wave plate applies
        exactly 90° of retardance at 405&nbsp;nm and at 1550&nbsp;nm alike. A real waveplate is
        quarter-wave only near its design wavelength, with retardance scaling roughly as
        1/λ, so a genuine polarimeter's calibration is wavelength-specific and this one's is
        not. Polarizers are ideal too — perfect extinction on one axis, no leakage, no
        wavelength dependence, and no insertion loss beyond the projection itself, so the
        "inserting the waveplate absorbs light" problem that motivates the rotating method
        cannot be reproduced here.</p>
        <p>Nothing depolarizes. Scattering, stress birefringence, thermal effects and
        multimode fiber all scramble polarization in reality; here the only route to a
        partially polarized reading is incoherently mixing distinct beams on one detector
        face. There is no Mueller-matrix generality either: elements apply their specific
        transformations rather than an arbitrary 4×4 matrix, so diattenuation and
        depolarization cannot be authored as element properties.</p>
        <p>The readout itself is noiseless and instantaneous — no detector noise, no analyzer
        misalignment, no waveplate retardance error, and none of the systematic
        error budget that dominates real polarimetry. And because the tracer works in a 2D
        meridional plane, the Stokes vector is carried as an abstract state attached to rays
        rather than as a field orientation in three dimensions; it is exact within that model,
        but it is not a full vector-field treatment.</p>`,
    },
    related: ['polarizer', 'qwp', 'hwp', 'pbs', 'detector'],
    citations: [
      { label: 'B. Schaefer, E. Collett, R. Smyth, D. Barrett and B. Fraher, “Measuring the Stokes polarization parameters,” American Journal of Physics 75(2), 163–168 (2007)', url: 'https://doi.org/10.1119/1.2386162' },
      { label: 'Thorlabs Insights — “Build a Polarimeter to Find Stokes Values, Polarization State (Viewer Inspired)” (YouTube, 2021): both the classical and rotating-waveplate methods built on a real bench', url: 'https://www.youtube.com/watch?v=pR4r7gMyN5U' },
    ],
    resources: [
      { label: 'Stokes parameters — Wikipedia', url: 'https://en.wikipedia.org/wiki/Stokes_parameters' },
      { label: 'RP Photonics Encyclopedia — Polarization of Light', url: 'https://www.rp-photonics.com/polarization_of_light.html' },
    ],
  },
  {
    type: 'autocorrelator',
    summary: "Calculates an intensity autocorrelation and infers pulse duration using a selected pulse-shape assumption, for examining temporal broadening and the limits of duration estimates.",
    title: 'Autocorrelator',
    category: 'Detectors',
    realWorld: {
      html: `
        <p>A femtosecond pulse cannot be timed by anything electronic. The fastest
        photodiodes and sampling oscilloscopes reach a few picoseconds; a 100&nbsp;fs pulse
        is two orders of magnitude shorter than that, and no detector exists whose response
        is short enough to resolve it${cite(1)}. The way out is to stop looking for a faster
        clock and instead use the pulse to measure itself.</p>
        <p>That is what an autocorrelator does. A beam splitter makes two copies of the
        incoming pulse; one travels through a variable delay line; the two are then brought
        together in a medium with a &chi;<sup>(2)</sup> nonlinearity — typically a thin
        second-harmonic crystal — where they mix only while they physically overlap in
        time${cite(1)}. Sum-frequency light appears at a new, shorter wavelength, and its
        power depends on how much of the two envelopes coincide. Sweep the delay, record
        that power, and the resulting curve — the autocorrelation trace — is about as wide as the
        pulse is long. Nothing in the detection chain needs to be fast: the photodiode only
        has to read an <em>average</em> power for each delay setting, because a mode-locked
        laser supplies a regular train of nominally identical pulses${cite(1)}.</p>
        <h3>Intensity autocorrelation</h3>
        <p>In the standard arrangement the two copies cross at a small angle in the crystal,
        so the sum-frequency beam leaves along its own direction, between the two inputs.
        Because that beam only exists where the pulses overlap, the signal falls to zero at
        large delay: the measurement is <strong>background-free</strong>${cite(1)}, and this
        non-collinear geometry is what gives an intensity autocorrelator its high dynamic
        range${cite(2)}. The trace it records is</p>`,
      formulas: [
        { tex: 'I_{\\mathrm{ac}}(\\tau)=\\int_{-\\infty}^{\\infty} P(t)\\,P(t+\\tau)\\,\\mathrm{d}t', caption: 'The intensity autocorrelation: the optical power of the pulse multiplied by a delayed copy of itself, integrated over time, as a function of the delay τ set by the moving arm.' },
      ],
      html2: `
        <h3>Why the trace is always wider than the pulse</h3>
        <p>Look at that integral at zero delay: the two copies sit exactly on top of one
        another and the product is maximal. Now shift by a delay smaller than the pulse
        duration. The overlap has shrunk, but it has not vanished — the trailing part of one
        copy is still sitting on the leading part of the other, so a real signal is still
        produced. Only when the delay exceeds roughly the pulse length does the product
        finally go to zero. The curve cannot collapse to something narrower than the pulse,
        and this is not an instrumental defect that better optics would remove; it is a
        property of the operation.</p>
        <p>Made exact, the statement is about second moments: correlating a function with
        itself <strong>doubles the variance</strong>, so the root-mean-square width of the
        trace is larger than the pulse's by exactly &radic;2 &mdash; for every envelope,
        with no assumption at all. Full width at half maximum, which is what an instrument
        actually reads off, is the shape-dependent one. It is worth knowing that the
        broadening can vanish entirely under that measure: a rectangular pulse of width
        <em>T</em> has a triangular autocorrelation whose FWHM is also <em>T</em>, even
        though its rms width has still grown by &radic;2. For the smooth envelopes real
        mode-locked lasers produce, the trace is genuinely wider.</p>
        <p>How much wider depends on the shape of the envelope. For a Gaussian pulse the
        autocorrelation is itself Gaussian and about <strong>1.41 times</strong> wider —
        exactly &radic;2, because Gaussian widths add in quadrature and
        &radic;(&tau;&sup2;&nbsp;+&nbsp;&tau;&sup2;)&nbsp;=&nbsp;&radic;2&nbsp;&tau;${cite(1)}. For a sech² pulse, the shape most
        mode-locked oscillators actually produce, the pulse duration is about
        <strong>0.65 times</strong> the width of the trace${cite(1)} — a factor of roughly
        1.543 the other way. So the instrument never reports a duration directly. It reports
        a trace width, and someone must divide out a <em>deconvolution factor</em>:</p>`,
      formulas2: [
        { tex: '\\tau_{\\mathrm{p}}=\\frac{\\Delta\\tau_{\\mathrm{ac}}}{k},\\qquad k_{\\mathrm{Gauss}}=\\sqrt{2}\\approx 1.414,\\qquad k_{\\mathrm{sech}^2}\\approx 1.543', caption: 'The pulse duration is the measured autocorrelation FWHM divided by a factor that depends entirely on the pulse shape you assume it has.' },
      ],
      html3: `
        <p>And there is the catch that defines the technique. The factor depends on a shape
        the measurement itself cannot establish. Gaussian and sech² traces do not look
        dramatically different, so fitting one to the data is a sanity check rather than a
        proof${cite(1)}. Yet the two factors differ by 9%, so assuming the wrong one puts
        the answer out by 9% before any other error is counted — and for genuinely odd pulse
        shapes, by far more. A quoted "150&nbsp;fs, assuming sech²" is an honest reading;
        a quoted "150&nbsp;fs" is an incomplete one.</p>
        <h3>What an autocorrelation cannot tell you</h3>
        <p>The deeper limitation is structural: <strong>the autocorrelation trace is always
        symmetric about zero delay, even when the pulse is not</strong>${cite(1)}. Swapping
        <em>t</em>&nbsp;&rarr;&nbsp;&minus;<em>t</em> in the integral leaves it unchanged, so a pulse with a steep rise and a slow
        decay produces exactly the same trace as its mirror image. The direction of time is
        simply not in the data${cite(2)}. Neither is the phase: an intensity autocorrelation
        responds only to optical power, so it carries no information about chirp, and
        different pulses can yield indistinguishable traces${cite(1,3)}. Usefully, the
        symmetry works as a diagnostic in reverse — an <em>asymmetric</em> trace means a
        misaligned autocorrelator, not an asymmetric pulse${cite(1)}.</p>
        <p>Noise makes this worse in a specific and notorious way. When a laser is not
        mode-locking cleanly, each pulse in the train differs from the last, and the
        averaged trace can show a narrow spike sitting on a much broader pedestal. Taking
        that spike as the pulse duration is wrong: it is a <strong>coherent
        artifact</strong>, and in such a situation the trace conveys very little about the
        real pulse${cite(1,5)}. A distorted train can look like a beautifully short
        pulse.</p>
        <h3>Interferometric autocorrelation</h3>
        <p>Send the two copies collinearly instead — same path, same polarization — and they
        interfere before the crystal sees them. The recorded signal then resolves the
        optical fringes: successive constructive peaks are one optical period apart on the
        delay axis, which in a double-pass arm is reached by moving the mirror only half a
        wavelength, since the mirror changes the path twice over${cite(1)}. Plots are
        labelled in both coordinates, so it is worth checking which one an axis
        means:</p>`,
      formulas3: [
        { tex: 'I_{\\mathrm{iac}}(\\tau)=\\int \\bigl(E(t)+E(t+\\tau)\\bigr)^{4}\\,\\mathrm{d}t', caption: 'The interferometric (fringe-resolved) autocorrelation. Because the fields add before being squared twice, perfect constructive interference gives four times the intensity and sixteen times the second-harmonic signal — against a background of twice that from one arm alone.' },
      ],
      html4: `
        <p>That arithmetic gives the technique its built-in alignment check: a properly
        aligned interferometric autocorrelator always produces a trace whose peak is exactly
        <strong>eight times</strong> its wings${cite(1)}. If the fringes are averaged out,
        as they are for longer pulses, the ratio becomes 3:1 rather than 4:1, because the
        oscillation is not sinusoidal${cite(1)}. Unlike the intensity version, this trace
        <em>is</em> sensitive to chirp — although a chirped pulse's duration is
        underestimated if one simply reads off the width, and post-processing methods such as
        MOSAIC exist to make the chirp legible${cite(1)}. The collinear geometry avoids the
        geometric smearing that a crossing angle causes, which is why interferometric designs
        dominate at the few-femtosecond end${cite(1,2)}.</p>
        <h3>Practical variants</h3>
        <p><strong>Scanning versus single-shot.</strong> Most traces are built from many
        pulses, one or more per delay setting, which quietly assumes the train is regular —
        fine for a mode-locked oscillator, unreliable for a low-repetition-rate amplifier.
        A single-shot autocorrelator instead focuses with a <em>cylindrical</em> lens so that
        position across the crystal maps to delay, and reads the whole trace off a camera
        from one pulse${cite(1)}. Scanning units suit stable high-rate trains; single-shot
        units are what a 10&nbsp;Hz or 1&nbsp;kHz amplifier needs, and the only way to see
        shot-to-shot fluctuation${cite(1)}.</p>
        <p><strong>Two-photon detectors.</strong> A photodiode with a band gap too large to
        absorb the light linearly still responds through two-photon absorption, which is
        itself the required nonlinearity — so the crystal disappears entirely, and with it
        the phase-matching alignment${cite(1)}. LEDs run backwards as detectors work
        too${cite(1)}. These are the compact, nearly alignment-free instruments, at the cost
        of sensitivity: quoted as the product of average and peak power, a TPA head reaches
        around 10<sup>&minus;2</sup>&nbsp;W&sup2; where a photomultiplier-based unit reaches
        10<sup>&minus;6</sup>&nbsp;W&sup2;${cite(2)}.</p>
        <p><strong>Dynamic range.</strong> Weak pedestals and satellite pulses — a
        speciality of mode-locked fiber lasers — need far more range than a standard trace
        offers. Type-II phase matching, two-frequency chopping with lock-in detection, and
        photomultiplier detection push background-free measurements to 80 or even
        100&nbsp;dB${cite(1)}. A third-order autocorrelator, mixing the light with its own
        second harmonic, breaks the symmetry altogether and can distinguish a pre-pulse from
        a post-pulse — at much lower sensitivity${cite(1)}.</p>
        <p><strong>When to stop autocorrelating.</strong> Below about 10&nbsp;fs the
        phase-matching bandwidth of even a very thin crystal becomes the limit, and
        frequency-resolved optical gating (FROG) and spectral phase interferometry (SPIDER)
        are both more accurate and able to return the phase the autocorrelation discards
        ${cite(1,3,6)}. FROG is in one sense just an autocorrelator that spectrally resolves
        its output — spectrum versus delay instead of energy versus delay — and that one
        extra axis is enough to lift the ambiguity${cite(2)}.</p>
        <h3>Cross-correlation: two different pulses</h3>
        <p>Nothing in the layout requires the two arms to carry copies of the same pulse.
        Feed the nonlinear crystal from two <em>different</em> beams and the same delay scan
        measures their <strong>cross-correlation</strong>:</p>`,
      formulas4: [
        { tex: 'I_{\\mathrm{cc}}(\\tau)=\\int_{-\\infty}^{\\infty} I_1(t)\\,I_2(t+\\tau)\\,\\mathrm{d}t,\\qquad \\Delta\\tau_{\\mathrm{cc}}=\\sqrt{\\tau_1^{2}+\\tau_2^{2}}\\ \\ (\\text{Gaussians})', caption: 'The cross-correlation of two pulses, and — for Gaussian envelopes — the width of the resulting trace, which adds the two durations in quadrature.' },
      ],
      html5: `
        <p>Two things change, and both are improvements. First, the trace is no longer
        forced to be symmetric, so an asymmetric pulse now shows its asymmetry and the
        direction of time survives the measurement. Second, if one of the two pulses is
        already known and much shorter than the other, it acts as a fast optical gate:
        <em>I</em><sub>1</sub> approaches a delta function, the integral collapses to <em>I</em><sub>2</sub>(&tau;), and the
        trace <em>is</em> the unknown envelope, sampled directly rather than
        deconvolved${cite(1)}. This is why a characterized reference pulse is worth so much,
        and why the quadrature relation above matters — with &tau;<sub>1</sub>&nbsp;&#8810;&nbsp;&tau;<sub>2</sub> the
        measured width is just &tau;<sub>2</sub>.</p>
        <h3>Finding time zero for multi-beam overlap</h3>
        <p>The most common use of a cross-correlation in a working laboratory is not
        measuring a duration at all. It is answering a blunter question: <em>when do these
        two beams actually arrive at the same place at the same time?</em></p>
        <p>Any experiment driven by two or more synchronized pulses has this problem. The
        beams travel different paths — different numbers of mirrors, different lengths of
        glass, an optical parametric oscillator in one arm and none in the other — and a
        single millimetre of path difference is 3.3&nbsp;ps of timing error, which for
        100&nbsp;fs pulses means no overlap whatsoever. Spatial alignment can be judged by
        eye or on a camera; temporal alignment cannot be seen at all. Worse, the search space
        is large and the signal is exactly zero everywhere outside it, so scanning blind is
        hopeless without a signal that appears the moment the pulses coincide.</p>
        <p>The cross-correlation provides exactly that. Combine the two beams on a dichroic
        mirror, focus them into a thin nonlinear crystal, and scan one arm's delay while
        watching for sum-frequency light. Because 1/&lambda;<sub>SF</sub>&nbsp;=&nbsp;1/&lambda;<sub>1</sub>&nbsp;+&nbsp;1/&lambda;<sub>2</sub>, that light appears at a wavelength lying between the two
        second harmonics — a colour that <strong>only</strong> exists when both beams are
        present together, which makes it unmistakable. The delay-stage position that
        maximises it is <strong>time zero</strong>, and the width of the peak around it tells
        you how much timing slop the experiment can tolerate${cite(4)}.</p>
        <p>Coherent Raman microscopy is the textbook case. In coherent anti-Stokes Raman
        scattering (CARS), a pump photon and a Stokes photon drive a molecular vibration
        whose frequency is their difference, and a third photon probes it — so the signal
        exists only where and when both beams overlap in the focal volume${cite(4)}. The
        pump typically comes from a femtosecond oscillator and the Stokes from an optical
        parametric oscillator pumped by it: synchronized by construction, but arriving at the
        sample at quite different times until a delay line is set. The standard procedure is
        to focus the combined beams into a type-I BBO crystal and maximise the
        sum-frequency signal${cite(4)}.</p>
        <p>Two subtleties make this more than an alignment step. The overlap that matters is
        at the <em>focus of the objective</em>, not at the entrance to the microscope, and a
        high-NA objective is a substantial piece of glass — so a measurement made on the
        bench with an external autocorrelator does not describe the pulses that actually
        reach the sample${cite(4)}. And when the pulses are deliberately chirped for
        <em>spectral focusing</em> — stretched so that their instantaneous frequency
        difference stays constant across the overlap — the delay no longer merely switches
        the signal on. It <em>tunes the Raman shift</em>. Time zero then defines the origin
        of the spectroscopic axis, and getting it wrong shifts every measured vibrational
        frequency${cite(4)}.</p>
        <p>A neat consequence, exploited by Piazza and co-workers, is that the delay line
        already present in every such microscope is enough to characterize both pulses
        without any autocorrelator at all. Scanning it while recording two different
        nonlinear signals from a sample — the sum-frequency signal, which mixes one pump
        photon with one Stokes photon, and the non-resonant four-wave-mixing signal, which
        takes two pump photons and one Stokes photon — gives two cross-correlation widths
        that depend differently on the two durations. Two equations, two unknowns: both
        durations fall out, and tracking how the centre wavelength of each signal drifts with
        delay yields each pulse's chirp as well${cite(4)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The Autocorrelator reports the pulse duration of whatever pulse train reaches its
        face — and reports it the way a real instrument does, as a trace width with an
        assumption divided out, rather than as a number read off the source.</p>
        <p><strong>Time span</strong> sets the horizontal axis &mdash; &plusmn;0.5, &plusmn;1,
        &plusmn;5, &plusmn;10 or &plusmn;25&nbsp;ps, or <strong>Auto</strong>, the default for a
        new autocorrelator. Auto takes the narrowest of those spans whose half-width is at least
        1.5 trace FWHMs, where a Gaussian trace has fallen to 0.2&nbsp;% of its peak, so the wings
        are drawn rather than clipped; it steps between the standard spans rather than
        rescaling continuously, labels the axis <em>AUTO</em>, and applies to autocorrelation
        only. A fixed span keeps two traces of different duration looking as different as they
        are, which is why cross-correlation stays fixed. A trace too wide for the chosen window
        is reported rather than clipped, and an unavailable duration draws no trace.</p>
        <p>A pulse whose envelope was computed rather than assumed — the output of the
        hollow-core capillary — is autocorrelated numerically: the screen draws its own
        intensity autocorrelation, not a Gaussian or sech² curve, and the duration is still that
        trace's FWHM divided by the assumed shape's factor. Because the true envelope is known
        there, the reading shows it beside the inferred one (<em>FIELD</em>), so the error of the
        assumption is visible — about 16&nbsp;% for the compressed pulse of the hollow-core
        example.</p>
        <p>The one control that matters is <strong>Assumed pulse shape</strong>: Gaussian
        (÷1.414) or sech² (÷1.543). This is deliberately a user choice and not something the
        instrument works out for itself, because in a laboratory it is not something the
        instrument <em>can</em> work out for itself. Set it to the wrong shape and the
        reading changes — a Gaussian assumption on a sech² source reads about 9% long, and
        the inspector says so explicitly, naming the true duration beside the inferred one.
        That disagreement is the lesson the component exists to teach.</p>
        <p>The reading is taken from the pulse that
        <em>arrives</em> rather than the one that was emitted. Put a
        <a href="../glassrod/">glass rod</a> in the path and the autocorrelator measures the
        stretched duration; add a <a href="../pulsecompressor/">pulse compressor</a> with the
        opposite group delay dispersion and it measures the pulse recovering. The bundled
        <em>Ultrashort pulse chirping</em> example is built around exactly that comparison,
        with three autocorrelators reading the same pulse under three different dispersion
        conditions.</p>
        <p>The duration-model row states where that arriving width came from: closed-form
        Gaussian GDD, numerically tabulated sech² GDD, a bandwidth-derived positive or negative
        input chirp, a flat-band endpoint group-delay spread, the numerical transform of a
        filtered spectrum, or the explicit 0&nbsp;nm bandwidth exception. Where the model
        declines — unknown spectral phase, or paths of different dispersion — the instrument shows <em>Duration
        unavailable</em> and names the reason, with the source's configured duration listed as
        the setting it is, not as a measurement. The autocorrelation still cannot determine chirp itself; it is
        displaying the scene's propagation model and then applying the instrument's chosen
        deconvolution factor.</p>
        <p>After a prism or grating has split the pulse into its colours, a <strong>Colours</strong>
        row says how they arrive, measured from the traced colours across the band they cover.
        <em>Parallel and overlapping</em> is one recombined beam, as a double-pass or
        four-element compressor leaves it. <em>Parallel, side by side</em> gives the width they
        span and its rate per nanometre: spatial chirp, as one pass of a prism or grating pair
        leaves it. <em>At different angles</em> gives the angle they span and its rate per
        nanometre: angular dispersion remains, as after a single prism or a grating. The
        duration then depends on where it is read, so it is given only where those angles would
        change it by under 1&nbsp;% over the next metre (a short pulse through one prism), with
        a note saying so, and is unavailable otherwise. Colours count as parallel within
        10&nbsp;µrad of the central one and as overlapping within 0.01&nbsp;mm, the limits the
        duration uses. Two colours are enough, so the row is there even where the duration is
        not; colours found at different angles where the app cannot follow their phase always
        decline the duration. Each source gets one row, however wide its
        beam; two sources get a row each. Every detector that reads the pulse shows the same
        rows.</p>
        <h3>Cross-correlation mode</h3>
        <p><strong>Measurement mode</strong> switches the same box between correlating one
        source against itself and correlating <em>two</em> sources against each other. In
        cross-correlation mode the assumed-shape control disappears, because the instrument
        is no longer inferring a duration &mdash; it is reporting a timing relationship.</p>
        <p>The screen also changes what it is plotting, and the change is worth stating
        carefully. An autocorrelation is a <strong>scan-delay</strong> plot: the instrument
        sweeps one arm against the other and the peak sits at zero by construction. A
        cross-correlation screen here is a <strong>laboratory arrival-time</strong> plot
        instead &mdash; the view you get on a scope while walking a delay line, and the reason
        the two peaks move. The axis is labelled so the two cannot be confused.</p>
        <p>On it are the two pulses, each at its own arrival time, each drawn at
        <em>constant height</em>: a beam's own second harmonic does not care where the other
        beam is. What grows between them is the <strong>sum-frequency signal</strong>, which
        exists only where the two overlap, so it appears at the midpoint and rises as the arms
        converge. Bring the pulses together and watch the middle peak light up &mdash; that is
        the whole procedure, and it is what a real cross-correlator detects. At the meeting
        point the readout says <strong>TIME ZERO</strong> and the overlap reads 100%. The
        instrument is taken to focus whatever enters its face onto a crystal of its own, as a
        real one does, so two parallel beams need not overlap on the way in.</p>
        <p>Switching to cross-correlation also picks a sensible <strong>time span</strong> once,
        framing whatever separation the arms currently have &mdash; a 3&nbsp;ps mismatch selects
        &plusmn;5&nbsp;ps, a merged pair selects &plusmn;0.5&nbsp;ps. After that the setting is
        yours, and it does not move again. That combination is deliberate: re-ranging on every
        frame would rescale the axis under the pulses exactly as they approached, so they would
        never appear to travel, and fixing the axis is what lets you watch them walk. It is the
        same reason a real oscilloscope makes the timebase a knob rather than an automatic, and
        the same reason it is worth setting once for you rather than leaving you to find the
        pulses in an arbitrary window.</p>
        <p>Pick a wide span to find the pulses, then narrow it as they close. When they sit beyond
        the window the screen stops drawing and reports the gap instead &mdash; how far apart they
        are, and how many millimetres to take out of which arm, since a delay line is set in
        millimetres rather than femtoseconds. With only one beam arriving there is nothing to
        correlate, and it says <strong>only one beam present</strong> rather than quietly showing
        an empty axis.</p>
        <p>The bench below the autocorrelation example does the whole thing on its own: time zero
        sits at 100.000&nbsp;mm and the delay line sweeps &plusmn;0.2&nbsp;mm either side of it, so
        the pulses walk through each other and back every ten seconds while the sum-frequency peak
        flares up at the crossing. Stop the sweep and hunt it by hand to see how sharp the merge
        is &mdash; a hundredth of a millimetre either way is 33&nbsp;fs.</p>
        <p>Beside the plot the inspector carries the numbers the screen has no room for,
        including the autocorrelation each arm would give <em>on its own</em>. Those widths
        deliberately stay off the plot: on an arrival-time axis what physically sits at each
        peak is the pulse, not its autocorrelation.</p>
        <p>Two details are modelled because leaving them out would teach the wrong lesson.
        Trains with different repetition rates are reported as <strong>unsynchronised</strong>
        rather than given a trace, since without a fixed phase relationship there is nothing
        stable to average up. And the mismatch is measured against the <em>nearest</em> pulse
        of the other train, not the nominally corresponding one: pulses repeat, so arms can
        only ever be nulled modulo the repetition period, and an arm 12.5&nbsp;ns long at
        80&nbsp;MHz is perfectly overlapped rather than hopelessly late.</p>
        <p>Wired to a Detector screen, it draws the trace: delay on
        the horizontal axis rather than laboratory time, the curve symmetric about zero delay
        as a real autocorrelation always is, the half-maximum chord that <em>is</em> the
        measurement marked across it, and the inferred duration printed above. A continuous-wave
        source produces no trace and says so; and pulse trains whose <em>timing</em> disagrees —
        different repetition rate, duration, or phase — are reported as mixed rather than
        averaged into a meaningless number.</p>`,
      formulas: [],
      limitations: `<p>No scan is simulated. The trace is drawn from the arriving duration
        and the assumed shape rather than being accumulated by stepping a delay line through
        a nonlinear crystal, so there is no scan time, no delay-line travel limit setting a
        maximum measurable duration, and no acquisition noise. Everything downstream of that
        choice follows: no crystal, no phase matching, no group velocity mismatch, and
        therefore none of the difficulties that dominate real measurements below about
        20&nbsp;fs.</p>
        <p>Only the intensity autocorrelation is modelled. There is no interferometric mode,
        so the fringes, the diagnostic 8:1 peak-to-background ratio, and the chirp sensitivity
        that comes with a collinear geometry have no counterpart here. There is no dynamic
        range and no noise floor, so pedestals, satellite pulses, and the coherent artifact
        cannot appear — the trace is always the clean curve of a well-behaved pulse. Pulse
        shapes other than Gaussian and sech² are not available, and since the modelled
        envelope is symmetric, the asymmetry that a real autocorrelation famously hides is
        not there to be hidden.</p>
        <p>Mixing is detected by timing settings only. Two sources agreeing in repetition rate,
        pulse duration, and phase are treated as one train even when their shapes, path delays,
        or accumulated dispersion differ, in which case the trace is drawn from the first of
        them and the averaged group delay dispersion. That is a real gap: two genuinely
        different pulses can be measured as one.</p>
        <p>Cross-correlation is between exactly two arriving trains. One is not enough and
        three cannot be reduced to a single pair, and both cases say so rather than picking
        two. The two arms are two sources whose light lands on one detector face, not two
        ports the instrument delays against each other, so the delay is whatever the scene
        builds rather than something the box scans internally &mdash; which is why nulling
        the mismatch is a job for a <a href="../glassrod/">path</a> or a delay line rather
        than a control on the instrument.</p>
        <p>The trace width uses the exact result that variance adds under correlation, and is
        scaled so that both limiting cases come out right: two matched pulses reproduce their
        own autocorrelation factor, and a reference much shorter than the pulse returns the
        pulse's own width, since a short enough gate samples the envelope directly. Between
        those limits it is an interpolation, within a couple of percent of a numerically
        integrated sech&sup2; correlation. Mixed shapes &mdash; a Gaussian against a
        sech&sup2; &mdash; have no closed form at all, and are flagged as approximate. Chirp is not carried into the width:
        the arriving durations are used as they stand, so matched-chirp spectral focusing,
        where the delay tunes the Raman shift rather than merely switching the signal on, is
        described above but not modelled.</p>`,
    },
    extraDemos: [{
      demo: 'crosscorrelator',
      heading: 'The same instrument in cross-correlation mode',
      caption: 'Two synchronized sources — 790&nbsp;nm and 1030&nbsp;nm — combined on a dichroic and read by one cross-correlator. '
        + 'The delay line sweeps through time zero at 100.000&nbsp;mm and back, so the two pulses walk across each other every ten '
        + 'seconds while the sum-frequency peak flares up between them at the crossing. Click the delay line to stop the sweep and '
        + 'hunt time zero by hand.',
    }],
    related: ['pulsedlaser', 'glassrod', 'pulsecompressor', 'detector', 'spectrometer'],
    citations: [
      { label: 'R. Paschotta, “Autocorrelators,” RP Photonics Encyclopedia; doi:10.61835/y7n', url: 'https://www.rp-photonics.com/autocorrelators.html' },
      { label: '“Ultrashort laser pulse characterisation: Optical autocorrelators,” MEETOPTICS Academy', url: 'https://www.meetoptics.com/academy/autocorrelators' },
      { label: 'D. J. Kane, “Ultrafast Laser Techniques: Pulse Characterization Techniques,” in Encyclopedia of Modern Optics, Elsevier (2005), pp. 227–239; doi:10.1016/B0-12-369395-0/00842-3', url: 'https://www.sciencedirect.com/science/article/pii/B0123693950008423' },
      { label: 'V. Piazza, G. de Vito, E. Farrokhtakin, G. Ciofani and V. Mattoli, “Femtosecond-laser-pulse characterization and optimization for CARS microscopy,” PLoS ONE 11(5), e0156371 (2016)', url: 'https://doi.org/10.1371/journal.pone.0156371' },
      { label: 'R. A. Fisher and J. A. Fleck Jr., “On the phase characteristics and compression of picosecond pulses,” Appl. Phys. Lett. 15, 287 (1969) — the origin of the coherent-artifact warning', url: 'https://doi.org/10.1063/1.1653002' },
      { label: 'D. J. Kane and R. Trebino, “Characterization of arbitrary femtosecond pulses using frequency-resolved optical gating,” IEEE J. Quantum Electron. 29(2), 571–579 (1993)', url: 'https://doi.org/10.1109/3.199311' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Pulse Characterization', url: 'https://www.rp-photonics.com/pulse_characterization.html' },
      { label: 'RP Photonics Encyclopedia — Pulse Duration', url: 'https://www.rp-photonics.com/pulse_duration.html' },
    ],
  },

  {
    type: 'dichroic',
    summary: "Splits light by wavelength around an adjustable cutoff, transmitting one spectral region and reflecting another for excitation routing and emission collection.",
    title: 'Dichroic mirror',
    category: 'Filters & Splitters',
    realWorld: {
      html: `
        <p>A dichroic mirror is a multilayer thin-film coating engineered so
        constructive and destructive interference between the layers reflects one band
        of wavelengths while transmitting another. The transmission spectrum
        <span class="w">T(λ)</span> it produces depends on the full layer stack — there's
        no single closed-form equation, and real coatings have a finite-width transition
        (not a hard cutoff) that also shifts with the angle of incidence.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>OpticalSetup models the idealized target behavior a dichroic coating is
        designed to approximate: a hard-edged passband. Longpass, shortpass, and bandpass
        variants each define a wavelength range that transmits completely, reflecting
        everything else. The band reflector is the reverse of the bandpass: it reflects one
        band and transmits both sides of it, like the high-reflection coating on a laser or
        optical parametric oscillator mirror that returns the resonant wave while passing the
        pump and other wavelengths. Its in-band reflectivity can be lowered below 100 % to make
        an output coupler, which transmits the remainder of the band along with everything
        outside it. For a broadband beam, the transmitted and reflected branches
        each carry the actual spectral overlap between the beam's band and the passband —
        so a supercontinuum beam through a longpass dichroic correctly comes out
        color-shifted on both branches, not just dimmed.</p>`,
      formulas: [
        { tex: 'T(\\lambda) = \\begin{cases} 1 & \\lambda \\in \\text{passband} \\\\ 0 & \\text{otherwise} \\end{cases}', caption: 'The ideal step-function transmission OpticalSetup evaluates, versus a real coating\'s smooth, angle-dependent roll-off.' },
      ],
      limitations: `<p>No thin-film interference is modeled, the cutoff is a hard edge
        rather than a smooth transition, and — unlike a real coating, whose cutoff
        wavelength shifts at non-normal incidence — the configured cutoff is fixed
        regardless of the angle the dichroic is drawn at.</p>`,
    },
    related: ['filter', 'bs', 'etalon', 'prism'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Dichroic Mirrors', url: 'https://www.rp-photonics.com/dichroic_mirrors.html' },
    ],
  },

  {
    type: 'filter',
    summary: "Transmits a selected wavelength band, blocks one band as a notch, or attenuates light as a neutral-density filter, to isolate spectral signals and control beam power.",
    title: 'Filter',
    category: 'Filters & Splitters',
    realWorld: {
      html: `
        <p>Optical filters reject unwanted wavelengths by one of two physical
        mechanisms. <strong>Absorptive filters</strong> — colored or doped glass, or a
        dye suspended in a polymer — remove light by genuine absorption: photons in the
        rejected band are converted to heat inside the material. <strong>Interference
        filters</strong> instead use the same multilayer dielectric-coating physics as a
        dichroic mirror, engineered so the rejected band destructively interferes in
        transmission — which usually means it reflects back out rather than being
        absorbed. A <strong>neutral-density (ND) filter</strong> is the wavelength-flat
        special case of an absorptive or partially-reflective metallic coating, meant to
        attenuate intensity uniformly across the visible band rather than reject a
        specific color.</p>
        <p>A <strong>notch filter</strong> (band-stop filter) is the inverse of a bandpass:
        it rejects one narrow band and transmits everything on either side. Its classic job
        is removing a laser line while keeping the light around it — the Rayleigh-scattered
        pump in Raman spectroscopy, many orders of magnitude stronger than the Raman
        signal a few nanometres away, or excitation light leaking into a fluorescence or
        multiphoton detection path. Holographic and multilayer-dielectric notch filters reach
        optical densities of 6 or more in the stop band with edges only a few nanometres
        wide.</p>
        <p>Absorptive and interference designs behave very differently under high power:
        an absorptive filter converts the rejected light to heat and can be damaged or
        even cracked if that exceeds its thermal budget, while an interference filter's
        rejected light reflects back toward the source — a real hazard when placed near a
        laser cavity, since that reflection can re-enter the gain medium.</p>`,
      formulas: [
        { tex: 'T(\\lambda) = e^{-\\alpha(\\lambda) L}', caption: "Beer–Lambert absorption through a filter of thickness L and wavelength-dependent absorption coefficient α(λ) — why a real absorptive filter's cut-on or cut-off is always a gradual slope, not a sharp step." },
        { tex: '\\text{OD} = -\\log_{10} T, \\qquad T = 10^{-\\text{OD}}', caption: 'Optical density — the standard way neutral-density filters are specified and stacked: ODs simply add when filters are combined in series.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>One element models five filter types, chosen from the <em>Type</em> menu. The
        first four are idealized hard-edged filters — the same step-function model the <a
        href="../dichroic/">dichroic mirror</a> uses — that transmit some wavelengths
        completely and remove the rest. The fifth is wavelength-flat.</p>
        <h3>Modes</h3>
        <ul>
          <li><strong>Bandpass</strong> (the default) — transmits only the band from
          <em>Band center</em> − <em>Band width</em>/2 to <em>Band center</em> +
          <em>Band width</em>/2 and removes everything else. It is used to pick one laser
          line out of several, to isolate a fluorescence emission band, or to cut a narrow
          slice out of a supercontinuum.</li>
          <li><strong>Longpass</strong> — transmits every wavelength at or above
          <em>Cutoff</em> and removes everything shorter. It is used to block the excitation
          light in front of a fluorescence detector, or to keep the long-wavelength output of
          a frequency-conversion stage while discarding the pump.</li>
          <li><strong>Shortpass</strong> — the mirror image of the longpass: transmits every
          wavelength at or below <em>Cutoff</em> and removes everything longer. It is used to
          strip a residual near-infrared fundamental from a frequency-doubled beam, or to
          pass multiphoton signals that come out bluer than the laser exciting them.</li>
          <li><strong>Notch</strong> — the inverse of the bandpass: set by the same
          <em>Band center</em> and <em>Band width</em>, it removes that band and transmits
          everything on both sides of it. It is used to take out a single laser line while
          keeping the light around it, as in Raman spectroscopy or when stray excitation
          light leaks into a detection path.</li>
          <li><strong>Neutral density</strong> — attenuates every wavelength by the same
          <em>Transmission</em> fraction (0–1) and leaves the spectrum's shape alone. It is
          used to bring a beam's power down for a detector or camera without changing its
          colour.</li>
        </ul>
        <p>On the canvas, the purple knob tunes the setting that matters for the current
        type: the band center for bandpass and notch, the cutoff for longpass and shortpass,
        and the transmission for neutral density.</p>
        <h3>Broadband light</h3>
        <p>For a broadband or supercontinuum beam, the transmitted spectrum is the exact
        overlap between the beam's band and the passband, so a wide beam through a narrow
        bandpass filter correctly comes out both dimmer and spectrally narrowed, and a
        notch leaves a gap in the spectrum with both sides intact. This
        also holds after dispersive glass or a prism has split the beam into wavelength
        samples: each sample carries its own slice of the spectrum, and the filter cuts
        inside that slice, so a 1&nbsp;nm bandpass passes 1&nbsp;nm of light rather than a
        whole sample, and a 1&nbsp;nm notch removes just 1&nbsp;nm. A notch splits a broadband beam
        into two beams, one carrying the light below the band and one the light above it,
        each with a sharp edge at the band, so glass or another filter further on never
        finds light inside the removed band. A detector puts the two sides back together,
        so a pulse is timed from the whole spectrum that passed, gap included. A pulse's duration after the filter is worked out from what passes —
        the transform of the surviving spectrum with the chirp it carries (see the <a
        href="../pulsedlaser/">pulsed laser</a>) — and the passed band is kept however thin
        it is, so it still reaches the optics after the filter. A neutral-density filter
        changes only the power, so it leaves the pulse duration alone.</p>`,
      formulas: [
        { tex: 'T(\\lambda) = \\begin{cases} 1 & \\lambda \\in \\text{passband} \\\\ 0 & \\text{otherwise} \\end{cases}, \\qquad I_{\\text{nd}} = \\text{trans} \\cdot I_0', caption: 'The idealized step-function passband used for bandpass/longpass/shortpass, and the flat scalar attenuation used for neutral density.' },
        { tex: 'T_{\\text{notch}}(\\lambda) = 1 - T_{\\text{bandpass}}(\\lambda) = \\begin{cases} 0 & |\\lambda - \\lambda_c| \\le \\Delta\\lambda/2 \\\\ 1 & \\text{otherwise} \\end{cases}', caption: 'The notch: the complement of a bandpass with center λc and width Δλ. The stop band is fully blocked (an infinite optical density), with no transition slope.' },
      ],
      limitations: `<p>Rejected light simply vanishes rather than reflecting — this
        matches the physical picture of an absorptive colored-glass filter, but not a
        reflective interference filter (for a component that reflects its rejected band
        instead, use the Dichroic mirror; its band reflector type is a notch that sends the
        blocked band back out as a beam). The passband edge is a hard step with no
        transition slope, no per-wavelength optical density curve, and no angle
        dependence; a notch blocks its band completely, where a real one leaks a stop-band
        transmission of 10<sup>−OD</sup>. The neutral-density mode is perfectly grey at every wavelength — real
        ND filters have some spectral ripple — and there's no damage-threshold or thermal
        modeling for either absorptive heating or reflected back-power.</p>`,
    },
    related: ['dichroic', 'bs', 'aotf'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Optical Filters', url: 'https://www.rp-photonics.com/optical_filters.html' },
      { label: 'RP Photonics Encyclopedia — Interference Filters', url: 'https://www.rp-photonics.com/interference_filters.html' },
    ],
  },

  {
    type: 'etalon',
    summary: "Uses repeated reflections between closely spaced coatings to produce periodic transmission resonances, with angle tuning and configurable spectral resolution and free spectral range.",
    title: 'Etalon (Fabry–Pérot)',
    category: 'Filters & Splitters',
    realWorld: {
      html: `
        <p>A Fabry–Pérot etalon is just two closely spaced, parallel, partially
        reflective surfaces — but unlike a single partial mirror, light inside that gap
        bounces back and forth indefinitely, and every one of those internal reflections
        leaks a little light out and interferes with all the others. Sum that infinite
        series of multiply-reflected beams and, at most wavelengths, the interference is
        destructive enough that the etalon simply reflects, behaving like an ordinary
        partial mirror. But at a resonance — where the round-trip phase is a multiple of
        2π — every reflected component cancels almost perfectly, and transmission surges
        to a coating-limited peak that can approach 100% even through two mirrors that are
        individually 99% reflective. That counterintuitive buildup, not a simple partial
        transmission, is the entire operating principle.</p>
        <p>Resonances repeat periodically in wavelength at the free spectral range (FSR),
        and how sharp each resonance is — how far you can detune before transmission
        collapses back toward zero — is set by the finesse, which climbs steeply as the
        mirror reflectivity approaches 1.</p>`,
      formulas: [
        { tex: 'T(\\delta) = \\frac{T_{\\max}}{1 + F_c \\sin^2(\\delta/2)}, \\qquad F_c = \\frac{4R}{(1-R)^{2}}', caption: 'The Airy function — Fabry–Pérot transmission versus round-trip phase δ, for two matched mirrors of reflectivity R.' },
        { tex: '\\text{FSR} = \\frac{\\lambda^{2}}{2nd\\cos\\theta}, \\qquad \\mathcal{F} = \\frac{\\pi\\sqrt{R}}{1-R} = \\frac{\\text{FSR}}{\\text{FWHM}}', caption: 'Free spectral range (spacing between resonances, set by cavity length d and refractive index n) and finesse (resonance sharpness, set by reflectivity alone) — together they fix the resonance linewidth.' },
      ],
      html2: `
        <p>Because the round-trip phase δ depends on the incidence angle through
        <span class="w">cos θ</span>, tilting an etalon shifts its resonance wavelength
        without changing the mirrors at all — a standard tuning technique in real optical
        systems, alongside temperature tuning of the spacing itself. Etalons are used
        intracavity in lasers to force single-longitudinal-mode operation, and standalone
        as narrowband spectral filters and scanning spectrum analyzers.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The Etalon is specified the way a real one is speced on a datasheet — center
        wavelength, transmission bandwidth (FWHM), free spectral range, and peak
        transmission — rather than by the raw mirror spacing and reflectivity the Airy
        function actually needs. Those spectral targets are inverted internally into the
        matched-mirror reflectivity <span class="w">R</span> and cavity spacing that
        produce them, then the exact closed-form Airy function above is evaluated at every
        ray's real incidence angle: off-resonance light reflects, on-resonance light
        transmits up to the configured peak, and rotating the element on the canvas shifts
        the resonance exactly like tilting a real etalon — because the tracer uses the
        ray's actual hit angle, not a separately stored tilt parameter.</p>`,
      formulas: [],
      limitations: `<p>This is one of only two elements in the library implementing genuine
        multi-beam interference rather than an idealized on/off band — the app's ray
        tracer otherwise never tracks phase, so the etalon is special-cased as a single
        surface driven by the closed-form Airy result instead of actually summing repeated
        internal bounces. There's no mirror-parallelism defect (wedge), no temperature
        drift of the spacing, and peak transmission below 100% is reached with a single
        lumped loss term rather than a modeled absorption or scatter mechanism on each
        coating.</p>`,
    },
    related: ['vipa', 'dichroic', 'filter'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Etalons', url: 'https://www.rp-photonics.com/etalons.html' },
      { label: 'RP Photonics Encyclopedia — Finesse', url: 'https://www.rp-photonics.com/finesse.html' },
      { label: 'RP Photonics Encyclopedia — Tilt Tuning of Etalons', url: 'https://www.rp-photonics.com/spotlight_2009_12_31.html' },
    ],
  },

  {
    type: 'vipa',
    summary: "Produces spatially offset leakage beams through repeated reflections inside a tilted plate, providing a geometric model of the walk-off used in VIPA dispersers.",
    title: 'VIPA (Virtually Imaged Phased Array)',
    category: 'Filters & Splitters',
    realWorld: {
      html: `
        <p>A VIPA is, at heart, the same tilted Fabry–Pérot cavity as an etalon — two
        closely spaced reflective coatings — but illuminated and read out completely
        differently. Light enters through a small uncoated window in an otherwise
        near-perfectly reflective front face, focused to a line inside the cavity. Because
        the plate is tilted relative to that incoming beam, each internal bounce off the
        partially transmitting back face leaks light out at a slightly different lateral
        position instead of retracing the same path — producing a fan of many spatially
        offset, mutually coherent beams that interfere in the far field exactly like light
        emerging from a real phased array of point sources, except every one of those
        virtual sources is actually a single physical cavity imaged multiple times${cite(1)}.
        That's the "virtually imaged" half of the name.</p>
        <p>The result is angular dispersion 10–20× higher than an ordinary diffraction
        grating in a device a few millimeters thick, at the cost of a much smaller free
        spectral range — which is why VIPAs are typically paired with a grating in a
        cross-dispersed configuration (the grating separates orders that would otherwise
        overlap) in high-resolution spectrometers, optical coherence tomography systems,
        and dense wavelength-division-multiplexing demultiplexers.</p>`,
      formulas: [
        { tex: '\\Delta\\lambda_{\\text{res}} = \\frac{\\text{FSR}}{\\mathcal{F}}, \\qquad \\mathcal{F} = \\frac{\\pi\\sqrt{R_{\\text{out}}}}{1-R_{\\text{out}}}', caption: "Spectral resolution and finesse — set by the output face's reflectivity, exactly as in an ordinary etalon; only the readout geometry differs." },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Because the walk-off between successive leaked beams is a purely geometric
        consequence of the tilt — each bounce genuinely exits at a different point along
        the plate — OpticalSetup traces it directly as repeated ordinary mirror
        reflections rather than borrowing the Etalon's closed-form Airy transmission: an
        entrance window in the front coating lets rays in, and each subsequent bounce off
        the partially reflective rear face spawns both a continuing internal ray and a
        leaked output ray, exactly reproducing the fan of offset beams a real VIPA
        produces. Only the output face's reflectivity needs the Fabry–Pérot mathematics,
        and it's derived the same way the Etalon derives its mirror reflectivity: you
        specify center wavelength, resolution (FWHM), and free spectral range, and
        <code>resolveVipaPhysical()</code> solves for the plate spacing and coating
        reflectivity that would actually produce them — sharing its solver with the Etalon
        element, since spectrally the two are the same cavity.</p>`,
      formulas: [],
      limitations: `<p>The fan of leaked beams is genuine ray-traced geometry, but each
        individual leaked ray still carries only the ordinary (incoherent) intensity
        propagated by the rest of the tracer — the far-field interference between those
        beams that a real VIPA relies on to build its angular dispersion pattern isn't
        computed; what you see is the correct geometric walk-off, not a simulated
        diffraction pattern. There's also no modeled anti-reflection coating on the
        entrance window, no cylindrical input-lens focusing, and no cross-dispersing
        grating stage — this element models the VIPA plate alone.</p>`,
    },
    related: ['etalon', 'grating', 'dichroic'],
    citations: [
      { label: 'M. Shirasaki, "Large angular dispersion by a virtually imaged phased array and its application to a wavelength demultiplexer," Opt. Lett. 21, 366 (1996)', url: 'https://opg.optica.org/ol/abstract.cfm?uri=ol-21-5-366' },
    ],
    resources: [
      { label: 'Wikipedia — Virtually imaged phased array', url: 'https://en.wikipedia.org/wiki/Virtually_imaged_phased_array' },
      { label: 'RP Photonics Encyclopedia — Etalons', url: 'https://www.rp-photonics.com/etalons.html' },
    ],
  },

  {
    type: 'cmirrorx',
    summary: "Diverges light from a real convex spherical surface, including its spherical aberration.",
    title: 'Convex mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A convex (diverging) spherical mirror bulges toward the incoming light and
        spreads a reflected beam out rather than focusing it. It obeys the same mirror
        equation as a concave mirror, but with a negative focal length — object rays
        reflect as if diverging from a virtual focus behind the mirror, forming an
        upright, reduced virtual image. This is the geometry behind car passenger-side
        mirrors and wide-field security mirrors, both chosen for their expanded field of
        view rather than any focusing power.</p>`,
      formulas: [
        { tex: 'f = \\frac{R}{2} < 0, \\qquad \\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}', caption: 'Same mirror equation as the concave case, with f negative by convention.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>Identical implementation to the <a href="../cmirror/">concave mirror</a> — a real
        spherical surface of radius <span class="w">R = 2f</span>, intersected and reflected
        analytically — just with the curvature the other way round, which is why the beam
        here spreads instead of converging. The aberration is present for the same reason and
        by the same mechanism; it simply matters less, because a diverging mirror is rarely
        asked to form an image.</p>`,
      formulas: [],
      limitations: `<p>Same caveats as the concave mirror: a 2D cross-section of a sphere
        rather than a full 3D surface, so only aberrations expressible in the meridional
        plane appear; no coating model, and so no wavelength- or angle-dependent
        reflectivity; and a mirror cannot be wider than its own sphere, so a very short focal
        length silently limits the aperture — the panel reports the size actually used.</p>`,
    },
    related: ['cmirror', 'mirror', 'oap'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'cmirror',
    summary: "Focuses light from a real concave spherical surface, including its spherical aberration.",
    title: 'Concave mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A concave (converging) spherical mirror focuses light by reflection the same
        way a lens focuses it by refraction. For a mirror of radius of curvature
        <span class="w">R</span>, the paraxial focal length is half the radius, and object
        and image distances obey the same mirror equation as a lens:</p>`,
      formulas: [
        { tex: 'f = \\frac{R}{2}', caption: 'Paraxial focal length from the radius of curvature.' },
        { tex: '\\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}, \\qquad m = -\\frac{d_i}{d_o}', caption: 'The mirror equation and transverse magnification — identical in form to the thin-lens equation.' },
      ],
      html2: `
        <p>That formula is only exact for rays close to the axis. A real sphere brings
        marginal (off-axis) rays to a focus slightly closer to the mirror than paraxial
        rays — spherical aberration — which is why fast astronomical mirrors are ground as
        parabolas instead (see the parabolic mirror page).</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The mirror is a <strong>real spherical surface</strong>: radius
        <span class="w">R = 2f</span>, vertex at the element's origin, centre of curvature in
        front of it. Rays are intersected against that circle analytically and reflected off
        its true normal, with no paraxial correction applied anywhere. Nothing about the
        focusing is imposed — it falls out of the geometry, and so does the aberration.</p>
        <p>That means this element behaves like a sphere rather than like an idealisation of
        one. Put a <a href="../pointsource/">point source</a> at the focus and the returning
        beam is <em>not</em> collimated: marginal rays leave at a different angle from
        paraxial ones, and the beam widens as it travels. How badly depends entirely on how
        fast the mirror is:</p>
        <p><strong>f/3.9</strong> — 0.07°, near enough to collimated to use.
        <strong>f/2.0</strong> — 0.14°. <strong>f/0.5</strong> — 5.7°, useless for the
        purpose. Same source, same focus, only the aperture-to-focal-length ratio changing.
        That steep dependence is the whole reason a fast system is built round a
        <a href="../oap/">parabola</a> instead, and the two elements are worth putting
        side by side to see it.</p>`,
      formulas: [],
      limitations: `<p>The surface is a 2D cross-section of a sphere, so only aberrations
        that live in the meridional plane can appear — spherical aberration and defocus do,
        while astigmatism and coma, which need the third dimension or a full off-axis field,
        do not. There is no coating model, so reflectivity does not vary with wavelength or
        angle of incidence. And a mirror cannot be wider than its own sphere: a short focal
        length with a wide aperture is limited to what the radius allows, and the panel
        reports the aperture actually used rather than the one requested.</p>`,
    },
    related: ['cmirrorx', 'mirror', 'oap'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'oap',
    summary: "Reflects light from an exact parabola, collimating a source at its focus without spherical aberration.",
    title: 'Parabolic mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A parabola has an exact geometric property a sphere only approximates: every
        ray traveling parallel to its axis, at <em>any</em> distance from that axis,
        reflects through a single focus. There is no spherical aberration to correct for,
        which is why fast telescope primaries, off-axis paraboloid (OAP) mirrors in
        ultrafast laser labs, and satellite dishes are all parabolic rather than
        spherical. In this 2D side view, the mirror profile is the parabola with vertex at
        the origin and focus a distance <span class="w">f</span> behind it:</p>`,
      formulas: [
        { tex: 'x = -\\frac{y^{2}}{4f}', caption: 'The parabola profile traced by the mirror, opening toward the incoming beam.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The mirror is traced as its real curve. Short flat facets locate <em>where</em> a
        ray lands, but the reflection uses the parabola's own normal at that point, found
        analytically: the surface <span class="w">x = −y²/4f</span> has gradient
        <span class="w">(1, y/2f)</span>, and the exact ray–curve intersection is solved
        rather than taken from the facet chord. The facet count therefore sets positional
        accuracy only, never angular — which is what makes the defining property hold at
        <em>any</em> aperture rather than only at gentle ones.</p>
        <p>The consequence is worth checking against the
        <a href="../cmirror/">spherical mirror</a> directly. With a point source at the focus
        of each, f&nbsp;=&nbsp;25 and a 100&nbsp;mm aperture, the parabola returns a beam
        98&nbsp;mm wide at 400&nbsp;mm and still 98&nbsp;mm wide at 1200&nbsp;mm — collimated,
        exactly. The sphere returns 468&nbsp;mm widening to 792&nbsp;mm: about 11°. Neither
        number is put in by hand; both come out of the two surfaces.</p>`,
      formulas: [],
      limitations: `<p>This is closer to first-principles optics than most elements in the
        library, but it is still a 2D on-axis cross-section — a real OAP is typically an
        off-axis section of a 3D paraboloid, which this side view cannot represent. Being
        exact in reflection also means it is exact in a way no manufactured mirror is: there
        is no surface figure error, no roughness, and no coating model, so reflectivity does
        not vary with wavelength or angle.</p>`,
    },
    related: ['cmirror', 'cmirrorx', 'mirror'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'galvo',
    summary: "Steers reflected light with a fixed or animated mechanical mirror angle, for exploring scan geometry with a slowed preview at high drive frequencies.",
    title: 'Galvo mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A galvanometer scanner ("galvo") is a small mirror mounted on a limited-rotation
        motor, used to steer a beam electronically instead of by hand — the core
        building block of laser scanning microscopes, laser marking and cutting systems,
        LiDAR, and laser light shows. Because reflection doubles an angle change, a small
        mechanical rotation produces twice as much angular deflection in the reflected
        beam:</p>`,
      formulas: [
        { tex: '\\theta_{\\text{beam}} = 2\\,\\theta_{\\text{mechanical}}', caption: 'The optical scan angle is always twice the mechanical mirror rotation — the same doubling that applies to any steering mirror.' },
      ],
      html2: `
        <p>Real galvo systems pair two mirrors on perpendicular axes (X and Y) to raster-
        or vector-scan a beam over a 2D field, and their achievable speed is limited by
        the mirror's rotational inertia — large, fast angular steps take longer to settle
        than small ones.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The galvo reflects rays with the same exact vector law of reflection as a
        plain mirror, but its surface angle is recomputed every frame from a configurable
        command: <em>Static</em> holds a fixed mechanical angle; <em>Sine</em> and
        <em>Triangle</em> continuously sweep it around that center at a set frequency and
        peak amplitude. In sweep mode the mirror actually rotates and the reflected beam
        visibly sweeps back and forth. The shared <em>Play/Pause</em> control starts
        and stops both scanning and pulse playback. With the browser's Reduced Motion
        preference enabled, animation starts paused; pressing <em>Play</em> enables it.
        The time scale controls the scan when its cycle is watchable, with a slowed
        illustrative preview otherwise. <em>Mechanics</em> always uses that preview.</p>`,
      formulas: [],
      limitations: `<p>The peak mechanical sweep is capped at 10°, and defaults to a
        modest 1° — enough to demonstrate scanning clearly without the swing dominating a
        sketch. There's no modeled inertia, bandwidth, or settling time: the mirror
        follows the commanded sine or triangle wave instantly and perfectly at any
        frequency, which a real galvo's mechanical response could not do.</p>`,
    },
    related: ['mirror', 'cmirror', 'cmirrorx'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
      { label: 'RP Photonics Encyclopedia — Laser Beam Delivery', url: 'https://www.rp-photonics.com/laser_beam_delivery.html' },
    ],
  },

  {
    type: 'conicmirror',
    title: 'Conic mirror',
    category: 'Mirrors',
    summary: 'Reflects from an exact conic surface — sphere, parabola, ellipse or hyperbola — with an optional real central opening.',
    realWorld: {
      html: `
        <p>A spherical mirror is easy to make and wrong in a specific way: rays striking
        it far from the axis cross ahead of the ones near the axis, so a distant star
        never quite comes to a point. That is spherical aberration, and it is not a
        manufacturing defect — it is what a sphere does. The conic sections fix it, each
        one exactly, for one particular pair of conjugate points.</p>
        <p>The surface is described by a vertex radius and a <strong>conic constant</strong>
        k, which selects the section: k = 0 is a sphere, k = −1 a parabola, −1 &lt; k &lt; 0
        a prolate ellipse, k &lt; −1 a hyperbola, and k &gt; 0 an oblate ellipse.</p>`,
      formulas: [
        { tex: 'z(y) = \\frac{y^{2}/R}{1 + \\sqrt{1 - (1+k)\\,y^{2}/R^{2}}}', caption: 'The conic sag: how far the surface has departed from its vertex plane at height y. One radius and one conic constant describe every shape in the family.' },
      ],
      html2: `
        <p>Each conic images one pair of points perfectly. A <strong>parabola</strong>
        takes a source at infinity to its focus, which is why it is the shape of a
        telescope primary and of the <a href="../oap/">off-axis parabolic mirror</a>. An
        <strong>ellipse</strong> images one of its two foci onto the other, both at finite
        distance. A <strong>hyperbola</strong> does the same for one real and one virtual
        focus.</p>
        <p>Combining two of them is how reflecting telescopes and objectives are built: a
        Cassegrain pairs a parabolic primary with a hyperbolic secondary, a Gregorian with
        an elliptical one, and a Ritchey–Chrétien uses two hyperbolas to clear coma as
        well. The same two-mirror idea, turned into a microscope objective, is the
        standard tool of infrared microscopy and FTIR: mirrors have no dispersion at all,
        so the focus does not move with wavelength, and no glass is asked to transmit
        light it would simply absorb.</p>
        <p>What every on-axis two-mirror system pays is the <strong>central
        obstruction</strong>. The secondary sits in the beam, so the aperture is an
        annulus: some light is lost outright, and in a real instrument the rest is
        redistributed, with a diffraction pattern whose rings are stronger than an
        unobstructed aperture's.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The mirror is a real conic surface, intersected analytically. Each ray's hit
        point and surface normal are solved on the conic itself rather than on a paraxial
        stand-in, so aberration is a <em>result</em> here: give a mirror k = 0 and the
        marginal rays really do cross ahead of the paraxial ones, by an amount you can
        measure with a detector.</p>
        <p>The <strong>signed vertex radius</strong> sets curvature and which way the
        surface bends — a radius of zero is a plane — and the <strong>coated side</strong>
        chooses which face reflects; the other is opaque, and reflectivity below 100% is
        absorbed rather than transmitted, as a solid mirror substrate would.</p>
        <p>The <strong>central opening</strong> is a real hole, not a drawing. Rays inside
        it pass through the mirror entirely, and — because the search does not stop at the
        opening — a ray that enters through the hole at an angle can still strike the
        annulus further along, which is exactly the path the light takes in a Cassegrain.
        Because a requested radius can be too short for the requested aperture to exist,
        the <em>Geometry used</em> readout always reports the radius and opening actually
        realized, so a silently adjusted prescription cannot pass unnoticed.</p>`,
      formulas: [],
      limitations: `<p>This is a two-dimensional meridional section. There is no
        sagittal plane, so nothing here reproduces astigmatism or field curvature as a
        real conic would show them off-axis, and a rotational surface's behaviour is only
        being sampled along one cut.</p>
        <p>Nothing is diffractive: there is no Airy pattern, none of the ring
        redistribution a central obstruction causes, and no spider vanes, so the
        geometric point focus a well-matched conic pair produces is sharper than any real
        instrument's. Reflectivity is a single flat percentage with no angle,
        polarization or wavelength dependence, so a coating's spectrum and an infrared
        detector's responsivity are both outside the model. The conic constant is bounded
        to ±20 and the radius to ±5000&nbsp;mm.</p>`,
    },
    related: ['oap', 'cmirror', 'mirror', 'objective'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Parabolic Mirrors', url: 'https://www.rp-photonics.com/parabolic_mirrors.html' },
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'polygonscanner',
    title: 'Polygon scanner',
    category: 'Mirrors',
    summary: 'Traces reflection from every facet of a rotating regular polygon.',
    realWorld: {
      html: `
        <p>A <strong>rotating polygon scanner</strong> is a prism of flat mirror facets
        cut around a wheel, spun continuously by a motor. Each facet sweeps the beam
        through one line; as it passes out of the beam the next facet picks it up at the
        start of the next line. The idea is old enough to be everywhere without being
        noticed — it is the mechanism inside laser printers, supermarket barcode
        scanners, many LiDAR heads, and the line-scanning laser processing systems used
        for high-throughput marking and ablation.</p>
        <p>Its advantage over a <a href="../galvo/">galvo mirror</a> is that the motion
        never reverses. A galvo has to decelerate, stop and accelerate back at the end of
        every line, and the settling that follows is what limits how fast it can scan. A
        polygon turns one way at constant speed, so there is no turnaround to wait for
        and the line rate is set purely by how fast the motor spins and how many facets
        it carries:</p>`,
      formulas: [
        { tex: 'f_{\\text{line}} = \\frac{N \\cdot \\text{RPM}}{60}', caption: 'Lines per second, for N facets. A 12-facet wheel at 30,000 RPM delivers 6,000 lines per second — a rate no galvo of comparable aperture can approach.' },
        { tex: '\\Delta\\theta_{\\text{optical}} = \\frac{4\\pi}{N}', caption: 'The optical sweep one facet delivers. Reflection doubles a mechanical angle, and the wheel turns through a full facet pitch 2π/N while one facet crosses the beam, so fewer facets buy a wider scan and a lower line rate.' },
      ],
      html2: `
        <p>What you pay for that speed is <strong>pupil walk</strong>. A galvo pivots
        about its own face, so the beam leaves from roughly the same place and only the
        angle changes. A polygon facet is offset from the rotation axis, so as the wheel
        turns the reflection point slides bodily along the facet and the beam translates
        as well as tilting. Scan lenses for polygon systems are designed around that
        moving pupil, and facets are made generously larger than the beam so it has room
        to walk.</p>
        <p>The other cost is the gap between facets. For part of every rotation the beam
        straddles the edge between two facets and is split in two, each half leaving at a
        completely different angle. Nothing useful can be done with that light, so the
        source is gated off across the transition — the scanner's <em>duty cycle</em> is
        the fraction of each facet period that survives. A wider beam eats more of the
        facet and leaves less duty, which is the trade behind the large wheels in
        high-power line-scanning heads.</p>
        <p>Because every facet is cut and mounted separately, real wheels also carry
        facet-to-facet angular errors. A facet tilted a fraction of a milliradian out of
        plane puts its line slightly above or below the others, and since the error
        repeats once per revolution it shows up as periodic banding in the scanned
        image — the reason precision systems either specify pyramidal error tightly or
        correct it actively.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The component is a regular polygon centred on its rotation axis, and the
        vertices that draw it are the same vertices that get traced: every facet you can
        see is a real mirror surface, so there is no separate abstract scan angle that
        could disagree with the picture. Each facet reflects by the ordinary vector law
        of reflection used by the plain <a href="../mirror/">mirror</a>, which means the
        2× angle doubling and the pupil walk are not written into the model — they simply
        come out of turning the geometry.</p>
        <p><strong>Rotation</strong> runs the wheel continuously at a set RPM, or holds a
        <em>static phase</em> so you can step through a facet by hand. The
        <em>facet rate</em> readout gives the physical lines per second at all times,
        even when playback is slowing the visible motion down for inspection.</p>
        <p>The <strong>usable scan window</strong> is an ideal synchronized blanker: a
        centred fraction of each facet period during which the facets reflect, with the
        hub drawn green. Outside it the facets absorb, the hub turns amber, and no
        outgoing ray remains — the modelled equivalent of gating the source across a
        facet transition.</p>
        <p>The wheel is opaque, so a facet reflectivity below 100% loses the remainder to
        the coating rather than transmitting it. That is deliberate: a solid metal wheel
        has no way to pass light, and letting it through would produce spurious
        reflections off the inside faces of the far facets.</p>`,
      formulas: [
        { tex: 'w_{\\text{facet}} = D \\sin\\!\\left(\\frac{\\pi}{N}\\right)', caption: 'The facet width readout — the chord of one facet. This is the number to compare a beam width against: over one facet period the facet travels its whole chord through the beam, so a beam occupying a fraction f of it is on a single facet for only about 1 − f of the period.' },
      ],
      limitations: `<p>The scan window is <strong>not derived from your beam</strong>.
        It is a fraction of the facet period centred on the facet, and the component has
        no knowledge of what is illuminating it, so a window left wider than the geometry
        supports will show the beam splitting across two facets while the hub still reads
        open. That split is real behaviour — it is what the blanking exists to hide — but
        choosing the window to suit the beam is left to you. Oblique incidence tightens
        it further and asymmetrically: the footprint on the facet is the beam width
        divided by the cosine of the incidence angle, and that angle grows on one side of
        the sweep and shrinks on the other, so the clean window is both narrower than the
        facet ratio suggests and not centred on the facet.</p>
        <p>Blanking is an ideal switch synchronized to the facet, not a model of how any
        particular controller drives a source. Every facet is perfect and identical:
        there is no pyramidal or facet-to-facet angular error, so none of the periodic
        line banding that characterizes real wheels appears, and no bearing wobble,
        windage, or timing jitter. There is no f-theta or telecentric scan lens — put an
        ordinary lens after the wheel and the focus moves as f·tan θ, with the pincushion
        that implies. Nothing here predicts a diffraction-limited spot size, and the
        second scan axis that turns lines into an area is out of the plane and not
        modelled.</p>`,
    },
    related: ['galvo', 'mirror', 'aod'],
    resources: [
      { label: 'RP Photonics Encyclopedia — Laser Scanners', url: 'https://www.rp-photonics.com/laser_scanners.html' },
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
  },

  {
    type: 'retroreflector',
    summary: "Returns light antiparallel through a right-angle mirror pair, with optional translation that lengthens the round-trip optical path for mechanical delay demonstrations.",
    title: 'Retroreflector',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A single flat mirror sends a ray back at whatever angle the law of reflection
        dictates — tilt the mirror even slightly and the returned beam walks off target. A
        <strong>corner retroreflector</strong> solves that by pairing two flat mirrors at
        exactly a right angle. Each bounce still obeys the ordinary law of reflection, but
        the composition of two perpendicular reflections has a special property: the
        outgoing ray is always exactly antiparallel to the incoming one, independent of
        the angle of incidence, for any ray that enters within the device's aperture.</p>
        <p>The three-dimensional version of this idea — three mutually perpendicular
        mirror facets meeting at a corner, called a <em>corner cube</em> — is why bicycle
        reflectors and road signs throw a car's headlights straight back at the driver
        regardless of the exact angle the light arrives from, and why the retroreflector
        arrays left on the Moon by the Apollo missions still return laser pulses fired
        from Earth decades later with sub-arcsecond alignment tolerance${cite(1, 2)}. The 2D version
        modeled here — two mirrors at 90°, sometimes called a "roof" or "porro" reflector
        — is the working element inside a Michelson interferometer arm that needs
        alignment-insensitive retroreflection, and inside mechanical delay lines: mounting
        one on a translation stage and sliding it changes the round-trip path length by
        twice the stage's travel, without ever needing to re-align the returned beam.</p>`,
      formulas: [
        { tex: "\\hat{d}' = -\\hat{d}", caption: 'The defining property of a corner retroreflector: the outgoing direction is exactly the negative of the incoming one, for any incidence angle within the aperture — unlike a single flat mirror, whose return direction depends on incidence angle.' },
        { tex: '\\Delta L = 2\\,\\Delta x', caption: 'Translating a retroreflector by Δx along its own axis changes the round-trip optical path by twice that distance — the basis of every retroreflecting mechanical delay line, from tabletop pulse stretchers to gravitational-wave interferometer arms.' },
      ],
    },
    inOpticalSetup: {
      html: `
        <p>The Retroreflector is built from the same two flat mirror surfaces, each
        obeying the exact vector law of reflection used by the plain <a
        href="../mirror/">mirror</a>, joined at a shared apex at exactly 90°. Ray tracing
        finds the first mirror hit, reflects it, then finds the second mirror hit and
        reflects again — two ordinary reflections, composed — which is enough for the
        antiparallel-return property to fall directly out of the vector reflection law
        rather than being special-cased.</p>
        <p>Its <strong>delay-line movement</strong> section adds an optional periodic
        motion: set to <em>Periodic linear</em>, the whole element slides back and forth
        along its own apex axis, rotation-aware, so it works at any angle you place it on
        the table. The motion always starts at the position you placed it — the shortest
        path — and moves only in the direction that adds path length, sweeping up to the
        configured travel range (50&nbsp;mm by default, up to 200&nbsp;mm) at the
        configured frequency, then back. Because it's a true retroreflector rather than
        an abstract path-length tag, this doubles as a physical model of a mechanical
        retroreflecting delay stage: moving it by Δx really does add 2Δx of round-trip
        path, computed from the actual traced geometry.</p>`,
      formulas: [],
      limitations: `<p>Reflectivity is a single flat percentage applied identically to
        both mirror surfaces, with the same caveats as the plain mirror: no angle- or
        polarization-dependence, and no wavelength-dependent coating behavior. The
        delay-line motion is an idealized triangle wave — no modeled stage inertia, servo
        settling time, or velocity ripple — and, like the piezo stage's scanning, it
        drives the traced geometry directly rather than a separate abstract path-length
        parameter.</p>`,
    },
    related: ['mirror', 'cmirror', 'cmirrorx', 'galvo'],
    citations: [
      { label: 'NASA — Retroreflectors from Apollo & Mars', url: 'https://www.nasa.gov/image-article/retroreflectors-from-apollo-mars/' },
      { label: 'Wikipedia — List of retroreflectors on the Moon', url: 'https://en.wikipedia.org/wiki/List_of_retroreflectors_on_the_Moon' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Retroreflectors', url: 'https://www.rp-photonics.com/retroreflectors.html' },
    ],
  },
  {
    type: 'dmirror',
    summary: "A mirror coated to one sharp edge, the pickoff of folded compressors: it reflects each beam on its first or second pass and lets the other go by.",
    title: 'D-shaped mirror',
    category: 'Mirrors',
    realWorld: {
      html: `
        <p>A round mirror cannot sit close to a beam: its mount, its bevel and the last
        millimetre of uncoated glass all get in the way. A <strong>D-shaped mirror</strong>
        is cut along a chord and coated right up to that straight edge, which is left sharp
        rather than bevelled. Two beams a few millimetres apart can then be separated: one
        passes just beside the edge, the other lands on the coating next to it and is
        reflected away.</p>
        <p>That is the job it does in a prism or grating compressor. The beam goes in past
        the edge, through the dispersive elements to a fold mirror that sends it back a
        little displaced, through the elements again, and onto the D-shaped mirror, which
        picks the compressed beam off. In the lab the displacement is usually vertical: the
        incoming beam passes just above the mirror and the returning one, a few millimetres
        lower, is reflected out.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>The canvas is a top view, where the lab's vertical displacement cannot be drawn: the
        beam going out and the one coming back lie on the same line. So the D-shaped mirror
        counts how many times each beam meets its face and reflects only on the pass set by
        <strong>Reflects on</strong>. On <em>Second pass</em>, the default, a beam goes by the
        first time, unchanged and without loss, as if it passed just above the edge, and is
        reflected when it comes back. On <em>First pass</em> it is reflected the first time and
        goes by on its return. Every pass after the second behaves as the second. When it
        reflects, it does so as a flat <a href="../mirror/">mirror</a> does, with the same
        reflectivity settings.</p>
        <p>Only hits on the face count. A pickoff laid out in the plane, with the return
        displaced <em>sideways</em> so the incoming beam passes beside the mirror's edge and
        never touches it, has the return as its first pass: set it to <em>First pass</em>.
        Each beam keeps its own count, so two separate beams that each meet the mirror once
        are both reflected, or both let by. The drawing marks which end is the sharp, coated
        edge (square, with a short bar) and which is the round back; <strong>Sharp
        edge</strong> flips it and does not change how the mirror acts.</p>
        <p>For a dispersive double pass, send the beam back with a flat end mirror rather than
        with a <a href="../retroreflector/">retroreflector</a>: an in-plane roof reflector
        reverses the colours' order across the beam, so the second pass doubles the spatial
        chirp instead of undoing it.</p>`,
      formulas: [],
      limitations: `<p>Only the reflecting face is traced. The substrate, the uncoated
        back and the mount do not block light, and the edge is perfectly sharp: real
        D-shaped mirrors clip a beam that comes within a few hundred micrometres of the edge
        and scatter a little from it. Which pass reflects is the user's choice, not worked out
        from beam heights, and a beam that goes by is not checked for clearing the edge.
        Light a fiber relaunches starts a new count. Reflectivity has the plain mirror's
        caveats: no angle, polarization or wavelength dependence.</p>`,
    },
    related: ['mirror', 'retroreflector', 'prism', 'grating'],
    citations: [],
    resources: [
      { label: 'Newport — Beam pickoff with D-shaped mirrors (application note)', url: 'https://www.newport.com/n/d-shaped-beam-pickoff' },
      { label: 'L. Kong and M. Cui, single-prism femtosecond pulse compressor with a D-shaped pickoff (arXiv:1306.5011)', url: 'https://arxiv.org/abs/1306.5011' },
    ],
  },
  {
    type: 'eye', title: 'Human eye', category: 'Detectors',
    summary: "A reduced eye: a pupil and one lens focus light onto a retina that detects it and can reflect part of it back, mirror-like or diffusely.",
    realWorld: {
      html: `<p>The eye forms an image on the retina using the refractive power of the cornea and crystalline lens, about 60 dioptres in total, in an eyeball about 24 mm long${cite(2)}. Schematic eyes describe it at very different levels of detail, from a single refracting surface to four aspheric surfaces with a gradient-index lens${cite(1)}. The iris sets the pupil, between roughly 2 mm in bright light and 8 mm in the dark${cite(3)}. An eye whose power does not match its length is myopic (too strong) or hyperopic (too weak), and the spectacle power that corrects it is its refractive error. The fundus sends a small fraction of the light back from several layers${cite(6)}: Delori and Pflibsen measured an equivalent reflectance of about 1–2 % at 560 nm and 10–12.5 % at 805 nm, depending on the retinal site${cite(4)}. Most of it is diffuse; a smaller directional part, guided by the cone photoreceptors, returns towards a preferred region of the pupil, usually near its centre${cite(5, 10)}. This returned light is what ophthalmoscopes, fundus cameras, scanning laser ophthalmoscopes and OCT systems detect.</p>`,
      formulas: [
        { tex: String.raw`P = \frac{1000}{f}`, caption: 'Optical power P in dioptres from the focal length f in millimetres.' },
        { tex: String.raw`E = \frac{1000}{L} - P`, caption: 'Refractive error E for an eye of length L (mm): negative is myopic, positive hyperopic, both at the eye\'s lens.' },
        { tex: String.raw`\eta = R\,d\,\sin^2\alpha`, caption: 'Share η of the light reaching the retina that leaves the pupil diffusely, for reflectivity R, diffuse share d and pupil half-angle α seen from the retina.' },
      ],
      html2: `<h3>More detailed eye models</h3>
        <p>A schematic eye is built for a purpose, and the simplest one that answers the question is usually the best${cite(1)}. A reduced eye, with one refracting surface or one thin lens, gets the power, the focus and the refractive error right, which is enough to explain how an ophthalmoscope, a fundus camera or a model eye on the bench works. Finer questions need finer models:</p>
        <ul>
          <li><strong>Finite schematic eyes</strong> trace real rays through four aspheric surfaces, two of the cornea and two of the lens, to a curved retina, with the pupil in front of the lens. They predict spherical aberration, off-axis aberrations over a wide field, and how the eye changes as it accommodates${cite(7, 8)}.</li>
          <li><strong>Gradient-index lenses</strong> replace the uniform crystalline lens with one whose index rises towards its centre, as in the real lens. Such models reproduce measured spherical aberration and predict chromatic aberration${cite(2)}, change with the refractive error of myopic eyes${cite(12)}, or, with a tilted and decentred lens, match aberrations measured across 80° of the horizontal visual field${cite(13)}.</li>
          <li><strong>Individual aberrations</strong> vary widely from eye to eye; population studies describe them statistically with Zernike polynomials${cite(11)}.</li>
          <li><strong>Chromatic dispersion</strong>: the cornea, humours and lens are dispersive, so the eye focuses blue light in front of red light; their indices follow Cauchy's equation${cite(14)}.</li>
          <li><strong>The fundus reflection</strong> depends strongly on wavelength and comes from several layers, from the photoreceptors to the pigment epithelium and the blood-filled choroid${cite(15, 4, 6)}. Monte Carlo models of light transport through these layers agree well with measured spectra${cite(16)}. Part of the reflection is directional: guided back by the cones, it peaks in a preferred region of the pupil, usually near the centre and different from one person to another, and its strength depends on where the light entered${cite(10, 5)}.</li>
          <li><strong>Exposure limits</strong> for light entering the eye depend on wavelength, exposure duration and the size of the retinal image, and ophthalmic instruments are assessed against them${cite(9)}.</li>
        </ul>`,
    },
    inOpticalSetup: {
      html: `<p>OpticalSetup models a <em>reduced eye in air</em>: the pupil clips incoming rays, one thin lens at the pupil bends them, and the retina sits one <em>eye length</em> behind it, where a retinal detector records the signal. A new eye is the textbook 60 D eye: 16.7 mm focal length, the same length, and a 4 mm pupil. Its length is the air-equivalent one, shorter than the 24 mm of a real eyeball${cite(2)}, so that ray angles inside and outside the eye stay right.</p><p>Set the power as a <em>focal length</em> or in <em>dioptres</em>: both edit the same lens, and a sketch stores the focal length whichever you choose. The <em>Refractive error</em> line compares the power with the length; change either to model a myopic or hyperopic eye and watch the retinal spot spread.</p><p><em>Retinal reflectivity</em> (0–100 %, default 0) sends that fraction of the light back from the retina. <em>Diffuse share</em> splits it: the mirror-like part goes back through the lens, so a collimated beam focused on the retina returns collimated, like a cat's eye, and the eye can stand in for the lens-and-mirror pair that ophthalmic instruments use to model it. The diffuse part scatters in all directions as a Lambertian surface would. Only the part headed for the pupil can leave, so it is traced as a small fan across the pupil carrying exactly that share; what would hit the eye wall is absorbed. A beamsplitter in front of the eye routes either return to a camera or detector.</p><p>The retinal reading counts all the light that reaches the retina, whatever fraction is reflected, and the inspector shows it in watts, carried from the sources' configured power like a power meter's reading. Light arriving at the back of the eyeball is blocked by the eye wall: it neither reaches the retina nor reflects. Sketches saved before the 60 D defaults open with the 30 mm eye, 12 mm pupil and 30 mm focal length they were drawn with.</p>`,
      html2: `<h3>Making the eye more realistic</h3>
        <p>Every eye setting is yours to choose: start from the 60 D default and change only what your setup needs.</p>
        <ul>
          <li><strong>A refractive error</strong> E (negative for myopia): change the power to 1000/L − E and keep the length, or change the length to 1000/(P + E) and keep the power. A −3 D myopic eye is the default eye at about 62.9 D, or the default eye lengthened to about 17.6 mm.</li>
          <li><strong>Looking at something near</strong>: an object d metres away needs 1/d extra dioptres of accommodation, 2.5 D for a page at 40 cm. Add them to the power.</li>
          <li><strong>The pupil</strong>: about 2–3 mm in bright light and 6–8 mm when dark-adapted or dilated${cite(3)}.</li>
          <li><strong>A bench model eye</strong>, a lens with a target at its focus as used to test ophthalmic instruments: set the focal length to the lens's, the eye length equal to it, and the retinal reflectivity to the target's reflectance (close to 100 % for a mirror). Then choose a 0 % diffuse share for a mirror target or 100 % for a white card; the diffuse-share control appears once the reflectivity is above zero.</li>
          <li><strong>The fundus reflection at your wavelength</strong>, as an illustrative starting point rather than a calibrated value. Delori and Pflibsen report an <em>equivalent reflectance</em>, calibrated for a diffusely reflecting fundus behind clear media in an eye of 22 mm focal length. At the nasal fundus and at the fovea it is about 1.4 and 0.3 % at 480 nm, 2.3 and 1.2 % at 560 nm, 6.4 and 3.3 % at 610 nm, 10.2 and 6.7 % at 675 nm, and 12.5 and 10.4 % at 805 nm, and individual eyes differ from these averages by tens of percent${cite(4)}. Set the retinal reflectivity first, then the diffuse share to 100 %. This eye collects diffuse light over its own length L, so the same reflectivity returns about (22 mm / L)² as much light, 1.7 times as much in the default 16.7 mm eye; to match the measured return with the same pupil, multiply the tabulated value by (L / 22 mm)², about 0.58 for the default eye.</li>
          <li><strong>A directional return</strong>: a diffuse share a little below 100 % adds a mirror-like part, the closest this eye comes to the cone-guided light of a real retina.</li>
        </ul>
        <p>What the eye cannot do is listed under <em>Simplified vs. reality</em> below; the detailed models above are the ones to reach for when those limits matter.</p>`,
      limitations: `<p>This is a geometric teaching model, not an anatomical eye prescription. One thin lens replaces the cornea and crystalline lens, so the pupil and the lens coincide: an instrument that images a source exactly into the pupil (Maxwellian view) is approximated, not reproduced. It is not a finite schematic eye with aspheric surfaces and a curved retina${cite(7, 8, 2)}, so it does not predict visual acuity, diffraction, aberrations, accommodation dynamics or retinal physiology.</p><p>The retina is a single plane. Its diffuse share uses the 3-D Lambertian fraction for a round pupil, exact on axis and estimated from the in-plane extent off axis; there are no retinal layers, no depth structure and no wavelength dependence, although the real fundus reflects five to eight times more at 805 nm than at 560 nm${cite(4)}. The mirror-like part reflects specularly, whereas the directional light of a real retina returns towards a preferred region of the pupil, usually near its centre, with a strength that depends on where the light entered${cite(10)}. The power at the retina is not compared with any exposure limit${cite(9)} and must not be used for laser-safety decisions. The carrier phase through the eye is not modeled, so the eye's return adds power to an interferometer's output but does not form fringes.</p>`,
    },
    citations: [
      { label: 'D. A. Atchison and L. N. Thibos, "Optical models of the human eye," Clinical and Experimental Optometry 99(2), 99–106 (2016)', url: 'https://doi.org/10.1111/cxo.12352' },
      { label: 'H.-L. Liou and N. A. Brennan, "Anatomically accurate, finite model eye for optical modeling," J. Opt. Soc. Am. A 14(8), 1684–1695 (1997)', url: 'https://doi.org/10.1364/JOSAA.14.001684' },
      { label: 'A. B. Watson and J. I. Yellott, "A unified formula for light-adapted pupil size," Journal of Vision 12(10):12 (2012)', url: 'https://doi.org/10.1167/12.10.12' },
      { label: 'F. C. Delori and K. P. Pflibsen, "Spectral reflectance of the human ocular fundus," Applied Optics 28(6), 1061–1077 (1989)', url: 'https://doi.org/10.1364/AO.28.001061' },
      { label: 'J. van de Kraats and D. van Norren, "Directional and nondirectional spectral reflection from the human fovea," J. Biomed. Opt. 13(2), 024010 (2008)', url: 'https://doi.org/10.1117/1.2899151' },
      { label: 'T. T. J. M. Berendschot, P. J. DeLint and D. van Norren, "Fundus reflectance — historical and present ideas," Progress in Retinal and Eye Research 22(2), 171–200 (2003)', url: 'https://doi.org/10.1016/S1350-9462(02)00060-5' },
      { label: 'R. Navarro, J. Santamaría and J. Bescós, "Accommodation-dependent model of the human eye with aspherics," J. Opt. Soc. Am. A 2(8), 1273–1280 (1985)', url: 'https://doi.org/10.1364/JOSAA.2.001273' },
      { label: 'I. Escudero-Sanz and R. Navarro, "Off-axis aberrations of a wide-angle schematic eye model," J. Opt. Soc. Am. A 16(8), 1881–1891 (1999)', url: 'https://doi.org/10.1364/JOSAA.16.001881' },
      { label: 'F. C. Delori, R. H. Webb and D. H. Sliney, "Maximum permissible exposures for ocular safety (ANSI 2000), with emphasis on ophthalmic devices," J. Opt. Soc. Am. A 24(5), 1250–1265 (2007)', url: 'https://doi.org/10.1364/JOSAA.24.001250' },
      { label: 'S. A. Burns, S. Wu, F. Delori and A. E. Elsner, "Direct measurement of human-cone-photoreceptor alignment," J. Opt. Soc. Am. A 12(10), 2329–2338 (1995)', url: 'https://doi.org/10.1364/JOSAA.12.002329' },
      { label: 'L. N. Thibos, X. Hong, A. Bradley and X. Cheng, "Statistical variation of aberration structure and image quality in a normal population of healthy eyes," J. Opt. Soc. Am. A 19(12), 2329–2348 (2002)', url: 'https://doi.org/10.1364/JOSAA.19.002329' },
      { label: 'D. A. Atchison, "Optical models for human myopic eyes," Vision Research 46(14), 2236–2250 (2006)', url: 'https://doi.org/10.1016/j.visres.2006.01.004' },
      { label: 'J. Polans, B. Jaeken, R. P. McNabb, P. Artal and J. A. Izatt, "Wide-field optical model of the human eye with asymmetrically tilted and decentered lens that reproduces measured ocular aberrations," Optica 2(2), 124–134 (2015)', url: 'https://doi.org/10.1364/OPTICA.2.000124' },
      { label: 'D. A. Atchison and G. Smith, "Chromatic dispersions of the ocular media of human eyes," J. Opt. Soc. Am. A 22(1), 29–37 (2005)', url: 'https://doi.org/10.1364/JOSAA.22.000029' },
      { label: 'D. van Norren and L. F. Tiemeijer, "Spectral reflectance of the human eye," Vision Research 26(2), 313–320 (1986)', url: 'https://doi.org/10.1016/0042-6989(86)90028-3' },
      { label: 'S. J. Preece and E. Claridge, "Monte Carlo modelling of the spectral reflectance of the human eye," Physics in Medicine and Biology 47(16), 2863–2877 (2002)', url: 'https://doi.org/10.1088/0031-9155/47/16/303' },
    ],
    resources: [
      { label: 'D. A. Atchison, Optics of the Human Eye, 2nd ed. (CRC Press, 2023)', url: 'https://www.routledge.com/Optics-of-the-Human-Eye/Atchison/p/book/9781003128601' },
    ],
    related: ['lens', 'bs', 'camera', 'display'],
  },
  {
    type: 'generaldetector', title: 'General detector', category: 'Detectors',
    summary: "Collects light at one sensor face and reports multiple beam properties, combining power, spectrum, polarization, wavefront, and pulse information in one instrument.",
    realWorld: { html: `<p>A laboratory normally measures optical power, spectrum, polarization, beam shape, and pulse timing with different instruments. Each instrument has its own acceptance, resolution, and calibration; no single generic detector replaces all of them.</p>` },
    inOpticalSetup: {
      html: `<p>The general detector combines the workbench's supported readings at one active face. Point the face toward the incoming beam and attach a detector screen to inspect the available views. The example uses a pulsed source so both spectral and temporal properties are present.</p><p>Its inspector card also lists the Gaussian beam of every laser or supercontinuum drawn with a size that reaches it, one block per beam: the 1/e² radius, the wavefront and its radius of curvature, the waist and how far ahead or behind it lies, the Rayleigh range, M² and the Gouy phase. Real instruments see less, and their cards show only that: a camera the beam's size on its face, a wavefront detector its size and wavefront, and a photodetector, PMT or power meter none of it.</p><p>Reduce the active height or move the detector off-axis to see how clipping changes the collected signal. Power in watts depends on the source power specified in the scene.</p>`,
      limitations: `<p>This is a convenient composite diagnostic, not a model of one physical instrument. Its wavefront and spectral readings inherit the ray tracer's approximations; it does not add a calibrated noise floor or independent laboratory measurements.</p>`,
    }, related: ['detector', 'powermeter', 'spectrometer', 'polarimeter', 'display'],
  },
  {
    type: 'display', title: 'Detector screen', category: 'Detectors',
    summary: "Shows the live readings of a linked detector on the canvas, with sensor-specific views and a data cable that never changes optical propagation.",
    realWorld: { html: `<p>A detector's readout electronics turn its electrical output into numbers or plots. A display shows the information measured by the connected instrument; a cable to the display is a signal connection, not another optical path.</p>` },
    inOpticalSetup: {
      html: `<p>Select <em>Sensor input</em> to link the screen to a detector. Available views follow that sensor's capabilities, and the display adapts its information density to its drawn size. The cable carries data only: moving the screen or routing its cable across a beam cannot attenuate or deflect the light.</p><p>The example links a screen to a power meter behind a neutral-density filter. Change the filter transmission to change the reading, then move the screen to see that its position has no optical effect.</p>`,
      limitations: `<p>The screen does not measure light itself or add properties absent from the linked sensor. It models no electronics noise, cable delay, or acquisition hardware.</p><p>The pulse entry shows the duration that arrives: dispersed where the duration model answers, <em>Unavailable</em> where it declines, and the source's configured duration only where no model applies, such as a mixture of trains. Before this, it always repeated the configured duration, so a screen on a setup with glass in the beam now reads a different, dispersed number.</p>`,
    }, related: ['generaldetector', 'powermeter', 'camera', 'probe'],
  },
  {
    type: 'delayline', title: 'Mechanical delay line', category: 'Pulse Timing',
    summary: "Adds an adjustable optical path to delay pulses, keeping the outgoing beam on its axis.",
    realWorld: {
      html: `<p>A mechanical optical delay line changes the distance traveled by light using a translation stage and folding mirrors or a retroreflector. Time-resolved experiments use this change to vary the arrival of one pulse relative to another. The path multiplier depends on the number of passes through the moving section${cite(1)}.</p>`,
      formulas: [{ tex: String.raw`\Delta t = \frac{\Delta L}{c}`, caption: 'For an extra optical path ΔL in vacuum. A simple double-pass stage moving by x adds ΔL = 2x.' }],
    },
    inOpticalSetup: {
      html: `<p><em>Extra optical path</em> specifies the added path directly, in millimetres. Do not multiply it by two again. Static mode holds one value; periodic sweep moves between the configured path limits. The outgoing beam keeps its axis while downstream pulse timing includes the added path.</p><p>The example adds 100 mm, corresponding to about 334 ps in vacuum. Compare the beam probes before and after the element, then change the path to see the timing offset change.</p>`,
      limitations: `<p>The folded path is represented by a compact element, not individually traced moving mirrors. It does not calculate carriage vibration, alignment drift, or stage acceleration. It delays pulses; it does not compensate their dispersion.</p>`,
    }, citations: [{ label: 'Newport — Selecting delay lines for optical time-resolved measurements', url: 'https://api.p1.mks.com/medias/sys_master/images/images/hda/h0d/8797261398046/Selecting-delay-lines-for-optical-measurements.pdf' }],
    related: ['retroreflector', 'pulsecompressor', 'pulsedlaser', 'autocorrelator'],
  },
  {
    type: 'chopper', title: 'Chopper', category: 'Modulators',
    summary: "Periodically interrupts light with an adjustable frequency and duty cycle, showing gated pulse trains and a schematic chopped pattern for continuous beams.",
    realWorld: { html: `<p>An optical chopper uses a rotating slotted wheel to interrupt a beam. Chopping frequency describes how often the beam is interrupted, while duty cycle describes the fraction of each cycle that remains open. Commercial systems offer different wheel patterns and frequency ranges${cite(1)}.</p>` },
    inOpticalSetup: {
      html: `<p>Enable <em>Modulate on/off</em>, set <em>Chop frequency</em> in hertz, and adjust the on fraction and gate offset. Pulsed illumination is gated in time. CW light is drawn in visible chunks, while its detector reading uses duty-averaged power.</p><p>The example sends CW light through a 50% gate to a detector. Lower the on fraction to shorten the drawn illuminated sections and reduce the average reading. Disable modulation to restore uninterrupted transmission.</p>`,
      limitations: `<p>The chunk spacing is schematic, not the physical distance traveled between openings. Blade-edge transit, motor jitter, and diffraction are omitted; the drawn wheel is not a specification for a particular commercial chopper.</p>`,
    }, citations: [{ label: 'Thorlabs — Optical Chopper System and Chopper Wheels', url: 'https://www.thorlabs.com/optical-chopper-system-and-chopper-wheels' }], related: ['aom', 'pulsedlaser', 'detector', 'probe'],
  },
  {
    type: 'crystal', title: 'Crystal', category: 'Nonlinear Optics',
    summary: "Converts a chosen fraction of incident light into harmonic, parametric, mixed, supercontinuum, or custom output, with an option to retain the residual pump.",
    realWorld: {
      html: `
        <p>A <strong>nonlinear optical crystal</strong> responds to intense light with a polarization that is no longer simply proportional to the optical field. In the perturbative regime the nonlinear contributions are usually small compared with the linear polarization, and the induced polarization can be expanded in powers of the field: the linear susceptibility χ⁽¹⁾ gives the linear refractive response, the second-order susceptibility χ⁽²⁾ mixes pairs of fields, and the third-order χ⁽³⁾ mixes three${cite(1)}. Written this way the expansion is a scalar shorthand: the susceptibilities are tensors and depend on the frequencies of the interacting fields${cite(1)}. Symmetry determines which terms are allowed, and intense laser fields make many nonlinear effects readily observable${cite(1)}. The laser enabled landmark optical frequency-conversion experiments, including the 1961 demonstration by Franken and colleagues, who focused a pulsed ruby laser into crystalline quartz and detected its second harmonic${cite(2)}.</p>`,
      formulas: [
        { tex: 'P = \\varepsilon_0\\left(\\chi^{(1)}E + \\chi^{(2)}E^{2} + \\chi^{(3)}E^{3} + \\dots\\right)', caption: 'Scalar shorthand for the induced polarization expanded in powers of the optical field E; the full response is tensorial and frequency dependent.' },
      ],
      html2: `
        <h3>Nonlinear processes</h3>
        <p>For the bulk electric-dipole response, χ⁽²⁾ vanishes in any inversion-symmetric medium — an unbiased isotropic gas, liquid or glass, or a centrosymmetric crystal — so second-order processes need a material without inversion symmetry. The rule concerns the bulk: surfaces and interfaces break the symmetry, which is why SHG also serves as a diagnostic of surface properties${cite(3)}. χ⁽³⁾ is symmetry-allowed in centrosymmetric media as well${cite(1)}. The main processes are:</p>
        <ul>
          <li><strong>Second-harmonic generation</strong> (SHG): two photons at ω combine into one at 2ω${cite(1, 3)}.</li>
          <li><strong>Sum- and difference-frequency generation</strong> (SFG, DFG): two input frequencies ω<sub>1</sub> and ω<sub>2</sub> produce ω<sub>1</sub> + ω<sub>2</sub> or |ω<sub>1</sub> − ω<sub>2</sub>|${cite(1)}.</li>
          <li><strong>Parametric amplification and oscillation</strong>: one pump photon splits into a signal and an idler photon. In a single pass it can amplify a weaker input wave, as an optical parametric amplifier (OPA); in a resonator that feeds the signal or idler back it can sustain oscillation above threshold, as an optical parametric oscillator (OPO), described below${cite(1)}.</li>
          <li><strong>Third-harmonic generation</strong> (THG): light at ω produces 3ω, either directly through χ⁽³⁾ or sequentially through two second-order steps, SHG to 2ω followed by sum-frequency mixing of 2ω with the remaining ω${cite(1, 3)}. The sequential route can be implemented with separate SHG and SFG stages, and in well-designed systems it can be far more efficient than the direct one${cite(3)}.</li>
        </ul>
        <p>The strength of a χ⁽²⁾ interaction is expressed by an effective coefficient d<sub>eff</sub>, a combination of χ⁽²⁾ tensor components set by the crystal, the propagation direction and the polarizations; it is not a single material constant${cite(1)}.</p>
        <h3>Phase mismatch</h3>
        <p>Energy conservation is not enough. In collinear SHG the harmonic is driven by a polarization wave that travels with the fundamental, at wavevector 2k<sub>ω</sub>, but it propagates freely with its own wavevector k<sub>2ω</sub>, and dispersion generally makes the two differ. Harmonic light generated at different depths in the crystal then adds with different phases. Over one <strong>coherence length</strong> the driven and free waves slip by π; beyond it, newly generated contributions interfere destructively with the existing harmonic, and, without pump depletion, the harmonic intensity oscillates with crystal length instead of growing${cite(4)}. For an undepleted plane-wave fundamental, negligible absorption and no harmonic at the input, the magnitude of the harmonic field after a crystal of length L is proportional to L·|d<sub>eff</sub>|·|sinc(ΔkL/2)| for a fixed fundamental field, with sinc(x) = sin(x)/x and sinc(0) = 1, so the harmonic intensity is quadratic in the fundamental intensity and falls away once |Δk|L is no longer small${cite(4)}.</p>`,
      formulas2: [
        { tex: '\\Delta k = k_{2\\omega} - 2k_{\\omega}, \\qquad \\ell_c = \\frac{\\pi}{|\\Delta k|} = \\frac{\\lambda}{4\\,|n_{2\\omega} - n_{\\omega}|}', caption: 'Phase mismatch and coherence length for SHG, with λ the fundamental vacuum wavelength and the refractive indices those of the chosen propagation direction and polarizations. At perfect phase matching ℓ_c is unbounded.' },
        { tex: 'I_{2\\omega} \\propto d_{\\text{eff}}^{2}\\,L^{2}\\,I_{\\omega}^{2}\\,\\operatorname{sinc}^{2}\\!\\left(\\frac{\\Delta k\\,L}{2}\\right)', caption: 'Undepleted plane-wave SHG, with sinc(x) = sin(x)/x and sinc(0) = 1: quadratic in the fundamental intensity and peaked at Δk = 0.' },
      ],
      html3: `
        <h3>Phase matching</h3>
        <p><strong>Phase matching</strong> makes Δk vanish. In <strong>birefringent phase matching</strong> the interacting waves travel with different polarizations, so that birefringence offsets the dispersion between fundamental and harmonic — in a uniaxial crystal, through the difference between ordinary and extraordinary refractive indices${cite(4)}. Giordmaine, and Maker and colleagues, reported it in 1962${cite(5, 6)}. It is often tuned by the angle between the beam and the crystal's optic axis${cite(7)}. For general propagation directions in a birefringent medium, an extraordinary wave's energy flow is not parallel to its wavevector, so the beams drift apart. This <strong>spatial walk-off</strong> can reduce beam overlap and limit the useful interaction length; suitable principal-axis geometries avoid it${cite(4, 7)}.</p>
        <p>In the sinc² law above the tolerable phase mismatch scales as 1/L: a longer crystal gives more phase-matched, undepleted conversion but tolerates a smaller Δk. Acceptance in wavelength, angle or temperature inherits that 1/L scaling where Δk varies linearly with the tuning parameter near the operating point${cite(8)}. If the first derivative vanishes but the second does not, the leading mismatch is quadratic in the detuning and the acceptance scales as L<sup>−1/2</sup> instead.</p>
        <p>Temperature changes the refractive indices and hence the phase mismatch. Where a suitable principal-axis configuration exists — in a uniaxial crystal, propagation at 90° to the optic axis — temperature can tune phase matching with reduced first-order angular sensitivity and no birefringent spatial walk-off. This is <strong>noncritical phase matching</strong>; temperature tuning alone does not imply it${cite(7)}.</p>
        <p><strong>Quasi-phase matching</strong> takes a different route. Instead of matching phase velocities, the sign of the nonlinear coefficient is periodically reversed, compensating the phase slip before new contributions start to cancel the harmonic; for the simplest first-order grating with a 50 % duty cycle, the reversal comes every coherence length. It was proposed by Armstrong, Bloembergen and colleagues in 1962 and became widely practical once patterned poling of ferroelectrics such as lithium niobate developed from the late 1980s. Because it does not require birefringent phase matching, all waves can share one polarization and access a large tensor component allowed by the material and geometry, propagation along a crystal axis can avoid birefringent spatial walk-off, and non-birefringent materials such as GaAs can be used. The price for a first-order grating is an effective coefficient of at most 2/π of d<sub>eff</sub>${cite(4, 9)}.</p>`,
      formulas3: [
        { tex: '\\Delta k_{\\text{QPM}} = \\Delta k - s\\,\\frac{2\\pi}{\\Lambda}, \\quad s = \\pm 1, \\qquad |d_1| = \\frac{2}{\\pi}\\,|d_{\\text{eff}}|\\,\\sin(\\pi D)', caption: 'First-order quasi-phase matching with a grating of period Λ and duty cycle D (0 ≤ D ≤ 1), with s chosen to match the sign of Δk: matched when Δk_QPM = 0, so that Λ = 2π/|Δk| = 2ℓ_c, with the effective coefficient |d_1| largest at D = ½.' },
      ],
      html4: `
        <h3>Temporal walk-off and practical design</h3>
        <p>Spatial walk-off separates beams in space. Ultrashort pulses can also separate in time, because their group velocities differ: over a length L the relative delay between pulses a and b is L·|1/v<sub>g,a</sub> − 1/v<sub>g,b</sub>|. Once this <strong>temporal walk-off</strong> is comparable to the pulse duration, the loss of temporal overlap limits the useful interaction length${cite(4, 8)}.</p>
        <p>Walk-off can also be put to use. In a long crystal where the fundamental and the second harmonic travel at very different group velocities, the phase-matching bandwidth for the harmonic becomes very narrow while a broad fundamental spectrum can still sum into it, so a broadband femtosecond fundamental is doubled into a <strong>narrowband picosecond second harmonic</strong>: spectral compression rather than the broadening a thin crystal gives. Marangoni and co-workers used a 25 mm periodically poled stoichiometric lithium tantalate crystal to turn tunable femtosecond pulses into 200 nJ second-harmonic pulses narrower than 8.5 cm⁻¹, tunable from 720 to 890 nm, at 20 % conversion efficiency${cite(10)}. The same spectral-compression approach can produce narrowband green light to pump a picosecond optical parametric oscillator: Genchi and co-workers doubled a 1030 nm femtosecond laser in LBO to 515 nm with spectral compression, at about 40 % conversion, and used the picosecond green to pump a picosecond OPO for broadband stimulated Raman scattering microspectroscopy${cite(11)}.</p>
        <p>A real conversion stage is therefore designed around more than one phase-matching condition: the wavelengths involved and the crystal's transparency and absorption there, the allowed polarizations with the crystal cut or poling period, the operating temperature, the crystal length and focusing, the pulse duration, and coating and optical-damage limits. d<sub>eff</sub>, the acceptance bandwidths and the walk-off must be evaluated for the selected material, wavelengths and geometry.</p>
        <h3>Supercontinuum</h3>
        <p><strong>Supercontinuum generation</strong> turns intense pulses into a broad continuum, often spanning hundreds of nanometres, rather than a new discrete line${cite(12)}. Early demonstrations came in 1970, when Alfano and Shapiro broadened picosecond pulses in glasses and crystals${cite(13, 14)}. In glass and optical fibers the broadening arises mainly from third-order effects: depending on pump duration and dispersion it can involve self-phase modulation, modulation instability, soliton dynamics, dispersive waves, four-wave mixing and Raman scattering, and in photonic crystal fibers it can exceed an octave${cite(12)}.</p>
        <p>A bulk crystal or glass does the same with a focused femtosecond beam: above the critical power for self-focusing the beam collapses into a filament, and self-phase modulation in it broadens the spectrum${cite(15)}. Where the spectrum ends depends on the medium, the pump wavelength and the conditions. Multiphoton absorption and plasma clamp the filament's intensity, and the higher the order of that absorption, set by the bandgap over the photon energy, the higher the clamped intensity and the broader the spectrum, so wide-bandgap media reach furthest into the blue; the blue cut-off is also constrained by the material's dispersion. Once the beam breaks up into several filaments, more energy adds no further broadening; chirping the input or moving its focus tunes the blue cut-off, while a low numerical aperture and a longer medium extend the red side, which also grows with the pump wavelength${cite(15)}. Pumped near 800 nm, sapphire typically spans about 410–1100 nm, YAG about 420–1600 nm, fused silica about 390–1000 nm and CaF₂ about 300–2000 nm; with 1.1–1.6 µm pumping YAG's blue cut-off holds near 530 nm while its infrared side keeps extending${cite(15)}. The near-infrared half is useful in its own right: a 10 mm YAG plate pumped at 1035 nm has provided a 1050–1300 nm Stokes band for multiplex CARS microscopy${cite(16)}.</p>`,
      html5: `
        <h3>Optical parametric oscillators</h3>
        <p>In an <strong>optical parametric oscillator (OPO)</strong> the process runs the other way: inside a χ⁽²⁾ crystal each converted pump photon splits into two lower-energy photons, the <em>signal</em> and the <em>idler</em>. Naming varies: the signal often denotes the higher-frequency output${cite(17)}, or the desired one${cite(1)}; this page instead calls the resonant wave the signal. Placing the crystal in a cavity that feeds one of them back lets the parametric gain overcome the cavity losses above threshold, making a tunable coherent source for spectral ranges that direct laser emission covers poorly or not at all${cite(17, 18)}.</p>`,
      formulas5: [
        { tex: '\\frac{1}{\\lambda_p} = \\frac{1}{\\lambda_s} + \\frac{1}{\\lambda_i}', caption: 'Energy conservation: one converted pump photon becomes one signal and one idler photon.' },
        { tex: '\\frac{P_s}{P_i} = \\frac{\\nu_s}{\\nu_i} = \\frac{\\lambda_i}{\\lambda_s}', caption: 'Manley–Rowe: signal and idler are generated with equal photon fluxes, so the generated powers divide in proportion to photon energy.' },
      ],
      html6: `
        <p>Because the photon fluxes are equal, the longer-wavelength output is always generated with the smaller share of the power; what finally leaves a resonator also depends on its output coupling and losses. Pumped at 532 nm with an 800 nm signal, the idler lies at 1588 nm and receives about a third of the converted power. The penalty grows with the wavelength ratio: for a single conversion step that extracts only the 5 µm output, a 1 µm pump supplies at most 20 % of its converted power to that wave${cite(19)}.</p>
        <p><strong>Threshold.</strong> Like a laser, an OPO oscillates only once the round-trip parametric gain overcomes the cavity losses; at threshold the two balance${cite(18, 19)}. Unlike a laser, it relies on no stored population inversion: parametric gain requires the pump to be present. For a singly resonant OPO, where only the signal is fed back, the ideal plane-wave model predicts complete pump depletion at (π/2)² ≈ 2.5 times threshold${cite(20)}; this is a theoretical limit, not a general operating point. Driven harder, signal and idler start converting back into pump light, so increasing pump power need not keep increasing the conversion efficiency${cite(19)}.</p>`,
      html7: `
        <p><strong>Linewidth.</strong> Energy conservation also holds for instantaneous frequency fluctuations, δν<sub>p</sub> = δν<sub>s</sub> + δν<sub>i</sub>, so pump fluctuations must appear on the signal, the idler or both. The cavity constrains the resonant wave, and the non-resonant wave takes up what the pump and resonant wave leave. Pump frequency fluctuations that the resonant wave does not follow appear on the non-resonant one, so imposing them on the resonant wave with active feedback is a way to remove them from the other${cite(20)}. This page and OpticalSetup call the resonant wave the signal; real OPOs resonate either. If pump and resonant wave fluctuate independently and both spectra are Gaussian, the non-resonant wave's frequency width is the quadrature sum of theirs; correlated fluctuations change that, which is why an idler can be narrower than its pump.</p>
        <p><strong>Common operating regimes:</strong></p>
        <ul>
          <li><strong>Synchronously pumped fs and ps OPOs.</strong> In the usual arrangement with one pulse per round trip, the cavity round trip is matched to the repetition period of a mode-locked pump, so each signal pulse is amplified by the next pump pulse, and the output pulse trains stay locked to the pump's. One MgO:PPLN oscillator pumped by 80–100 fs pulses near 1 µm at 80 MHz produced 400–600 fs signal pulses and an idler tunable from 3132 to 4273 nm${cite(21)}. Frequency-doubled mode-locked lasers can pump picosecond OPO sources for coherent Raman imaging; near-transform-limited pulses of a few picoseconds can provide bandwidths comparable to many molecular Raman bands, balancing spectral selectivity against peak intensity${cite(22)}.</li>
          <li><strong>Nanosecond OPOs</strong> pumped by Q-switched lasers are often used for high-energy pulses. Without spectral narrowing their linewidth is typically set mainly by the crystal's phase-matching bandwidth and the cavity, and is much broader than a single-frequency laser's${cite(19)}. The oscillation needs time to build up from noise during each pump pulse, which raises the threshold${cite(19)} and often makes the output pulses somewhat shorter than the pump's${cite(18)}.</li>
          <li><strong>Continuous-wave singly resonant OPOs</strong> pass the pump frequency fluctuations that the resonant wave does not follow on to the non-resonant wave${cite(20)}.</li>
        </ul>`,
    },
    inOpticalSetup: {
      html: `<p>Choose a conversion mode before expecting any output: with the default <em>None</em> the crystal does not interact with light at all. Every converting mode is a wavelength-and-power proxy that converts a fixed, authored fraction of the eligible incident light, whatever its intensity, and <em>Transmit residual pump</em> can keep the unconverted remainder on the same path; no residual branch is drawn at efficiencies of 99.9 % or more, and in non-OPO modes it is also omitted when the output centre wavelength equals the input centre wavelength.</p>
        <p><strong>The χ⁽²⁾ mode</strong> halves the wavelength of any incident light, and <strong>THG</strong> divides it by three: by default there is no phase-matching condition, so every input wavelength converts at any angle. THG maps a wavelength directly to a third of it; it does not simulate a cascaded SHG and SFG apparatus. The harmonic is that of a thin crystal at low conversion, which phase-matches the whole spectrum: its field is the n-th power of the input's. For a Gaussian pulse that makes it √n shorter and √n wider in frequency, with 1/n of the input's chirp, so doubling a 30 fs pulse gives 21 fs, and a pulse that arrives stretched to 51 fs gives 36 fs; glass after the crystal then stretches the harmonic at its own wavelength. For a sech² pulse at its transform limit the ratios are 0.69 (SHG) and 0.56 (THG) in duration. Where the pulse's shape in time is not known, the harmonic keeps its light and its duration is given as unavailable: a continuum, a dispersed sech² pulse, or colours that a prism or grating has spread apart at the crystal. Group-velocity mismatch, phase-matching bandwidth and depletion are not modelled; spectral compression in a long crystal, described above, is not either: to draw a narrowband harmonic, use a narrowband fundamental or a Custom output line. The example doubles a 1064 nm pulsed laser to 532 nm and separates the harmonic from the remaining pump with a dichroic, with a beam probe on each branch.</p>
        <p><strong>Phase matching</strong> is a setting of the χ⁽²⁾ mode. Choose <em>BBO, type I</em>, and the crystal becomes a plate of that thickness, cut with its optic axis at the angle you set to its face; the axis is drawn as a dashed line. Two s-polarized waves (out of the drawing plane) then make a p-polarized one, and the set efficiency is multiplied by sinc²(ΔkL/2) with the measured indices of BBO${cite(23)}, at the real angle of every ray. Turn the crystal by a few tenths of a degree and the harmonic goes; tune the laser and it comes back at another angle. The panel gives the angle θ and the one where Δk = 0, Δk·L, how far the crystal can be turned and a narrow line tuned before half is lost, and the walk-off. Light polarized in the plane does not convert: set the laser to 90°, or turn it with a half-wave plate. The sum frequency of two beams has an angle of its own, between those that double each.</p>
        <p>A short pulse is wider than a long crystal accepts. Its harmonic then keeps only the part of the spectrum that is phase matched, and lasts longer: 100 fs pulses at 800 nm give 71 fs at 400 nm from 0.1 mm of BBO and 150 fs from 1 mm, because the 400 nm light falls behind the 800 nm light by 0.19 ps per millimetre.</p>
        <p><strong>Supercontinuum</strong> replaces the converted light with a flat band. By default its edges come from the pump that arrives and the chosen medium — YAG, sapphire, fused silica or CaF₂ — using spectra reported in a review of bulk supercontinuum generation at a few pump wavelengths per medium${cite(15)}. At a pump the table includes, the band is the reference one — a single experiment, or a typical span or pump range the review summarises; between two, each edge is interpolated linearly, which is an illustration rather than a prediction, so a 1035 nm pump in YAG gives about 506–1776 nm. A pump outside the reference data this estimate includes, and continuous-wave input, draw no continuum; the literature reports other pumps too, and a manual range draws any band. The <em>Continuum</em> readout gives the band, says which kind of reference or interpolation it comes from, and notes when its red edge rests on a measurement limited by the detector. <em>Set manually</em> draws an authored band from any pump instead; scenes saved before the estimate existed open with their old 430–870 nm band as a manual range. <strong>Custom output</strong> is an authored output rather than a named physical process: it emits a single line at the entered wavelength, whatever the pump's bandwidth.</p>
        <p><strong>The same mode also mixes two beams</strong>, because one χ⁽²⁾ does both: a crystal that doubles a beam sums two of them as well. Each beam's second harmonic is drawn whatever else is present, and when a second wavelength reaches the crystal the pair also produces its sum frequency, 1/λ₃ = 1/λ₁ + 1/λ₂. Doubling takes its authored fraction of each beam first, and the mixing then takes its own fraction of what is left of <em>both</em> beams, which is what puts the mixed line in the same range as the two harmonics beside it: 30 % doubling with a 30 % mixing share turns two equal beams into harmonics at 0.30 each and a sum frequency at 0.42. No single-pass conversion fraction can be set above 60 % here. That is a cap this workbench imposes to keep authored fractions conservative, not a physical limit: published single-pass second-harmonic conversion reaches higher. OPO mode's pump depletion is a multi-pass result and has its own control and ceiling. The crystal pairs the incident light with every other wavelength present at least 1 nm away, each pair emitted once by its shorter beam, so three colours give three mixed lines. That holds with <em>Phase matching</em> off; with BBO chosen, a pair mixes as far as its angle and the s-polarized part of both beams allow, and the light two crossing beams make leaves between them. <em>Also generate difference frequency</em> adds 1/λ₁ − 1/λ₂ with λ₁ the shorter input, which is longer than that input but not necessarily longer than the other one — 400 nm with 1000 nm gives 667 nm, between the two; it is off by default, since that line usually falls outside the range a two-colour bench looks at. The <em>Two-beam mixing</em> readout names the pair, the output, and how far apart the two pulses arrive.</p>
        <p><strong>Mixing needs the two beams in one place.</strong> Only where both beams are can they mix, so two beams side by side on one crystal give nothing, and the panel says how far apart they pass. Bring them onto one axis with a dichroic, or cross them in the crystal with a lens. The signal follows the overlap of two round Gaussian beams: side by side at a distance d, with 1/e² radii w₁ and w₂, it is exp(−2d²/(w₁² + w₂²)) of the signal on one axis. Beams that cross at an angle are followed through an effective interaction length of 2&nbsp;mm, where they come closest inside the drawn body, which is far longer than most real crystals. Beams on one axis overlap fully, whatever their widths. A beam drawn as a <em>Simple line</em> counts as 1&nbsp;mm wide, a focused one as wide as its cone or its diffraction limit. The delay between two pulses is judged at that place too. Below 1 % nothing is drawn. Beams that run against each other are left out, as phase matching hardly ever allows them to mix; the crystal does not calculate it.</p>
        <p><strong>Only the mixing needs the two pulses together.</strong> Doubling needs one beam and happens whatever the timing, which is exactly what makes the mixed line a measurement: with two colours in one crystal the two second harmonics sit there unchanged, and the sum frequency appears between them only as the delay is brought to zero. That is how time zero is found on a bench. Each beam's arrival is its own optical path plus its emission offset, so moving a source, adding glass, or scanning a delay stage shifts it. For two Gaussian intensity envelopes of FWHM τ₁ and τ₂ arriving Δt apart, the signal is scaled by the overlap integral exp(−4 ln2 Δt²/(τ₁² + τ₂²)) and disappears below 2 % of its peak: scanning a delay through zero traces that curve, which is how time zero is found on a real bench. The mixed pulse is the product of the two envelopes, so its duration is (τ₁⁻² + τ₂⁻²)^(−1/2) — following the shorter input — and it peaks at the weighted mean of the two arrivals rather than at either one. Each pulse counts with the duration it has at the crystal, the one a detector would read there: glass, a filter or a compressor on the way changes it, so stretched pulses still mix some way off time zero and recompressed ones do not. A gate on either beam gates the signal, because both have to be there.</p>
        <p>Trains at the <strong>same repetition rate</strong> are modelled, together with a continuous beam, which is always present and needs no timing — and so are trains at rates <strong>one a whole multiple of the other</strong>, f and f/n: an oscillator beside its pulse-picked copy, or an amplifier at 1 kHz beside its 80 MHz seed. Both are taken as locked to one clock, as equal rates are, so each pulse of the slower train meets the nearest pulse of the faster one, the same one in every n. The mixed light is then a train at the slower rate, the delay is read at that coincidence, and the faster beam offers the pair only the pulses that are met — one in n of them; the authored mixing fractions are not changed by the slower train's larger pulse energies. Other ratios are not drawn at all: they are not a physical impossibility — 80 MHz and 60 MHz coincide at 20 MHz, and slightly detuned trains sweep through the delay, which is what asynchronous optical sampling uses — but this model keeps no pulse-by-pulse bookkeeping for them, so it reports the timing as not modelled instead of inventing a result. Whenever a pair is present and no signal is drawn, the workbench says which of the two reasons applies.</p>
        <p><strong>OPO mode</strong> models a singly resonant oscillator phenomenologically. Set the pump wavelength the crystal is phase-matched for, its acceptance window, and the resonant signal wavelength; the idler is shown as a readout. Pump light converts when its centre lies inside the acceptance window, whatever its bandwidth. A laser pulse that reaches the crystal by one path, or its harmonic, is one pump, also behind glass: its centre and width are those of the arriving spectrum, and a duration set as a multiple of the pump's counts from the one it has at the crystal. The signal stays where the cavity holds it and the idler follows the arriving pump by energy conservation. Signal and idler light generated by this OPO, and its descendants, is not converted again by the same OPO; a returning residual pump may convert again, and another crystal can convert the generated light. Its figure is <em>Pump depletion</em>, the fraction of the pump the oscillator removes, divided between signal and idler by the lossless Manley–Rowe split. It is a separate control from the single-pass modes' conversion efficiency because it is a different measurement: depletion builds up as the resonant signal is amplified over many round trips, and singly resonant OPOs are reported at 78 % depletion${cite(21)}. It goes up to 95 %; scenes saved when the OPO shared the conversion efficiency carry that value over.</p>
        <p><strong>Linewidths</strong> are handled as FWHM in wavenumber. <em>Signal as wide as the pump</em> is a heuristic for synchronously pumped fs and ps OPOs; <em>Signal width set</em> suits ns and CW OPOs, where the cavity sets it; in both, the idler is derived as the uncorrelated Gaussian sum. <em>Signal and idler widths set</em> takes both from a measured or specified system. A zero width is a single line and a narrow width a Gaussian in wavelength; an output wider than 1 % of its frequency is represented by a finite sampled wavelength distribution drawn from its Gaussian in wavenumber, which leans toward long wavelengths. Dichroics, filters and spectrometers downstream act on these new spectra rather than on the pump's. At exactly twice the pump wavelength, signal and idler with equal widths form one degenerate beam; with different widths they stay two coincident beams, each with its own spectrum.</p>
        <p><strong>Pulses.</strong> Signal and idler are pulse trains of their own, synchronised to the pump: they keep its repetition rate, arrival timing and modulation gates, so with a pulsed pump and <em>Transmit residual pump</em> on, a detector reached by all three outputs sees a non-degenerate pump, signal and idler as three separate trains. There are three choices. By default they are <em>Transform-limited</em>: each duration follows from its own bandwidth. The two <em>Duration set</em> choices make each output last the pump's duration times <em>Output duration (× pump duration)</em> — 1 matches the pump, 2 is twice as long — and a duration shorter than the output's transform limit is raised to the limit. With <em>spectral phase unknown</em> nothing is claimed about the phase, so the model cannot predict compression and a compressor does not shorten the drawn pulse. <em>Positively chirped (assumed Gaussian)</em> is an explicit assumption that the output is a coherent Gaussian whose only spectral phase is a positive quadratic one: it is drawn as the transform-limited pulse carrying the group delay dispersion that stretches it to the set duration, so a compressor downstream can remove it. Duration and bandwidth alone do not establish that — excess bandwidth can be incoherent, as in a nanosecond OPO — which is why it is a choice rather than a default. An output with zero linewidth is a drawing convention for an idealised monochromatic pulse train, like a pulsed source set to 0 nm: it has no finite transform-limited duration, so it keeps its set one with its spectral phase unknown. Group delay dispersion is counted from the crystal exit. The inspector's <em>Outputs</em> readout lists each output's bandwidth, in nm and cm⁻¹, and its duration, marked transform limited, chirped or spectral phase unknown.</p>`,
      limitations: `<p>Phase matching gives a relative factor. The efficiency you set is its value at Δk = 0 and does not grow with the crystal's length, as a real crystal's does. The harmonic's pulse was checked for 100 fs pulses in up to 1 mm of crystal and 30 fs ones in the same; in a long crystal a short pulse's own dispersion, which is left out, matters, and 30 fs in 5 mm is off by up to 17 %. Type II, quasi-phase matching (periodically poled crystals), other materials and temperature are not modelled. The walk-off is given, not drawn, and does not lower the conversion. In a focused beam each ray converts at its own angle. For two beams the factor is taken at their centre wavelengths, and no difference frequency is drawn. Beams whose polarization a modulator switches are doubled but not mixed; a polarizer behind the modulator turns the switching into a gate, which mixing follows for pulses. Of continuous light only the average behind the polarizer is known, so two continuous beams mix even if they never pass at the same moment.</p><p>Where dispersive glass, a metalens or a spatial light modulator has split a pulse into wavelength samples before the crystal, the samples share what the other beam gives, each by its part of the pulse's power. They are timed together, as the one stretched pulse they are; colours that lie apart in space each count at their own time. The mixed line then comes out as one line per sample, not as one smooth band.</p><p>A delay in only a part of a wide pulsed beam makes two arrivals of it, and each mixes with what is there at its own time. This is told from the rays of the beam: one with fewer than five rays at the crystal, or drawn as a line, has a single arrival, the mean of its rays. Two pulses overlap with the durations they have at the crystal. That cannot be told for a filtered pulse split into colours by a metalens, or split by glass and carried through a fiber, behind an etalon whose transmission comb is not tracked, or behind a Faraday rotator that leaves different wavelengths with different polarization states; nor for light mixed from two beams that then crosses glass, or where rays of one beam come through different amounts of glass. The pulse is then timed with the duration it left its source with, and each colour that glass split from it by itself; the panel says so. See the <a href="../../docs/physics/beam-arrivals.md">model and limits</a>.</p><p>Modulators that cut long pulses are timed from the centre of each pulse. Where a pulse of more than a picosecond and another pulse reach the crystal at different times, the part of them that both modulators let through is therefore approximate; whole pulses are followed one by one, and the power still balances.</p><p>What a crystal leaves of a beam is averaged over its pulses. Where a modulator before the crystal cuts some pulses more than others, each gives another share to the harmonic or to the mixing: the remaining power is right, but a second modulator does not see which pulses gave more. The detector then says that this may be so.</p><p>The most that a modulator passes counts as plain dimming, as from a filter, and only what it does below that level counts as timing. A modulator that swings in exact step with the laser catches every pulse at the same part of its swing. It dims them all alike, but still counts as timing.</p><p>With <em>Phase matching</em> off, mixing checks that the two beams meet in space and in time, and nothing else: no phase matching, polarization condition or focusing. A crossing angle lowers the signal by the shorter overlap only, not by the phase mismatch it brings, and all beams count as being at one height, as the drawing is flat. Any two wavelengths mix if they meet — a real crystal at one angle would not produce two second harmonics and their sum frequency with comparable efficiency, and each process would need its own polarizations. Doubling reserves its authored fraction of each beam first, and the mixing draws an authored share of what is left of both beams of a pair, each debited for what it gave; every pair a beam takes part in shares that one budget. The proportions are a drawing convention chosen to put the three lines in the same range — equal fractional contributions from both beams, not the photon-energy-weighted depletion a real stage would show — and not a power-dependent conversion prediction, and the two harmonics staying put while a mixed line rises is a weak-conversion convention. Every unordered pair of colours is formed, each emitted once by its shorter wavelength, so three colours give three mixed lines. A sum or difference frequency is not mixed again by the crystal that made it, while a second harmonic that comes back to its crystal is. Several crystals, or mirrors that send light back, share the power correctly: what each takes from a beam is what the others no longer receive. Where the mixed light changes the beams that make it there may be no stable answer, or too many returning beams to find one; the crystals concerned then mix only light that has crossed them equally often or, if that is not enough, leave the mixing out, and their panels and the detectors say so. Where only some pulses of a beam meet their partner, because a modulator picks them or the other train is slower, the light left of that beam is averaged over all its pulses: its power is right, but which pulses gave light is not kept, so a modulator further on reads the average. The mixed output's width is the two inputs' widths added in quadrature in wavenumber, which is the uncorrelated-Gaussian estimate rather than a calculated conversion spectrum, and the overlap factor is an ideal-Gaussian timing proxy rather than a cross-correlation of the real pulse shapes.</p><p>With <em>Phase matching</em> off, no mode calculates phase matching, d<sub>eff</sub>, crystal length, acceptance bandwidths, spatial or temporal walk-off inside the crystal, or the dependence of conversion on intensity: SHG and THG convert every wavelength at the authored fraction, and no crystal material is selected. Supercontinuum is a flat band, not a model of filamentation, self-phase modulation or soliton dynamics. Its estimated edges come from reported experiments and review summaries with different focusing, energies, durations and crystal lengths, none of which the estimate reads, and bands between reported pumps are linear interpolations. Red edges reported at 2 µm and beyond were limited by the detector, so the band understates the red side there. Whether the pump exceeds the critical power, the damage threshold, disconnected bands such as CaF₂ shows at longer pumps, and the spectral shape inside the band are not modelled; the converted fraction is authored like the other modes. The continuum's duration is not modelled either: it is timed to the pump's pulses, but its detectors read the duration as unavailable rather than repeating the pump's. Harmonic spectra are scaled rather than calculated from the field, as described above.</p><p>OPO mode is a phenomenological model rather than a cavity simulation. Phase matching is not calculated from material data: the signal wavelength and acceptance window are authored, and crystal choice or temperature do not affect them. No threshold, resonant gain or self-consistent pump-depletion dynamics are calculated: the authored depletion removes the same fraction at any pump power, and that fraction is removed from a retained pump. Behind dispersive glass a pump mixed from two beams, split and recombined, returned by a mirror, or passed through a fiber, a modulator or a grating is converted wavelength sample by wavelength sample, each judged on its own by the acceptance window and with the duration the laser emitted. Ray round trips and authored output-coupler losses are traced, and once a passive cavity returns the light to the same path, its remaining round trips are summed in closed form; resonant gain, synchronisation-dependent conversion, build-up time, group-velocity walk-off and spatial mode overlap are not calculated. Output durations are authored or set from the Gaussian transform limit; no general spectral-phase evolution is calculated. Pump spectra are reduced to a Gaussian of the same FWHM, taken from the spectrum where available and otherwise from the bandwidth, so structured spectral shapes are not carried into the outputs; and the idler width assumes uncorrelated Gaussian fluctuations unless both widths are set. A detector retains separate trains; its aggregate pulse summary suppresses duration and repetition-rate fields when train settings differ, and otherwise uses the shared settings with aggregate dispersion information. Use separate detectors for output-specific pulse readings.</p>`,
    },
    citations: [
      { label: 'R. W. Boyd, “The Nonlinear Optical Susceptibility,” chapter 1 of Nonlinear Optics, 3rd edition, Academic Press (2008)', url: 'https://doi.org/10.1016/B978-0-12-369470-6.00001-0' },
      { label: 'P. A. Franken, A. E. Hill, C. W. Peters, G. Weinreich, “Generation of Optical Harmonics,” Physical Review Letters 7, 118–119 (1961)', url: 'https://doi.org/10.1103/PhysRevLett.7.118' },
      { label: 'R. W. Boyd, “Second- and Higher-Order Harmonic Generation,” chapter 6 of B. R. Masters, P. T. C. So (eds.), Handbook of Biomedical Nonlinear Optical Microscopy, Oxford University Press (2008), pp. 153–163', url: 'https://www.hajim.rochester.edu/optics/sites/boyd/assets/pdf/publications/Boyd-Master2-SO%20pp.153-163.pdf' },
      { label: 'D. S. Hum, M. M. Fejer, “Quasi-phasematching,” C. R. Physique 8, 180–198 (2007)', url: 'https://doi.org/10.1016/j.crhy.2006.10.022' },
      { label: 'J. A. Giordmaine, “Mixing of Light Beams in Crystals,” Physical Review Letters 8, 19–20 (1962)', url: 'https://doi.org/10.1103/PhysRevLett.8.19' },
      { label: 'P. D. Maker, R. W. Terhune, M. Nisenoff, C. M. Savage, “Effects of Dispersion and Focusing on the Production of Optical Harmonics,” Physical Review Letters 8, 21–22 (1962)', url: 'https://doi.org/10.1103/PhysRevLett.8.21' },
      { label: 'RP Photonics Encyclopedia — Noncritical Phase Matching', url: 'https://www.rp-photonics.com/noncritical_phase_matching.html' },
      { label: 'RP Photonics Encyclopedia — Phase-matching Bandwidth', url: 'https://www.rp-photonics.com/phase_matching_bandwidth.html' },
      { label: 'J. A. Armstrong, N. Bloembergen, J. Ducuing, P. S. Pershan, “Interactions between Light Waves in a Nonlinear Dielectric,” Physical Review 127, 1918–1939 (1962)', url: 'https://doi.org/10.1103/PhysRev.127.1918' },
      { label: 'M. Marangoni, D. Brida, M. Quintavalle, G. Cirmi, F. M. Pigozzo, C. Manzoni, F. Baronio, A. D. Capobianco, G. Cerullo, “Narrow-bandwidth picosecond pulses by spectral compression of femtosecond pulses in a second-order nonlinear crystal,” Optics Express 15, 8884–8891 (2007)', url: 'https://doi.org/10.1364/OE.15.008884' },
      { label: 'L. Genchi, S. P. Laptenok, D. Gonzalez-Hernandez, J. Menzies, M. Aranda, C. Liberale, “Broadband background-free stimulated Raman scattering microspectroscopy with a novel frequency modulation scheme,” APL Photonics 9, 126112 (2024)', url: 'https://pubs.aip.org/aip/app/article/9/12/126112/3325119/Broadband-background-free-stimulated-Raman' },
      { label: 'J. M. Dudley, G. Genty, S. Coen, “Supercontinuum generation in photonic crystal fiber,” Reviews of Modern Physics 78, 1135–1184 (2006)', url: 'https://doi.org/10.1103/RevModPhys.78.1135' },
      { label: 'R. R. Alfano, S. L. Shapiro, “Emission in the Region 4000 to 7000 Å Via Four-Photon Coupling in Glass,” Physical Review Letters 24, 584–587 (1970)', url: 'https://doi.org/10.1103/PhysRevLett.24.584' },
      { label: 'R. R. Alfano, S. L. Shapiro, “Observation of Self-Phase Modulation and Small-Scale Filaments in Crystals and Glasses,” Physical Review Letters 24, 592–594 (1970)', url: 'https://doi.org/10.1103/PhysRevLett.24.592' },
      { label: 'A. Dubietis, G. Tamošauskas, R. Šuminas, V. Jukna, A. Couairon, “Ultrafast supercontinuum generation in bulk condensed media,” Lithuanian Journal of Physics 57, 113–157 (2017); preprint arXiv:1706.04356', url: 'https://www.lmaleidykla.lt/ojs/index.php/physics/article/view/3541' },
      { label: 'F. Vernuccio, A. Bresci, B. Talone, A. de la Cadena, C. Ceconello, S. Mantero, C. Sobacchi, R. Vanna, G. Cerullo, D. Polli, “Fingerprint multiplex CARS at high speed based on supercontinuum generation in bulk media and deep learning spectral denoising,” Optics Express 30, 30135–30148 (2022)', url: 'https://doi.org/10.1364/OE.463032' },
      { label: 'J.-M. Melkonian, J.-B. Dherbecourt, M. Raybaut, A. Godard, “Optical Parametric Oscillators,” Photoniques no. 110, 53–57 (2021)', url: 'https://doi.org/10.1051/photon/202111053' },
      { label: 'RP Photonics Encyclopedia — Optical Parametric Oscillators', url: 'https://www.rp-photonics.com/optical_parametric_oscillators.html' },
      { label: 'A. Berrou, J.-M. Melkonian, M. Raybaut, A. Godard, E. Rosencher, M. Lefebvre, “Specific architectures for optical parametric oscillators,” C. R. Physique 8, 1162–1173 (2007)', url: 'https://doi.org/10.1016/j.crhy.2007.09.012' },
      { label: 'A. Ly, B. Szymanski, F. Bretenaker, “Frequency stabilization of the non-resonant wave of a continuous-wave singly resonant optical parametric oscillator,” Applied Physics B 120, 201–205 (2015)', url: 'https://doi.org/10.1007/s00340-015-6122-0' },
      { label: 'C. F. O’Donnell, S. Chaitanya Kumar, M. Ebrahim-Zadeh, “Enhancement of efficiency in femtosecond optical parametric oscillators using group-velocity-matching in long nonlinear crystals,” APL Photonics 4, 050801 (2019)', url: 'https://doi.org/10.1063/1.5094550' },
      { label: 'K. Kieu, B. G. Saar, G. R. Holtom, X. S. Xie, F. W. Wise, “High-power picosecond fiber source for coherent Raman microscopy,” Optics Letters 34, 2051–2053 (2009)', url: 'https://doi.org/10.1364/OL.34.002051' },
      { label: 'G. Tamošauskas, G. Beresnevičius, D. Gadonas, A. Dubietis, “Transmittance and phase matching of BBO crystal in the 3−5 μm range and its application for the characterization of mid-infrared laser pulses,” Optical Materials Express 8, 1410–1418 (2018)', url: 'https://doi.org/10.1364/OME.8.001410' },
    ],
    extraDemos: [{
      demo: 'crystal-thg',
      heading: 'Third harmonic',
      caption: '1030&nbsp;nm in, 343&nbsp;nm out, separated from the residual fundamental by a dichroic. '
        + 'This is the app’s authored conversion proxy — one crystal emitting λ/3 at a set fraction — not a simulated cascade of a doubling and a sum-frequency crystal.',
    }, {
      demo: 'crystal-supercontinuum',
      heading: 'Supercontinuum in bulk YAG',
      caption: 'A 1035&nbsp;nm, 270&nbsp;fs pump in YAG. The band on the spectrometer is estimated from the arriving pump and the medium: '
        + 'interpolated between reference spectra, an illustration rather than a prediction. Change the pump wavelength or the medium and the band follows; '
        + 'outside the reference data the crystal draws no continuum and asks for a manual range.',
    }],
    related: ['sample', 'dichroic', 'filter', 'pulsedlaser', 'sclaser', 'spectrometer'],
  },
  {
    type: 'opo', title: 'OPO', category: 'Nonlinear Optics',
    summary: "An optical parametric oscillator packaged like a laser: a pump beam goes in at the back, a tunable signal and an optional idler come out of the front.",
    realWorld: {
      html: `
        <p>An <strong>optical parametric oscillator</strong> turns a pump beam into two longer wavelengths, the signal and the idler, whose photon energies add up to the pump's: 1/λ<sub>p</sub> = 1/λ<sub>s</sub> + 1/λ<sub>i</sub>. A second-order nonlinear crystal inside a resonator provides parametric gain, and once that gain overcomes the cavity losses the resonant wave builds up from noise${cite(1, 2)}. Tuning the phase matching — the crystal angle, its temperature or the poling period — tunes the signal, and the idler follows by energy conservation${cite(2)}.</p>
        <p>On a bench an OPO usually arrives as a closed instrument. Synchronously pumped femtosecond and picosecond OPOs are pumped by a mode-locked laser, often frequency-doubled, with the cavity round trip matched to the pump's repetition period, so the outputs stay locked to the pump's pulse train${cite(3)}. Their pump depletion builds up as the resonant signal is amplified over many round trips and can exceed 75 %${cite(3)}. A picosecond OPO pumped by the second harmonic of a femtosecond laser, spectrally compressed to a narrow green line, is one way to obtain two synchronised narrowband colours for stimulated Raman microscopy${cite(4)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p>Point a pump beam into the <strong>rear aperture</strong>. There is no pump wavelength to set: whatever arrives within 20° of the body axis is the pump, and the only condition on it is that the signal must be longer. Light arriving at a steeper angle stays inside the box, and the <em>Oscillation</em> readout says why nothing came out — no pump yet, a misaligned pump, a signal not longer than the pump, an empty tuning list or zero depletion. When it works, the readout names the pump it received and the signal and idler it made. The unconverted pump is always discarded inside.</p>
        <p>The <strong>signal</strong> leaves the port marked S on the body axis, and the <strong>idler</strong> the port marked I, a fixed distance below it and parallel to it; both rotate with the body. <em>Output idler</em> switches that port off, which removes the idler's power from the bench rather than handing it to the signal. If the signal is set equal to the idler wavelength — degeneracy — the two leave together through the signal port. Each output's <em>beam diameter</em> is its full, unclipped envelope, whatever the pump's width, and a diameter of 0 draws it as a single line. A sized pump beam's samples keep their order across that envelope, so a pump clipped by the aperture loses the part that did not get in and its output covers only part of the diameter; a single-line pump is spread across the diameter in nine samples of equal power. The diameter is an authored drawing envelope, not a calculated cavity mode or a 1/e² Gaussian width. The ports and the body grow with the diameters so the two beams never overlap. The outputs take no path inside the box: their timing is referenced to the pump's arrival at the aperture, not to a cavity length.</p>
        <p>The conversion is the crystal's <a href="../crystal/">OPO mode</a>, shared rather than copied: <em>Pump depletion</em> up to 95 %, the Manley–Rowe split between signal and idler, the three output-linewidth choices, and the three <em>Output pulses</em> choices — transform-limited, duration set with spectral phase unknown, or duration set and positively chirped as an assumed Gaussian. Light the OPO generated is never converted by it again.</p>
        <p><strong>Signal tuning</strong> is <em>Fixed</em>, <em>Sweep</em> — from the first wavelength at the start of the animation to the second at half the period and back — or <em>Steps</em>, which holds each listed wavelength for the set time and then jumps to the next, in the order written, repeats included. Entries that are not wavelengths between 100 and 11000 nm are skipped and counted in the <em>Tuning</em> readout, and a list with none left produces no output; a valid wavelength that leaves no idler keeps its place in the sequence and reads as an invalid signal while it plays. The <em>Oscillation</em> readout gives the current step and the signal and idler actually generated, following the animation. Tuning runs on the motion clock, independently of pulse playback: <em>Pause pulse animation</em> stops the pulses, not the tuning, as with the other moving elements. A static SVG or PNG export shows the start of the tuning program, while animation frames show their own moment. The saved signal wavelength is never changed by tuning. A spectrometer reads the instantaneous line; it does not accumulate a sweep.</p>`,
      limitations: `<p>This is the same phenomenological model as the crystal's OPO mode, not a cavity simulation. There is no threshold, gain, build-up, saturation or back-conversion, and no dependence on pump power, cavity length or synchronisation: an accepted pump converts its authored depletion whatever its intensity, and a pump that could not reach threshold on a real bench still converts here. Phase matching is not calculated: the signal wavelength is set directly rather than by a crystal angle, temperature or poling period, and a sweep or a list of steps is an authored tuning program, not a prediction of how fast a real OPO can tune or whether it keeps oscillating across the range.</p><p>The ports, their spacing and the rear aperture are a packaging convention for this workbench, not the layout of any particular instrument, the output beam diameters are authored rather than calculated from a cavity mode, and the fixed 20° angular acceptance is a geometric rule rather than a calculation of mode matching or coupling efficiency. Any pump wavelength converts: phase matching, and whether a real OPO could be pumped at that wavelength at all, are not checked. No path inside the box is added to the outputs. Pulse durations, spectral widths and the chirp assumption follow the crystal's OPO mode and share its limitations.</p>`,
    },
    citations: [
      { label: 'J.-M. Melkonian, J.-B. Dherbecourt, M. Raybaut, A. Godard, “Optical Parametric Oscillators,” Photoniques no. 110, 53–57 (2021)', url: 'https://doi.org/10.1051/photon/202111053' },
      { label: 'RP Photonics Encyclopedia — Optical Parametric Oscillators', url: 'https://www.rp-photonics.com/optical_parametric_oscillators.html' },
      { label: 'C. F. O’Donnell, S. Chaitanya Kumar, M. Ebrahim-Zadeh, “Enhancement of efficiency in femtosecond optical parametric oscillators using group-velocity-matching in long nonlinear crystals,” APL Photonics 4, 050801 (2019)', url: 'https://doi.org/10.1063/1.5094550' },
      { label: 'L. Genchi, S. P. Laptenok, D. Gonzalez-Hernandez, J. Menzies, M. Aranda, C. Liberale, “Broadband background-free stimulated Raman scattering microspectroscopy with a novel frequency modulation scheme,” APL Photonics 9, 126112 (2024)', url: 'https://pubs.aip.org/aip/app/article/9/12/126112/3325119/Broadband-background-free-stimulated-Raman' },
    ],
    related: ['crystal', 'pulsedlaser', 'dichroic', 'spectrometer', 'probe'],
  },
  {
    type: 'opa', title: 'OPA', category: 'Nonlinear Optics',
    calculator: 'opa',
    summary: "A seeded optical parametric amplifier in a box: a pump and a seed go in, the amplified signal, a new idler and the leftover pump come out.",
    realWorld: {
      html: `
        <p>An <strong>optical parametric amplifier</strong> (OPA) moves energy from a strong <strong>pump</strong> to a weak <strong>seed</strong> inside a crystal whose lattice has no centre of inversion, so that it has a second-order (χ⁽²⁾) nonlinearity. Each pump photon that disappears creates one photon that amplifies the seed — the <strong>signal</strong> — and one new photon at the difference frequency, the <strong>idler</strong>${cite(1, 2)}. Energy is conserved photon by photon, which fixes the idler wavelength and how the converted pump power divides:</p>`,
      formulas: [
        { tex: '\\frac{1}{\\lambda_p} = \\frac{1}{\\lambda_s} + \\frac{1}{\\lambda_i}, \\qquad \\Delta P_i = \\frac{\\lambda_s}{\\lambda_i}\\,\\Delta P_s, \\qquad -\\Delta P_p = \\frac{\\lambda_s}{\\lambda_p}\\,\\Delta P_s', caption: 'Energy conservation and the Manley–Rowe relations: one signal and one idler photon per pump photon, so the idler carries λ<sub>s</sub>/λ<sub>i</sub> watts for every watt the signal gains. The ideal, lossless parametric process leaves no quantum-defect heat in the crystal; parasitic absorption can still heat it.' },
      ],
      html2: `
        <p><strong>Why the gain is exponential.</strong> The pump and the seed together drive a polarization at the idler frequency, so an idler builds up; the pump and that idler then drive one at the signal frequency, which adds to the seed. Each wave feeds the other, and while the pump is not depleted the signal grows exponentially with the crystal length. The growth rate Γ rises with the nonlinear coefficient and with the square root of the pump intensity${cite(1, 4)}:</p>`,
      formulas2: [
        { tex: '\\Gamma^2 = \\frac{8\\pi^2 d_\\text{eff}^2\\, I_p}{\\varepsilon_0 c\\, n_p n_s n_i\\, \\lambda_s \\lambda_i}, \\qquad G = 1 + \\frac{\\Gamma^2}{g^2}\\sinh^2(gL), \\quad g = \\sqrt{\\Gamma^2 - (\\Delta k/2)^2}', caption: 'Small-signal gain of a plane-wave OPA (Baumgartner & Byer eq. 46; Manzoni & Cerullo eqs. 2.9–2.13). Phase matched (Δk = 0) it is cosh²(ΓL) ≈ ¼e<sup>2ΓL</sup>: pulsed pumps reach 10<sup>4</sup>–10<sup>8</sup> in a few millimetres.' },
      ],
      html3: `
        <p><strong>Phase matching sets the gain band.</strong> The three waves only keep exchanging energy while their phases stay in step: the mismatch Δk = k<sub>p</sub> − k<sub>s</sub> − k<sub>i</sub> must be small over the crystal. Turning a birefringent crystal (BBO, LBO) or choosing the poling period of a quasi-phase-matched one (PPLN, PPKTP) selects which signal wavelength is matched: that is how an OPA is tuned, and the idler follows. The range of signal wavelengths that still sees gain — the gain bandwidth — is set by the crystal's dispersion and length, chiefly by the group-velocity mismatch between signal and idler; it narrows with a longer crystal and widens slowly with gain${cite(4)}.</p>
        <p><strong>Gain only while the pump is there.</strong> A parametric amplifier stores no energy, unlike a laser amplifier: it amplifies only while a pump pulse overlaps the seed. The seed has to be timed to the pump, usually with a delay stage, and the amplified pulse carries almost nothing outside that window — one reason OPAs give pulses with high contrast${cite(2)}. Pulses of different group velocities separate as they cross the crystal, which limits useful crystal lengths for femtosecond pulses${cite(3, 4)}.</p>
        <p><strong>Saturation and back-conversion.</strong> Once the pump is depleted, the gain saturates at once; past an optimum length an ideal plane wave converts the signal and idler back into the pump${cite(1)}. Real beams and pulses are pumped unevenly across their profiles, so the conversion of a whole pulse stays well below the plane-wave limit: about 10 % of the pump photons in preamplifier stages and about 30 % in power stages are typical${cite(4)}.</p>
        <p><strong>How a packaged OPA is built.</strong> A femtosecond OPA has three parts: a <em>seed generator</em>, most often a white-light continuum made by focusing a small part of the driving pulse into a sapphire or YAG plate; one or more <em>gain stages</em> pumped by the driving laser or its harmonics; and an optional <em>compressor</em>${cite(4)}. Gain is usually split over stages: a preamplifier with gain around 10<sup>3</sup>–10<sup>5</sup> picks the phase-matched slice of the continuum, and a power amplifier with gain around 10–10<sup>2</sup>, driven into saturation, takes most of the pump energy${cite(4)}. Ti:sapphire (800 nm) and Yb (≈1030–1040 nm) lasers and their harmonics are the usual pumps${cite(4)}; a single amplified Yb fiber laser can drive two picosecond OPAs for nonlinear microscopy${cite(7)}.</p>
        <p><strong>Variants.</strong> A noncollinear geometry (NOPA), in which the signal's group velocity equals the projection of the idler's along the signal direction, amplifies bandwidths wide enough for sub-20-fs pulses${cite(5, 4)}. Stretching the seed before amplification and compressing it afterwards — optical parametric chirped-pulse amplification (OPCPA) — lets a long, energetic pump pulse be converted efficiently${cite(6, 8)}. With signal and idler identical in wavelength and polarization, the amplifier becomes phase-sensitive and can amplify without excess noise; without any seed, the crystal amplifies vacuum fluctuations into optical parametric generation${cite(2)}.</p>
        <p><strong>OPA or laser amplifier?</strong> An OPA has no transition to tie it to a wavelength, so it tunes across the transparency of its crystal; its gain per unit length under pulsed pumping far exceeds a laser's; the ideal parametric process produces no quantum-defect heat, since the pump energy leaves as signal and idler, although parasitic absorption — of a mid-infrared idler, for instance — can still heat the crystal and disturb its phase matching at high average power${cite(2, 4)}; and it has no stored energy, so it amplifies only during the pump pulse${cite(2)}. The price is the need for an intense, well-timed pump and, at high gain and power, effects such as gain guiding that limit how far the output can be scaled${cite(9)}.</p>`,
    },
    inOpticalSetup: {
      html: `
        <p><strong>Ports.</strong> Send the <strong>pump</strong> into the upper rear port (P) and the <strong>seed</strong> into the lower one (S), each within 20° of the body axis. Every beam leaves at the height it came in: the <strong>residual pump</strong> from the front port P, opposite the pump port, and the <strong>amplified signal</strong> from the front port S, opposite the seed port, with the <strong>idler</strong> from the port I between them. A setup can therefore be aligned straight through the box. <em>Output idler</em> and <em>Output residual pump</em> switch those ports off, which removes that light from the bench rather than handing it to another output. All outputs leave parallel to the body axis, and rotate and flip with it.</p>
        <p><strong>Settings</strong>, as a data sheet gives them:</p>
        <ul>
          <li><em>Tuned signal λ</em> — the centre of the gain band, the wavelength a real OPA's crystal angle or poling would phase-match. The <em>Idler λ</em> readout gives the idler this makes with the pump that actually arrives.</li>
          <li><em>Gain bandwidth</em> — the full width at half maximum of the excess gain G − 1, a Gaussian around the tuned wavelength (at high gain, practically the width of G itself).</li>
          <li><em>Peak small-signal gain</em> — in dB at the band centre and at the pump's peak intensity; the <em>Peak gain</em> readout gives it as a factor.</li>
          <li><em>Pump depletion limit</em> — the largest fraction of the pump that can be converted at any instant. 1 is the plane-wave limit; the conversion of a whole pulse stays below it.</li>
          <li><em>Input apertures</em> and <em>output beam diameter</em> — the size of the ports and of the output beams (0 draws a single line).</li>
        </ul>`,
      formulas: [
        { tex: 'G_0(\\lambda) = 1 + \\left(10^{G_\\text{dB}/10} - 1\\right)\\, e^{-4\\ln 2\\,(\\lambda - \\lambda_0)^2/\\Delta\\lambda^2}', caption: 'The gain spectrum this element uses at the pump’s peak: a Gaussian excess gain of FWHM Δλ around the tuned wavelength λ₀. The element is phenomenological in three places: this authored gain band, the depletion limit (an energy cap per instant with the undepleted gain law, not the depleted coupled-wave solution) and the generated pulses (timed and sized from the pump–seed overlap).' },
      ],
      html2: `
        <p><strong>What is computed.</strong> The same functions as the <a href="../../calculators/opa/">OPA calculator</a> take it from there. The gain at each wavelength becomes an equivalent ΓL (G = cosh²ΓL). The gain is then evaluated instant by instant through the pump and seed pulses, with the pump's intensity at each instant — so the delay matters, a seed that misses the pump pulse is not amplified, and a continuous seed gains only while a pump pulse is there. The pump pays for every signal and idler photon, and no instant can give up more than the depletion limit. Several seeds at one pump share its energy where they meet it. Pump and seed are timed as they arrive at the ports, and a seed that enters at an angle where it then meets the pump: glass, fibers and compressors on the way stretch or compress them, and the durations used are those the beam probe reads there. A beam whose duration the tracer cannot state there — for instance light of unknown spectral phase sent through glass, or a beam whose rays took paths of different dispersion — is not amplified on a guess; the readout says why.</p>
        <p><strong>Seeds.</strong> The seed is amplified as a source emits it: a single line, a Gaussian laser line, a flat supercontinuum or a lamp's lines. A broad seed is cut into slices across its overlap with the gain band, each amplified with the gain at its own wavelength, so only the phase-matched part of a supercontinuum grows; a lamp's lines are amplified line by line and stay lines. Once amplified, the seed leaves inside the <strong>signal</strong> beam, the seed and the gain added to it as one beam, as in a real amplifier: its spectrum is the seed's with the amplified part added, so the rest of a supercontinuum is still there, and a spectrometer downstream shows both. A seed that is not amplified — outside the band, mistimed, refused — passes through on its own. One spectrum holds both parts only while a grid of at most 4097 points resolves the narrower one; a gain a tenth of a nanometre wide on a 600 nm continuum cannot be, and then the continuum passes through and the amplified band leaves beside it as a beam of its own. The idler carries the spectrum the gain made.</p>
        <p><strong>Seed and pump in one place.</strong> The element joins its two inputs itself, port on port. What is left to align is how each beam enters: a seed that is off the centre of its port, or at another angle than the pump, is not fully aligned with the pump inside. The amplified signal, and the most the pump can give, fall with this relative overlap, which the <em>Amplifier</em> readout gives. A seed that misses the pump passes through.</p>
        <p><strong>Stretched seeds (OPCPA).</strong> A chirped seed carries its colours at different times: with a group-delay dispersion φ″, the part at angular frequency ω arrives φ″(ω − ω₀) after the centre. Stretch the seed — set a chirp on the laser, or pass it through a pulse compressor with positive GDD, glass or a fiber — and each slice of its spectrum meets the pump at its own time, with the seed's transform-limited envelope. For a Gaussian spectrum the slices add up to the stretched pulse exactly (their spread and the transform limit add in quadrature); any other spectrum is mapped this way only once stretched past twenty transform limits, where the mapping holds whatever the shape. The pump's envelope therefore shapes the amplified spectrum: a pump shorter than the stretched seed amplifies only the colours it meets, a late pump the colours that arrive late, and saturation flattens the band${cite(8, 10)}.</p>
        <p><strong>The signal keeps the seed's chirp.</strong> Gain changes the amplitude of each colour, not its phase, so the amplified signal leaves with the seed's GDD and a compressor after the OPA recompresses it. Its duration, before and after the compressor, is the transform of the amplified spectrum — the seed's own profile times the gain each slice received — with that phase, as for a filtered pulse. This holds while the pump gates each colour slowly: gating the field with a gain window T (τ<sub>p</sub>/√ΓL at the peak gain) adds a band of its own, 4 ln 2 / T in angular frequency, which slices cannot represent. The signal keeps the seed's phase while four conditions hold: that band is at most 0.35 of the amplified band; the amplified band spans at least four slices; the stage's gain is at least 1000, so the seed passing through is a negligible part of the output (below that, the output is seed and gain together and the gain has no duration of its own); and the amplified light is centred within half a seed FWHM of the seed's centre (a pump timed onto the seed's wing amplifies its tail, where the slices are least accurate). Checked against the field amplified coherently (undepleted, phase matched) over 266 such cases — stretch ×1 to ×100, 20 to 60 dB, gain windows of 3 to 60 transform limits, pump delays up to 1.5 stretched durations — the recompressed duration is within 6.1 %. Outside that domain the readout says so and the signal's spectral phase is unknown, as the idler's always is.</p>
        <p><strong>Watts.</strong> The gain moves power from the pump to the seed, so both sources need an average-power setting. The signal beam carries the seed's watts and the gain's together; it and the idler are counted against the pump laser, which supplies the gain (a detector's breakdown by source therefore lists the pump for the seed's share too). Detectors on the three outputs read watts that add up to what went in, and the idler receives exactly λ<sub>s</sub>/λ<sub>i</sub> of the signal's gain.</p>
        <p><strong>Readouts.</strong> The <em>Amplifier</em> readout gives the pump in and out and the fraction converted; for each seed, the signal power and the pulse-averaged gain (as a factor and in dB, usually below the peak setting, because the gain is averaged over the pulses), and the idler wavelength and power. It says when the depletion limit is binding or the pulses barely overlap. When nothing is amplified it says why: no pump, no seed, a seed outside the band or shorter than the pump, pulses that never meet, sources without a power setting, more than one pump, or a modulated or filtered beam. It also says when light comes back to an OPA it already went through.</p>
        <p><strong>Two stages.</strong> Because every beam leaves at the height it came in, a second OPA placed behind the first receives the residual pump in its pump port and the amplified signal in its seed port, as in the usual preamplifier followed by a power amplifier${cite(4, 7)}. The second stage is planned from what the first one actually delivers: its pump is the first stage's leftover pump, and its seed is the first stage's signal beam — the seed and the gain added to it — with the spectrum and timing the first stage gave it. The first stage's idler leaves on the axis and is stopped by the second stage's rear face. Up to six stages are planned in turn; the readout says if a longer chain has not settled. Each stage sends one signal beam on, so a chain carries one seed beam from stage to stage; a stage with several seeds cuts each into fewer spectral slices, and says so if there are too many to slice at all. Light sent back into an OPA it already went through — directly, through another OPA or through a fiber — is stopped at the port rather than amplified again in a loop, and the readout says so. A beam probe on an output reads its whole power, as a power meter does. Below a gain of 1000 the seed is a sizeable part of the signal beam, and its pulse duration — the gain's estimate — carries a caveat that every reading downstream shows; the probe's duration card marks it “≈ … estimate”.</p>
        <p><strong>Try it.</strong> The scene above sends 1 W of 515 nm pump and 1 µW of 780 nm seed into the OPA, tuned to 780 nm with 40 dB of peak gain. The signal leaves at a few mW and a 1516 nm idler appears, while the pump loses the sum. Move the seed's pulse delay to watch the gain disappear; swap the seed for a supercontinuum and a spectrometer to see only the tuned slice grow; raise the gain until the depletion limit binds. For the same physics with every formula, graph and its precision, open the calculator.</p>`,
      limitations: `<p>The gain spectrum is a Gaussian stand-in for the crystal's phase matching: no crystal, angle, temperature or dispersion is modelled, and the gain band does not move with the pump. Plane waves at the pump's peak intensity: no beam profile, walk-off, gain guiding or diffraction, and no group-velocity mismatch or chirp inside the crystal. The depletion limit is an energy cap per instant, not the depleted coupled-wave solution: past the optimum a real amplifier converts energy back into the pump, which this element does not show (the calculator's exact curve does). There is no parametric noise — an unseeded OPA gives nothing — and no degenerate, phase-sensitive case. A modulated (gated) pump or seed, from an AOM or a chopper, is not amplified: the readout says so rather than guessing how the gain follows the modulation. Neither is a seed whose spectrum was reshaped upstream, such as a filtered continuum: seeds are amplified as sources emit them (a line, a Gaussian line, a flat continuum or a lamp's lines). The idler's spectral phase — the conjugate of the seed's — is not modelled, so its duration after dispersion is unavailable; the signal keeps the seed's phase only in the domain described above, and otherwise its pulse takes the pump–seed overlap with an unknown phase. Only the seed's quadratic phase (GDD) is carried; higher orders, the parametric phase of a mismatched stage and saturation-induced phase are not. The slices' timing uses a linear chirp: a stretcher's higher-order dispersion is not modelled. One pump per element. In a cascade, each stage sees the previous one's output as it arrives; a filter or dichroic between the stages reshapes the signal's spectrum, and the next stage then reports its seed unsupported, as for any filtered seed. Feedback loops, such as a multipass or ring amplifier that returns the signal to the same element, are not modelled.</p>`,
    },
    citations: [
      { label: 'R. A. Baumgartner and R. L. Byer, “Optical parametric amplification,” IEEE J. Quantum Electron. 15, 432–444 (1979)', url: 'https://doi.org/10.1109/JQE.1979.1070043' },
      { label: 'RP Photonics Encyclopedia — Optical Parametric Amplifiers', url: 'https://www.rp-photonics.com/optical_parametric_amplifiers.html' },
      { label: 'G. Cerullo and S. De Silvestri, “Ultrafast optical parametric amplifiers,” Rev. Sci. Instrum. 74, 1–18 (2003)', url: 'https://doi.org/10.1063/1.1523642' },
      { label: 'C. Manzoni and G. Cerullo, “Design criteria for ultrafast optical parametric amplifiers,” J. Opt. 18, 103501 (2016), open access', url: 'https://doi.org/10.1088/2040-8978/18/10/103501' },
      { label: 'T. Wilhelm, J. Piel and E. Riedle, “Sub-20-fs pulses tunable across the visible from a blue-pumped single-pass noncollinear parametric converter,” Opt. Lett. 22, 1494 (1997)', url: 'https://doi.org/10.1364/OL.22.001494' },
      { label: 'A. Dubietis, G. Jonušauskas and A. Piskarskas, “Powerful femtosecond pulse generation by chirped and stretched pulse parametric amplification in BBO crystal,” Opt. Commun. 88, 437–440 (1992)', url: 'https://doi.org/10.1016/0030-4018(92)90070-8' },
      { label: 'F. Vernuccio, A. Benachir, E. M. Fantuzzi, B. Morel, S. Bux, E. Martin et al., “Dual picosecond fast tunable optical parametric amplifier laser system for wide-field nonlinear optical microscopy,” APL Photonics 9, 096113 (2024)', url: 'https://doi.org/10.1063/5.0221283' },
      { label: 'I. N. Ross, P. Matousek, G. H. C. New and K. Osvay, “Analysis and optimization of optical parametric chirped pulse amplification,” J. Opt. Soc. Am. B 19, 2945 (2002)', url: 'https://doi.org/10.1364/JOSAB.19.002945' },
      { label: 'G. Arisholm, R. Paschotta and T. Südmeyer, “Limits to the power scalability of high-gain optical parametric amplifiers,” J. Opt. Soc. Am. B 21, 578 (2004)', url: 'https://doi.org/10.1364/JOSAB.21.000578' },
      { label: 'B. E. Schmidt, N. Thiré, M. Boivin, A. Laramée, F. Poitras et al., “Frequency domain optical parametric amplification,” Nat. Commun. 5, 3643 (2014)', url: 'https://doi.org/10.1038/ncomms4643' },
    ],
    resources: [
      { label: 'OPA calculator: the model behind this element and its limitations, with formulas, graphs, precision and references', url: '../../calculators/opa/' },
    ],
    related: ['opo', 'crystal', 'pulsedlaser', 'sclaser', 'dichroic', 'delayline', 'spectrometer', 'powermeter'],
  },
  {
    type: 'sample', title: 'Sample', category: 'Specimens',
    summary: "Represents an illuminated specimen with configurable transmission and stacked signal channels, including two-beam signals that appear only while both pulses reach the spot together.",
    realWorld: { html: `<p>A specimen can transmit or absorb excitation light and generate an optical signal. Fluorescence and coherent nonlinear signals arise through different processes; nonlinear microscopy includes two-photon fluorescence, second-harmonic generation, and coherent anti-Stokes Raman scattering${cite(1)}.</p>` },
    inOpticalSetup: {
      html: `<p>Orient the sample across the beam: at zero rotation its long axis is horizontal, so a horizontal incoming beam needs a 90° sample rotation. Choose the specimen mode, excitation transmission, and desired channels. The model supports stacked fluorescence, Raman, phase contrast, two- and three-photon fluorescence, second-order (χ⁽²⁾), THG, CARS and stimulated Raman signals.</p><p><strong>Fluorescence sampling.</strong> A fluorescence or spontaneous Raman channel emits one angular fan per arriving excitation branch, driven by the combined power of the sampling rays that actually reach the specimen. The surviving ray nearest the beam centre places that fan; clipping an edge ray no longer switches off the entire signal. <em>Emission rays</em> sets 12–48 angular samples over 360° (per spectral line for Raman). Each fan divides its power among those rays, so increasing the count refines collection angles without multiplying emitted power. Sampling remains denser along the excitation axis, and finite collection readings may change as the angular grid is refined.</p><p><strong>Linear versus nonlinear signals.</strong> In a microscope that focuses the excitation tightly, linear fluorescence and spontaneous Raman come from the whole illuminated cone, so out-of-focus planes contribute too; a confocal pinhole is what rejects them. Two-photon and three-photon fluorescence, harmonics, CARS and stimulated Raman scale with a power of the intensity, so in that geometry their generation is concentrated near the focal region — the optical sectioning of nonlinear microscopy. Nonlinear generation does not itself require a focus: an intense unfocused beam also drives it. The specimen's active layer shows the difference, as below.</p><p><strong>Sample layout.</strong> A specimen is built like a real sample: glass and an <em>active</em> layer, the only part that generates light. A <em>sandwich</em> has the active layer between two glasses (the default: 1.5 mm glass, 2 mm sample, 1.5 mm glass); a <em>sample on a slide</em> has it on the top or bottom face of one glass; a <em>cuvette</em> has glass all round and its whole inside active. The piezo stage takes slides and sandwiches. The glass is drawn but passive: it neither emits nor refracts, and no refraction is modelled at any face. A scene saved before layouts, when a specimen was a thin sheet emitting where the beam crossed its mid-line, opens as a sandwich of the same total thickness — a third glass on each side and a third active, 2 / 2 / 2 mm for the old 6 mm — with its fluorescence and Raman efficiencies converted to per-millimetre values that give the same signal over that layer.</p><p>Each ray's straight path through the active layer emits from spots along it. Fluorescence and spontaneous Raman come evenly from the whole path and grow with it: the efficiency is per millimetre, and a path of L mm converts 1 − (1 − efficiency)<sup>L</sup> of the excitation, as a uniform dye absorbs. A nonlinear signal follows the beam's focus. Through a thin slice the beam's power is fixed while its area grows as w², so a signal that goes as the n-th power of the intensity comes from that slice as w<sup>−2(n−1)</sup>: for a Gaussian focus, (1 + (z/z<sub>R</sub>)²)<sup>−(n−1)</sup> relative to the focus, with z the distance from it and z<sub>R</sub> = λ/(π NA²) the Rayleigh range. Only where the intensity is at least 1/1000 of the focus's — within about ±31.6 z<sub>R</sub> — is anything generated, and the layer gives the share of the whole focal signal that lies inside it: all of it, at the channel's efficiency, when the focal region is inside a thicker layer; less when the layer is thinner than the focal region; a little when the focus sits just outside the layer, within about 31.6 z<sub>R</sub> of it, and nothing when it is further away, in the glass or beyond. The signal therefore fades in and out continuously as a focus is moved across the layer's edge. Two-photon fluorescence, the χ⁽²⁾ channel and stimulated Raman count as second order; three-photon fluorescence, THG and CARS as third.</p><p>So a focused beam generates its two- and three-photon fluorescence essentially at the focus — the optical sectioning of multiphoton microscopy — while fluorescence glows along the whole path through the active layer. A beam with no focus — collimated or wide-field, or speckle from a diffuser — generates nonlinear signals evenly along the active layer, at the channel's efficiency, as an unfocused beam of high enough peak power does. The focus is found from where the beam's sampling rays cross the specimen, as an ideal Gaussian focus in air whose NA is the convergence of those rays. When a beam focuses inside the active layer, the specimen's <em>Focus inside</em> readout gives its wavelength, how far into the layer it lies and its Rayleigh range, one line per beam; otherwise the readout is not shown. The harmonics, CARS and sum frequency leave forward and backward from the point on each ray's path nearest the focus, or from the faces without a focus, and are timed from where they leave. Fluorescence and Raman are incoherent light: they are never drawn as speckle, even when a diffuser speckles the beam that drives them.</p><p><strong>Photocurable resin</strong> also offers an opt-in <em>Two-photon fluorescence</em> channel. Existing resins stay non-emitting until enabled; signal settings and the 2PP voxel preview remain independent.</p><p>The <strong>χ⁽²⁾ channel</strong> covers both second-order processes at once, as one susceptibility does: each beam's second harmonic, and the sum frequency of any two different colours on the spot. There is no separate sum-frequency channel; a scene saved with one is read as this channel, and a scene that carried both keeps its second-harmonic channel — the surviving one covers both processes, so the retired entry's own settings go with it rather than the specimen emitting each signal twice.</p><p><strong>Two-beam signals need the pulses together.</strong> Sum frequency, CARS and stimulated Raman only happen while both pulses are at the spot, so the model gates them on the Gaussian overlap of the two arrivals and drops them below 2 % of the peak — the second harmonic of each beam, which needs one beam only, is unaffected. Arrival is each beam's own optical path plus its emission offset, judged beam to beam, so a millimetre of unmatched arm is 3.3 ps and enough to switch a picosecond CARS signal off; the workbench says so rather than leaving an empty detector to interpret. Trains at one repetition rate are mixed, and so are trains at f and f/n (below); other pairs of rates are reported as not modelled. <em>Needs overlap in time</em> switches this timing requirement off per channel, for a figure whose arms are not drawn at their real lengths.</p><p><strong>Two beams in one place.</strong> CARS, stimulated Raman and sum frequency are made only where both beams are, whatever that switch says: two beams on two spots of a specimen give no two-beam signal, and the readout says how far apart they pass. The signal follows the overlap of two round Gaussian beams, as at a <a href="/wiki/crystal/">crystal</a>; for CARS the shorter wavelength counts twice, because it gives two photons. Where more than two colours arrive, each beam pairs with the longest wavelength that meets it at least half as well as any other does. Beams that run against each other can transfer by stimulated Raman, which needs no phase matching, but CARS and sum frequency leave them out. Fluorescence and spontaneous Raman need one beam only, and each spot is driven by the beams that are there.</p><p><strong>Trains at f and f/n.</strong> A beam at f/n — pulse-picked from the other, or a laser locked to it at a whole fraction of its rate, for any n up to a million (80 MHz beside 80 Hz) — meets one pulse in n of the faster beam, and always the same one: each of its pulses meets the nearest pulse of the faster train, and the delay is read at that coincidence. The signal is then a train at the slower rate, as long as the product of the two intensities it goes as (for CARS, I<sub>p</sub>²I<sub>S</sub>). Against the same two beams at the faster rate with the same average powers, only one fast pulse in n takes part, but each slow pulse carries n times the energy, and a signal that goes as the k-th power of the slower beam's intensity changes by n<sup>k−1</sup>: CARS with the Stokes at f/n keeps its level, CARS with the pump at f/n gains n, and sum frequency keeps its level. The signals stay bounded proxies, never more than the driving beam brings. For stimulated Raman the slower train is the modulation: the faster beam's pulses that meet a slow one gain or lose (by n times the transfer, again from the slower pulses' energy, capped at half the beam), the others are untouched, so the faster beam carries a square modulation at f/n with full depth, read with a lock-in at f/n — no EOM or AOM is needed. The slower beam meets a pulse of the faster one every time, so it changes steadily, with nothing to lock in on. A modulator on top of the slower train, or more than one beam at another rate, is reported as not modelled. The parametric amplifier still needs its pump and seed at one rate.</p><p>The gate counts the photons each beam gives. The durations are those the pulses have at the specimen, after the glass, filters and compressors on the way. Sum frequency and stimulated Raman take one from each, so two pulses of duration τ<sub>1</sub> and τ<sub>2</sub> arriving Δt apart keep exp(−4 ln2 Δt²/(τ<sub>1</sub>² + τ<sub>2</sub>²)) of the signal. CARS takes pump and probe from the shorter-wavelength beam: in the instantaneous, non-resonant limit it goes as I<sub>p</sub>²I<sub>s</sub>, the squared pump envelope is shorter by √2, and the gate is exp(−4 ln2 Δt²/(τ<sub>p</sub>²/2 + τ<sub>s</sub>²)) — narrower, so a CARS signal fades with a smaller mismatch than a stimulated Raman one. A resonant vibration's own dynamics, which let a delayed probe still read out a coherence the pump and Stokes left behind, are not modelled. Each beam's own path is grouped across the sampling rays that draw it, so the spread of arrival times across a focused cone is not treated as a timing spread — two beams on different paths, however, stay separate, and a colour arriving on two arms pairs with whichever arm meets the pulse.</p><p><strong>Coherent Raman excitation.</strong> A specimen with a CARS or stimulated Raman channel reads which vibration its two beams address, and how finely, from the beams as they reach it: the shortest colour on the spot is the pump and the longest the Stokes, each with its wavelength, bandwidth and duration after the dispersion of every glass on the way. Colours closer than 1 nm count as one, and a colour arriving on several paths is read from its strongest arrival. The Raman shift between the two carriers is 10<sup>7</sup>(1/λ<sub>p</sub> − 1/λ<sub>S</sub>) cm⁻¹. Chirped pulses address another one when they arrive apart: each colour comes at its own time, so a delay pairs different colours, which is how spectral focusing scans a spectrum. The readout gives the vibration actually probed, the centre of the excitation spectrum of the two Gaussian pulses with their chirps and the delay between them at the specimen; for strongly and equally chirped pulses this is the carriers' shift moved by Δt/(2πc·GDD), Eq. (6) of Mohseni, Polzer and Hellerer. Transform-limited pulses bring all their colours at once and do not scan. When a pulse's spectral phase is not known here, the readout gives the carriers' shift and says that the delay's effect is not computed. The spectral resolution is Eq. (5) of the same paper, 2√2 ln2/(πc) · √(1/τ<sub>p</sub>² + 1/τ<sub>S</sub>²) for Gaussian pulses of intensity FWHM τ, the formula the <a href="../../calculators/coherent-raman/">Coherent Raman scattering</a> calculator uses. It holds for transform-limited pulses and for equally chirped ones, as in spectral focusing, and the readout says which applies. When the two pulses are chirped differently by enough to matter, the value is a floor: a chirp mismatch only broadens the excitation, by an amount this model does not compute. Eq. (5) and the delay's shift are written for Gaussian pulses. A pulse that is not one — a spectrum a filter or an amplifier's gain reshaped, a sech² pulse, or an envelope computed numerically — is treated as a Gaussian in time of its own duration (for a reshaped spectrum, the duration its surviving band has with the chirp the source gave it and the dispersion of the path). The readout marks that value as an estimate (≈) and explains it in a pop-up: the true excitation profile can differ by tens of percent, wider for a flat-topped band and about 12 % narrower for two sech² pulses. A continuous-wave beam gives the shift but no resolution, and a pulse whose duration cannot be stated here (one whose rays reach the specimen through paths of different dispersion, say) is named rather than guessed. The readout describes the excitation only: Raman linewidths, the non-resonant background and the signal level are not modelled.</p><p>The example produces a fluorescent signal under 488 nm illumination. Adjust its emission and transmission, then use a filter and detector to distinguish emitted light from the excitation. Parametric channels use a forward lobe with an optional weaker backward contribution.</p>`,
      limitations: `<p>Signals are bounded qualitative proxies, not measured cross-sections or calibrated conversion efficiencies. The two-photon label sets the photon-energy/wavelength rule; beyond where a layered specimen's signal comes from, the model does not calculate a focal intensity response, fluorescence lifetime, bleaching, or polymerization kinetics. Each channel is bounded by its own authored efficiency, not by a shared energy budget: signals never deplete the excitation, so stacking channels — or adding a second colour, which adds a mixed pair — adds drawn signal power rather than dividing it. The sum frequency of a pair scales with the shorter beam's intensity alone, not with the product of the two. Stimulated Raman transfer is a normalised display of the modulation, not a Raman gain or loss law: whatever contrast the modulated beam has is stretched to the channel's full authored excursion — a loss on the shorter-wavelength pump, a gain on the longer-wavelength Stokes — timed to the photons of that beam that actually reach the spot, and a steady beam transfers nothing. It covers one unmodulated beam receiving the modulation of one other beam through one modulator; with both beams modulated, more than one modulated partner, or a modulated beam behind several modulators, no transfer is drawn and the specimen's timing readout says why. Sum frequency follows how much the two beams overlap in space and in time; no phase matching or polarization condition is checked, and the pulses' own path spread across a focused cone is not treated as a timing spread. Where the duration of a pulse at the specimen cannot be told, its overlap with the other is judged with the one it left its source with, and the timing readout says so. The model does not reconstruct a three-dimensional specimen or predict photochemistry, bleaching, or a diffraction-limited point-spread function.</p><p>The layered specimen is a qualitative model of where signals come from. Its focus is an ideal Gaussian in air: aberrations, the immersion or specimen index, refraction at the glass, scattering, absorption of the excitation along the path, a vectorial high-NA focus and the Gouy phase of coherent signals are not included. The 1/1000 intensity limit is an illustrative choice; a real two-photon microscope's sectioning (about 2–3 µm at NA 1.0 and 920 nm) is set by the detected signal, not by a cutoff. A tighter focus changes where the nonlinear signal comes from and what share a thin layer holds, not the full focal signal, which the efficiency sets. A two-beam signal follows the focus of the beam that drives it. The spots along the path sample it about every 0.5 mm, further apart on a path long enough to need more than sixteen; when the beam's focus lies on the path, one spot sits exactly at the focus — the point a confocal pinhole images. The glow drawn from each spot is in proportion to its strength.</p>`,
    }, citations: [{ label: 'Boston University Biomicroscopy Lab — Nonlinear microscopy', url: 'https://sites.bu.edu/biomicroscopy/research/nonlinear/' }], related: ['stage', 'crystal', 'objective', 'filter', 'pmt'],
  },
  {
    type: 'stage', title: 'Sample on piezo stage', category: 'Specimens',
    summary: "Moves a mounted sample through static, lateral, depth or raster scans, and can record writing in resin.",
    realWorld: { html: `<p>A sample stage translates the specimen relative to the illumination and collection optics. Lateral motion samples different positions across a specimen; axial motion changes its position along the optical axis. A physical stage has finite travel, response time, and positioning accuracy.</p><p>Visible fluorescence has been observed during two-photon photopolymerization of SU-8, allowing optical monitoring of that material; fluorescence response is material-dependent${cite(1)}.</p>` },
    inOpticalSetup: {
      html: `<p>The stage combines a mounting aperture with the sample's optical modes, including the χ⁽²⁾ channel that gives each beam's second harmonic and the sum frequency of a pair, and the two-beam signals — sum frequency, CARS and stimulated Raman — that only appear while both pulses reach the specimen together. Select a static position, long-axis scan, beam-axis depth scan, or synchronized raster, then set the travel and frequency. At 90° rotation, a horizontal beam crosses the sample and a long-axis scan moves it vertically on the canvas.</p><p>Scanning moves the specimen, not the arms, so it does not change the arrival difference between two beams: that is set by their optical paths, and a delay line or a matched arm is what fixes it.</p><p>The example moves an illuminated sample laterally. For a writing demonstration, choose photocurable resin, enable voxel preview, and use a pulsed source. Enable <em>Two-photon fluorescence</em> separately to add a collectible optical signal while writing; its channel exposes wavelength, efficiency, and emission-ray count. Marks record traced pulse arrivals in the moving sample.</p>`,
      limitations: `<p>The workbench shows a two-dimensional projection. Resin marks are a visual arrival history, not a prediction of dose, polymerization threshold, cure kinetics, voxel size, or three-dimensional fabrication. Fluorescence is an optional qualitative signal, not a measure of curing or conversion. Its two-photon wavelength rule does not calculate intensity-squared absorption. Piezo hysteresis and mechanical settling are not simulated.</p>`,
    }, citations: [{ label: 'Stoneman et al. — Real-time monitoring of two-photon photopolymerization for use in fabrication of microfluidic devices (2009)', url: 'https://pubs.rsc.org/en/content/articlelanding/2009/lc/b816993d' }], related: ['sample', 'objective', 'pulsedlaser', 'galvo'],
  },
  {
    type: 'objarrow', title: 'Object', category: 'Sources',
    summary: "Places an arrow, letter, tree, or star as an imaging object, with an optional ray fan and computed paraxial image for lens demonstrations.",
    realWorld: { html: `<p>Ray diagrams represent an extended object with a recognizable shape so that image position, orientation, and magnification can be compared. A converging lens can form a real inverted image or a virtual upright image depending on object distance.</p>` },
    inOpticalSetup: {
      html: `<p>Choose an arrow, letter F, tree, or star, set its height, and enable the image marker. The shape is centred on the Object's position, and the Object's axis runs through that middle point: the lenses it crosses form the image, and the first optic it crosses is what an aimed fan fills. The star is an asterisk with one arm up, so an inverted image shows it pointing down. The optional ray fan leaves the tip, both the tip and the base (the base's fan drawn in a second colour at the same wavelength), or the middle on the axis; it is not a full collection of rays from every point of the shape. <strong>Rays from: Principal rays</strong> draws instead the three construction rays of a textbook ray diagram, from the tip: parallel to the axis and then through the back focal point, through the centre undeviated, and through the front focal point and then parallel. With several lenses, only the first draws the three rays; every later lens bends the rays that reach it towards its own image, and they pass straight through any real intermediate image on the way, as the light does. Every drawn ray is therefore one connected path from the tip, and it ends on the last image where that image is real. After the first lens the rays are no longer the textbook parallel, centre and focal rays of the later lenses, only the same three rays carried on. A first lens whose image is at infinity has no ray leaving parallel, and the rays go on parallel to the next lens. Dashed lines lead back to a virtual image. A ray is drawn only if every lens and plate on its way catches it within its glass: a construction ray that would meet a lens outside it is left out, rather than bent in empty air, so a small lens or a tall object can show fewer than three. A thick lens, asphere or lens group shows its two principal planes across its glass in grey dashes, where the construction bends its rays, and a plate between lenses carries the rays through its paraxial matrix. These rays are drawn, not traced: a slit, a mirror or a blocker does not stop them. With <strong>Aim: First optic</strong> the fan is aimed at the first lens, glass face or mirror on the object's axis, across the central two-thirds of its width: rays through the very edge of a lens leave it at the steepest angles, and keeping off the edge helps the next lens catch them. It does not guarantee it: an object tall against the lenses, near the first lens's front focal plane, sends its tip's rays out parallel and slanted by its height over the focal length, so the whole bundle drifts sideways on the way to the next lens, and its edge rays can still miss it. It is narrowed to any slit, iris or stop in front of the optic (through to the whole optic when a stop lets light reach only its outer part), following both as they move; <strong>Aim: Ahead</strong> points it straight ahead at a set angle. The paraxial image marker is calculated separately, through ideal lenses and objectives and through thick lenses, aspheres and lens groups by their cardinal points; a fan from the tip meets at its tip, up to the aberrations of real glass. The <strong>Image</strong> readout gives each image's distance after its lens, the magnification, and whether it is real or virtual, upright or inverted. Objects saved before these options open as they were drawn then, with the fan from the middle straight ahead; an Object saved standing on its base opens with its position moved up to its middle, so its shape stays where it was.</p><p>The example places an object 200 mm before a 100 mm lens. Its paraxial image appears 200 mm beyond the lens with equal size and inverted orientation. Move the lens to explore magnification and virtual images.</p>`,
      limitations: `<p>The image marker and the principal rays are paraxial constructions: they do not account for downstream clipping, apertures or aberrations, and do not represent a rendered camera image. The model does not calculate diffraction, image texture, or radiometric brightness across the object.</p>`,
    }, related: ['lens', 'lensc', 'telescope', 'camera'],
  },
  {
    type: 'probe', title: 'Beam probe', category: 'Annotations',
    summary: "Reads a nearby traced beam without intercepting it: spectrum, wavelength, power, polarization, pulse duration, intensity over time, Gaussian beam, or optical path and delay.",
    realWorld: { html: `<p>Laboratory beam diagnostics normally require a sensor or pickoff that interacts with the light. A non-intercepting label in a ray diagram instead communicates a property already known from the model; it is not a physical measuring instrument.</p>` },
    inOpticalSetup: {
      html: `<p>Place the crosshair near a traced beam and select the property to show. The <em>Gaussian beam size</em> view lists the propagated Gaussian beam where the probe stands, one bullet per property (its 1/e² radius, the wavefront and its radius of curvature, the waist, the Rayleigh range and M², in the drawing plane), or says why the light there has none: the element that stopped it, two arms of one beam that overlap again, or a source that starts none (a laser or supercontinuum drawn as a simple line, an LED). Several beams are named by their wavelength and direction of travel. Where diffraction matters, as for a narrow beam whose Rayleigh range is short beside the distances it travels, the drawn rays, which leave it out, do not show where the beam goes, and the card says so with the beam's waist and where the drawn rays cross; for a supercontinuum it says the beam is read at one wavelength. Spectrum and time views provide range controls; pulse duration requires suitable pulsed light. With one beam in its sampling circle, the spectrum, wavelength, polarization, duration and time views describe the nearest traced beam. When <strong>several beams</strong> cross the circle, four views describe all of them: the <em>spectrum</em> sums their spectral densities, each weighted by its watts (when a source has no power setting, every beam is weighted by its share of its own source's power instead, and the card says <em>relative</em>); the <em>wavelength</em> view lists each colour; <em>polarization</em> shows one disc per beam, named by its wavelength; and the <em>time</em> view draws every train on one axis and says whether the pulses arrive together (within half a pulse duration — the duration at the probe where it is known, otherwise the source's, and the card then says so), which beam comes first and by how much, or that trains at different repetition rates have no fixed delay. A broadband beam behind glass is still one beam, as is each beam behind a beam displacer: the tracer carries it on as separate wavelengths, and every view reads them together, as the beam they are, until a prism or grating turns them apart. They count as together while they run parallel and within 0.1 mm of each other. The duration follows the detector's rules, with one exception: where the glass was tilted, or the colours were spread apart and brought back together, the probe gives none and a detector should be used. Beams of one kind of light are told apart by the route they took: the sampling rays of one beam are one beam however a lens spreads their path lengths, while two arms of a split pulsed laser are two beams as soon as their pulses arrive apart — 200 fs of arm difference is read as 0.2 ps — so a delay line can be aligned by watching the delay go to zero. Arms that arrive together count as one beam, and so do arms a whole number of repetition periods apart (the round trips of a synchronously pumped cavity), which land on the same pulses — unless a chopper, AOM or other modulator gates the train, since the modulation does not repeat with the laser period and such arms stay apart. The circle is drawn dashed whenever it decides what is read. <strong>Average power</strong> is different: it adds up every beam that crosses the probe's sampling circle (10 mm across unless set otherwise, drawn dashed around the crosshair), each with the watts its own source contributes, exactly as a power meter adds up what reaches its face — so a probe and a meter on the same light read the same. Behind a chopper or a modulated AOM it is the average over the pulses that pass and those that are stopped. An AOM driven at exactly the laser's repetition rate meets every pulse at the same point of its cycle: a square drive passes all of the short pulses or stops all of them, and changing the duty cycle changes the average only when it moves that point from open to closed. Two beams that overlap, such as an OPA's seed and the gain it received, are read together; widen or narrow the circle to take in several beams or one. A beam is counted where it enters the circle, so light split or reflected inside the circle is not counted twice, and light emitted inside it is not counted.</p><p><strong>Optical path and delay</strong> gives, along the traced ray nearest the crosshair, the optical path Σ n·L and the group delay Σ n<sub>g</sub>·L / c accumulated since the source, at the wavelength the card names. n is the phase index and n<sub>g</sub> = n − λ dn/dλ the group index of each medium, from the glass catalogue's dispersion fit at that wavelength; air counts as vacuum (n = n<sub>g</sub> = 1), as everywhere in the tracer. The optical path sets the phase, and so the fringes when two arms meet; the group delay is when a pulse arrives, which in glass of normal dispersion is later than the optical path over c. A delay line, phase plate or phase modulator adds its path to both. When a second probe showing this view stands upstream on the same beam — light of the same source, at the same wavelength, on the route this probe's light took or one it branched from — the card also gives what lies between the two: put one probe before a glass rod and one after it, and the difference is n·L and n<sub>g</sub>·L / c of the rod plus the air between them. Two arms of a beamsplitter are not upstream of each other; to match two arms, read the absolute values on each. The card says when a value is approximate or missing: a glass given only a set index has no dispersion, so n<sub>g</sub> = n there; inside a fiber only the group index is known, so the optical path is not given past one, while the group delay runs on through it; a probe past a fiber still compares with one before it, but not where the fiber merged light of more than one route, and where it merged light that arrived with different group delays it gives none; past a catalogue glass whose dispersion fit does not cover the wavelength, neither value is given; light a crystal or specimen converts keeps the path of the light that made it and goes on at its own wavelength; past a filter or another element that selects part of a band, the values stay those of the wavelength the card names, not of the part selected; behind a closed loop the values are those of the first pass; and after a prism or grating has spread the colours, a ray is one spectral part, whose path the card gives at the beam's wavelength. The time view, the other probe views and the detectors still time pulses as before, by the optical path over c: in glass that is earlier than the group delay this view gives, by Σ (n<sub>g</sub> − n)·L / c (about 5 ps for 100 mm of N-BK7 at 800 nm).</p><p>The example puts a spectrum probe between a broadband source and a detector. Move it away from the beam, then back, to see its dependence on the selected location. It never absorbs light or creates a new optical branch.</p>`,
      limitations: `<p>This is a diagnostic annotation with direct access to traced properties. It does not represent a laboratory probe's calibration, noise, or disturbance of the beam; its sampling circle is a counting area, not a physical aperture, and a beam that only grazes it counts in full. The optical path and delay are ray optics along one ray: they leave out the Gouy phase of a focused beam, the phase a reflection or a coating adds, and the dispersion of air.</p>`,
    }, related: ['display', 'spectrometer', 'polarimeter', 'detector', 'delayline', 'glassrod'],
  },
  {
    type: 'figureframe', title: 'Figure frame', category: 'Annotations',
    summary: "Sets the exact export crop on the canvas; its border and handles never appear in the exported figure.",
    realWorld: { html: `<p>A figure's crop determines which parts of a setup appear in a publication or presentation. It is a composition choice, separate from any optical aperture or physical enclosure shown in the drawing.</p>` },
    inOpticalSetup: {
      html: `<p>Place a frame around the desired composition and resize its edges or corners. The frame controls the export bounds, while its own border and editing handles remain canvas-only. Leave room inside the crop for component names, probe readouts, and any beam endpoints you want to show.</p><p>The example frames a small lens bench. Resize the frame and export the scene to compare the crop. Light continues to propagate beyond the frame on the workbench.</p>`,
      limitations: `<p>The frame never clips traced rays or acts as an optical stop. Content outside its bounds can be omitted from the exported picture while still contributing to the simulation.</p>`,
    }, related: ['highlight', 'textlabel', 'blocker'],
  },
  {
    type: 'highlight', title: 'Highlight', category: 'Annotations',
    summary: "Adds a coloured background region behind part of the setup, without affecting any rays.",
    realWorld: { html: `<p>Shaded regions in optical diagrams can identify a subsystem, distinguish experimental stages, or mark an area of interest. Such visual grouping has no physical optical meaning unless the caption explicitly assigns one.</p>` },
    inOpticalSetup: {
      html: `<p>Resize and position the highlight behind the components you want to group, then choose its appearance. It remains behind both rays and elements, so the beam path and hardware stay visible. Use a text label to explain what the shaded region means.</p><p>The example marks the lens area on a simple bench. Move or resize the highlight across the incoming and outgoing beam to confirm that only the composition changes.</p>`,
      limitations: `<p>A highlight is diagram-only. Its color and shape do not represent refractive index, absorption, an aperture, or a boundary between optical media.</p>`,
    }, related: ['textlabel', 'figureframe', 'box'],
  },
  {
    type: 'zoom', title: 'Zoom', category: 'Annotations',
    summary: "Draws a region of the setup again, enlarged, elsewhere on the canvas, with an optional scale bar, so small features such as a displaced focus become visible.",
    realWorld: { html: `<p>Figures of optical setups often carry an enlarged inset of a small region: the focus of an objective inside a specimen, the overlap of two beams in a crystal, the walk of a scanned spot. The inset is joined to the region it enlarges by an outline and connector lines, and a scale bar tells the reader what the enlarged distances are.</p>` },
    inOpticalSetup: {
      html: `<p>Place a zoom and drag its region onto the part of the setup to enlarge: the outline of the region is what you grab, so the components inside it stay selectable. The view shows that region at the chosen magnification and can be dragged anywhere on its own; dragging the region aims it while the view stays where it is, and nudging with the arrow keys moves both. The blue handles resize the region about its centre. The magnification is set by dragging a purple corner of the view, which grows or shrinks it while the opposite corner stays put, or with the purple knob. Choose a circle, an ellipse or a rectangle; the view has the same shape. A rectangle or an ellipse can be turned with the round handle to lie along a tilted beam: both shapes turn, the view stays where it is on the bench, and the enlarged bench keeps its orientation, so a tilted beam is still tilted in the view. The outlines of the region and of the view can be drawn dashed together, the connector lines on their own, and the connector lines can be turned off.</p><p>Shapes grow with the magnification, but lines keep their weight, so a traced ray stays a fine line and the view shows where rays really cross. Beam envelopes are areas and grow with everything else. Pulse packets pass through the view as they cross the region: a schematic packet keeps its size, as a mark does, while a physical packet's length, c times its duration, grows with the magnification. Text labels, arrows, probes and other zooms are not enlarged: they belong to the figure rather than to the bench, and a label placed after the zoom can be drawn on its view. The scale bar measures bench millimetres, the coordinates the tracer computes in; left at 0 its length is chosen automatically, and a length that would not fit is shortened, with the label naming the length drawn. The bar is horizontal, along the region's width, or vertical, along its height, with its label beside it reading upwards; on a turned rectangle or ellipse it follows the turned sides, and on a circle it stays level or plumb.</p><p>Traced rays meet at a geometric point, which no real beam reaches. Every beam that focuses inside the region is drawn with its waist, and a note at the top of the view names w₀ and z<sub>R</sub>; the note has its own switch. Where the light carries a propagated Gaussian beam (a CW or pulsed laser or a supercontinuum drawn with a size, a single-mode fiber; see the CW Laser), the waist is that beam's, drawn as its 1/e² radius w(z) = w₀·√(1 + (z/z<sub>R</sub>)²), and the note says <em>beam parameter</em>. Each waist is named once, where the beam forms it: one that a lens, a mirror or a beam block keeps the beam from reaching gets none, and one just past a face where the beam parameter ends, such as a fiber's end face or a pinhole's plate, is named within a tenth of z<sub>R</sub> of it, where the face meets the waist. Elsewhere it is the waist an ideal Gaussian beam would have in the same cone, w₀ = λ/(π·NA) with z<sub>R</sub> = π·w₀²/λ, and the note says <em>cone estimate</em>. There the drawn outline is schematic: it narrows to w₀ but opens with the slope of the outermost rays, so it lies on the traced cone at any numerical aperture, while the note gives the Gaussian estimate (at high NA the outline is narrower near the focus than a Gaussian with that z<sub>R</sub> would be). The focus is found as a volume specimen finds it: the plane where the beam's sampling rays spread least, with the numerical aperture of its outermost rays and the light's centre wavelength. Far from the focus the envelope joins the traced beam. Where the bench already draws the beam as a Gaussian band, the band is the waist, and the zoom does not draw it again. A beam's waist is usually microns wide, so it shows at high magnification, or for a slow beam; the note names it whatever the magnification, when the view is large enough to hold it. Rays leaving an emitter and a virtual focus behind a diverging optic get none.</p><p>The example scans a galvo slowly in front of a lens. The zoom sits on the focal plane, where the focus walks sideways as the mirror turns, and the scale bar shows how far.</p>`,
      limitations: `<p>The view shows the traced geometry and nothing more. Rays are ideal lines: an ideal focus stays a point however far it is enlarged. The diffraction-limited focus is the ideal Gaussian (M² = 1) waist of the rays' cone in air, not a wave-optics calculation: aberrations, a medium's index, clipping by an aperture and a beam's real M² are not computed, the drawn bundle's outermost rays are taken as its 1/e² edge, and a broadband beam is taken at its centre wavelength. A component's drawing is enlarged as drawn, which for many parts is schematic rather than to scale. The view shows the bench's own pulse packets: where the time scale draws a train as steady light, so does the view, and a packet crosses a small region only briefly. The zoom is diagram-only and never absorbs or redirects rays.</p>`,
    }, related: ['highlight', 'figureframe', 'textlabel'],
  },
  {
    type: 'ruler', title: 'Ruler', category: 'Annotations',
    summary: "Measures a distance on the bench and labels it, with Markdown and LaTeX in the label.",
    realWorld: { html: `<p>Figures of optical setups state the distances that matter: a lens placed one focal length from a pinhole, the separation of a 4f relay, the length of a delay arm. A dimension line with its value says it on the figure itself.</p>` },
    inOpticalSetup: {
      html: `<p>Select the ruler and drag one of the round handles at its ends: that end moves and the other stays where it is. Dragging the line or the label moves the whole ruler, and the inspector sets the length by number. Shift keeps the line to 45° steps.</p><p>With <em>auto clamp</em>, on by default, a handle clicks into place near what a measurement usually starts from: a component's centre or its optically active point (a laser's aperture, an objective's tip), another ruler's or goniometer's handle, a bend in a beam such as its fold at a mirror, or a beam's axis; away from these it falls back to the grid when Snap is on. The beam axis is the central ray of each traced beam, a ray drawn on its own (a laser drawn as a line, each ray of an object's fan), or an arrow drawn as a beam; a point source has no single axis, so only its centre is a target. Hold Alt to place freely.</p><p>The label is Markdown, as in a text label, with LaTeX formulas between dollar signs, and <code>{value}</code> in it is replaced by the measurement with the chosen number of decimal places. Inside a formula the unit is set upright, and a label without <code>{value}</code> shows no number at all.</p><p>The distance is in bench millimetres, the coordinates the tracer computes in. <code>$f = {value}$</code> reads <em>f</em>&nbsp;=&nbsp;100.0&nbsp;mm. The label runs along the line, above or below it, and turns so it never reads upside down. The line can carry arrowheads and graduation ticks at a 1-2-5 step. For an angle, use the goniometer.</p><p>The example reads a lens's focal length off the bench, from the lens to where the beam crosses.</p>`,
      limitations: `<p>The ruler measures the drawing: the straight distance between its two handles, not an optical path length, which would also depend on the indices of the media between them. It does not attach to a component or follow a beam: a handle clamped to a part stays where it was put when the part moves. The ruler is diagram-only and never absorbs or redirects rays.</p>`,
    }, related: ['goniometer', 'textlabel', 'zoom'],
  },
  {
    type: 'goniometer', title: 'Goniometer', category: 'Annotations',
    summary: "Measures the angle between two arms on the bench and labels it, with Markdown and LaTeX in the label.",
    realWorld: { html: `<p>Figures of optical setups state the angles that matter: the fold angle at a mirror, the angle of incidence on a prism or a grating, the crossing angle of two beams in a crystal. Two lines from a vertex with an arc between them, and the angle written beside it, say it on the figure itself.</p>` },
    inOpticalSetup: {
      html: `<p>Select the goniometer: it has a round handle at its vertex and one at the tip of each arm. Dragging an arm's tip turns only that arm about the vertex, smoothly and without the grid, keeping its length, which the inspector sets; the other arm stays where it is. The purple knob tunes the angle by itself, dragging up to open it, and the vertex handle moves the whole goniometer. Shift steps the angle by 5°.</p><p>With <em>auto clamp</em>, on by default, the vertex clicks into place near what a measurement usually starts from: a component's centre or its optically active point (a laser's aperture, an objective's tip), another ruler's or goniometer's handle, a bend in a beam such as its fold at a mirror, or a beam's axis; away from these it falls back to the grid when Snap is on. The beam axis is the central ray of each traced beam, a ray drawn on its own (a laser drawn as a line, each ray of an object's fan), or an arrow drawn as a beam; a point source has no single axis, so only its centre is a target. An arm clicks onto a beam whose axis runs through the vertex, or turns toward a component, and a dashed purple line shows what it has clicked onto. Hold Alt to place or turn freely.</p><p>The label is Markdown, as in a text label, with LaTeX formulas between dollar signs, and <code>{value}</code> in it is replaced by the measurement with the chosen number of decimal places. Inside a formula the unit is set upright, and a label without <code>{value}</code> shows no number at all.</p><p>The angle between the arms runs from 0 to 180°; the sign of the stored value only says which way the second arm opens. <code>$\\theta = {value}$</code> reads θ&nbsp;=&nbsp;90°. The label stays level, out along the bisector. For a distance, use the ruler.</p><p>The example reads the fold angle at a mirror, with the arms along the incoming and the reflected beam.</p>`,
      limitations: `<p>The goniometer measures the drawing: the angle between its two arms. It does not attach to a component or follow a beam: an arm laid along a beam stays where it was put when the beam moves. The goniometer is diagram-only and never absorbs or redirects rays.</p>`,
    }, related: ['ruler', 'textlabel', 'zoom'],
  },
  {
    type: 'box', title: 'Custom box', category: 'Custom',
    summary: "Draws a labelled enclosure that either blocks beams or lets them pass through.",
    realWorld: { html: `<p>An enclosure in an optical diagram can stand for a housing or a device whose internal optical train is not shown. The drawing alone does not specify whether the real device transmits, absorbs, focuses, or converts light.</p>` },
    inOpticalSetup: {
      html: `<p>Set the label, width, height, and fill, then choose the beam behavior. <em>Blocks beam</em>, the default, absorbs rays at the rectangular boundary. <em>Beam passes through</em> adds no optical interaction.</p><p>The example places a blocking box in a laser path. Switch it to pass-through and the detector receives light again. If the box is meant to focus, split, or convert light, use the corresponding native optical elements to represent that behavior.</p>`,
      limitations: `<p>The enclosure does not simulate hidden internal components. Pass-through mode adds no optical delay or material properties; blocking mode does not model thermal loading or scattered light.</p>`,
    }, related: ['beamdump', 'blocker', 'textlabel', 'highlight'],
  },
  {
    type: 'textlabel', title: 'Text label', category: 'Annotations',
    summary: "Adds formatted Markdown notes to the canvas, with headings, lists, LaTeX formulas and clickable links.",
    realWorld: { html: `<p>Labels explain component roles, operating conditions, and the assumptions behind a diagram. Keeping interpretation beside the relevant hardware helps readers distinguish measured parameters from illustrative choices.</p>` },
    inOpticalSetup: {
      html: `<p>Place a text label and double-click it, press Enter when selected, or use <em>Edit text</em> to edit on the canvas. Markdown supports headings, lists, emphasis, and code; web and DOI addresses become clickable links. The font-size and color controls set its base appearance.</p><p>Formulas use LaTeX between dollar signs: <code>$\\lambda/2$</code> sits in the line, and a formula alone on its line between double dollar signs, <code>$$\\frac{1}{f} = \\frac{1}{s} + \\frac{1}{s'}$$</code>, is centered with full-size fractions. Greek letters, common symbols and operators, sub- and superscripts, <code>\\frac</code>, <code>\\sqrt</code>, accents such as <code>\\vec</code> and <code>\\hat</code>, and <code>\\text</code> are supported. Formulas stay ordinary SVG text, so they export with the figure; a price such as $5 stays plain text, and <code>\\$</code> writes a literal dollar sign.</p><p>The example demonstrates several formatting styles. Keep a short explanation beside the setup and use a link for longer background material. Text grows from its left anchor, while resizing changes the base font size.</p>`,
      limitations: `<p>Text is diagram-only and never changes traced rays or scene parameters. Writing a wavelength, efficiency, or model claim in a label does not configure the corresponding optical element.</p><p>Formula support is a subset of LaTeX laid out without a TeX engine: matrices and environments, stretchy delimiters, and limits above and below a sum are not drawn, and an unsupported command stays visible as typed. Formulas use the system serif fonts, so their exact shapes depend on the fonts installed where the figure is viewed.</p>`,
    }, related: ['highlight', 'figureframe', 'probe'],
  },
  {
    type: 'gascell', title: 'Gas cell', category: 'Lab elements',
    summary: "Draws a gas-cell housing for laboratory context, without any optical effect on the beam.",
    realWorld: { html: `<p>A gas cell contains a gas along an optical path. Its physical behavior depends on the gas, pressure, path length, and windows. A housing may also provide connections for gas flow or for a fiber passing through the cell.</p>` },
    inOpticalSetup: {
      html: `<p>The gas cell is deliberately diagram-only. Set its dimensions, optional windows, extension side, gas-port appearance, and transparency to show the hardware context. The transparency control changes the drawing, not optical transmission.</p><p>The example sends a beam through the housing. Toggle its windows or change its appearance and the traced path stays the same. A fiber drawn through a gas cell remains an independent fiber path; the housing does not bind to it or change its propagation settings.</p>`,
      limitations: `<p>No pressure, gas absorption, nonlinear response, window refraction, or flow is calculated. The housing must not be interpreted as a gas-filled-fiber or spectroscopy solver.</p>`,
    }, related: ['window', 'barefiber', 'freeglass', 'textlabel'],
  },
  {
    type: 'window', title: 'Optical window', category: 'Lab elements',
    summary: "Draws an optical window as laboratory hardware, without any optical effect on the beam.",
    realWorld: { html: `<p>An optical window separates environments while admitting light. A real window can introduce refraction, reflection, absorption, and dispersion depending on its material, thickness, coatings, and incidence angle.</p>` },
    inOpticalSetup: {
      html: `<p>This window is a diagram-only symbol. Adjust its size, orientation, and transparency to place it in the drawing. It never bends, blocks, or absorbs a ray, and it adds no optical path or pulse dispersion.</p><p>The example shows uninterrupted light through the symbol. Rotate it to confirm that the beam stays unchanged. To study the optical effects of a glass plate, use a rectangular freeform-glass boundary with a suitable material instead.</p>`,
      limitations: `<p>The visible symbol is not a traced glass plate. Its transparency is a drawing setting, not a transmission coefficient; it does not model Fresnel losses, coatings, or a change of medium.</p>`,
    }, related: ['gascell', 'freeglass', 'glassrod'],
  },
];
