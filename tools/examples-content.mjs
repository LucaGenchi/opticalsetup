// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Structured content for OpticalSetup's Examples pages. One entry per
// curated setup under Examples/**/*.json. tools/build-examples-pages.mjs
// turns this into static pages, matching each entry against
// sketch/js/examples-data.js by exact name (see `match` below) so a typo or
// a renamed/removed example file fails the build instead of silently
// shipping a stale or orphaned page.
//
// Not every example needs an entry here immediately — same rule as the
// wiki: a missing page just means main.js's Examples menu still works, it
// just doesn't get a public URL, references, or an "In OpticalSetup" style
// writeup yet. Add entries as new examples are curated.
//
// Citations: use `cite(n)` inline at the point a claim needs a source, e.g.
// `...invented by Ludwig Zehnder in 1891${cite(1)}.` The numbers are
// 1-indexed positions into that entry's own `citations` array. Use
// `resources` instead for general further-reading links not tied to one
// specific claim.
function cite(...nums) {
  return `<sup class="cite">[${nums.map(n => `<a href="#ref-${n}">${n}</a>`).join(',')}]</sup>`;
}

export const exampleEntries = [
  // ---- Fundamentals: a first course in geometric optics, and the setups a
  // new member of an optics lab meets first. Every number quoted below is the
  // tracer's own for the scene as shipped or after the change described.
  {
    match: 'Imaging with one lens',
    title: 'Imaging with one lens',
    tagline: 'An object 150 mm before a lens of 100 mm focal length: the rays from its tip meet again 300 mm behind the lens, in an image twice the size and upside down.',
    html: `
      <p>A lens bends every ray from one point of an object so that they meet
      again at one point: the image of that point. For a thin lens, the distance
      s from the object to the lens and the distance s′ from the lens to the
      image obey 1/s + 1/s′ = 1/f, where f is the focal length, positive for a
      converging lens${cite(1)}. The image is m = −s′/s times the size of the
      object. A negative m means the image is upside down${cite(1)}.</p>
      <p>Three cases follow from that one equation. With the object further away
      than f, the rays converge behind the lens to a real image, which a screen
      or a sensor placed there shows${cite(1)}. With the object exactly at f, the
      rays leave parallel and the image is at infinity${cite(1)}. With the object
      closer than f, the rays still diverge after the lens, as if they came from
      a larger, upright image on the object's side: a virtual image, which
      cannot be caught on a screen, and the way a magnifying glass is
      used${cite(1)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>An <a href="../../wiki/objarrow/">Object</a> 15&nbsp;mm tall stands
      150&nbsp;mm before a <a href="../../wiki/lens/">thin lens</a> of
      f&nbsp;=&nbsp;100&nbsp;mm. The Object is centred on the axis, so its tip is
      7.5&nbsp;mm above it. It sends five rays from its tip, spread over the
      central part of the lens. They cross again 300&nbsp;mm behind the lens,
      15&nbsp;mm below the axis: twice as far from the axis as the tip, and on
      the other side. The Object draws the image it forms there, an arrow
      30&nbsp;mm tall that points down, and its inspector reads <em>Image
      300&nbsp;mm after Lens · m&nbsp;=&nbsp;−2.00 · real, inverted</em>, which is
      what the equation gives: 1/150 + 1/300 = 1/100 and −300/150 = −2. The
      rays end on a screen that stands 1.5&nbsp;mm behind the image, so that
      its edge does not hide the drawn image. The two
      <a href="../../wiki/ruler/">rulers</a> mark s and s′.</p>
      <p>Things to try, by dragging the Object along the axis (the screen stays
      where it is, so the rays no longer meet in front of it):</p>
      <div class="table-wrap"><table>
        <thead><tr><th>s</th><th>The Object's readout</th></tr></thead>
        <tbody>
          <tr><td>300&nbsp;mm</td><td>Image 150&nbsp;mm after Lens · m = −0.50 · real, inverted</td></tr>
          <tr><td>200&nbsp;mm (2f)</td><td>Image 200&nbsp;mm after Lens · m = −1.00 · real, inverted</td></tr>
          <tr><td>125&nbsp;mm</td><td>Image 500&nbsp;mm after Lens · m = −4.00 · real, inverted</td></tr>
          <tr><td>100&nbsp;mm (f)</td><td>Image at infinity after Lens (collimated)</td></tr>
          <tr><td>60&nbsp;mm</td><td>Image 150&nbsp;mm before Lens · m = 2.50 · virtual, upright</td></tr>
        </tbody>
      </table></div>
      <p>Change the focal length instead and the same readout follows. The
      <a href="../../calculators/imaging/">Imaging with lenses</a> calculator
      plots the image distance and the magnification against the object
      distance, for this thin lens and for a real, thick one.</p>`,
    limitations: `<p>The lens is an ideal thin lens: it sends every ray from
      one point to exactly one point, whatever the ray's height on the lens or its
      colour. A real singlet does not: rays through its edge focus closer than rays
      near its centre, and blue focuses closer than red. The
      <a href="../spherical-aberration-ideal-lens-vs-spherical-singlet/">spherical
      aberration</a> and <a href="../singlet-vs-achromat-axial-colour/">axial
      colour</a> examples show both with real glass.</p>
      <p>The image the Object draws, and its readout, come from a paraxial
      construction through the lens, not from the drawn rays. With an ideal lens the
      two agree. Nothing is diffractive: the image has no resolution limit, and the
      screen records no brightness.</p>`,
    citations: [
      { label: 'Wikipedia — Lens (the thin-lens formula, magnification, real and virtual images)', url: 'https://en.wikipedia.org/wiki/Lens' },
    ],
    resources: [],
    related: ['objarrow', 'lens', 'ruler', 'thicklens', 'camera'],
  },

  {
    match: 'Beam expanders — Keplerian and Galilean',
    title: 'Beam expanders: Keplerian and Galilean',
    tagline: 'Two ways to make a 4 mm laser beam 12 mm wide with two lenses: one focuses the beam between its lenses and is 200 mm long, the other never focuses it and is half that length.',
    html: `
      <p>Two lenses that share a focal point turn a parallel beam into a parallel
      beam of another width. The first lens sends the beam towards (or away from)
      the common focal point; the second, one focal length from that point, makes
      it parallel again. Similar triangles on either side of the focal point give
      the ratio of the widths: f₂/f₁. This is a telescope used backwards: a
      telescope's magnification is the focal length of its objective divided by
      that of its eyepiece${cite(1)}, and a beam sent in through the eyepiece
      comes out wider by the same factor.</p>
      <p>The two classical telescopes give the two classical expanders. Kepler's,
      of 1611, has two converging lenses${cite(1)}: the beam comes to a real
      focus between them, and the lenses are f₁ + f₂ apart. Galileo's, of 1610,
      has a diverging lens and a converging one, and no focus in
      between${cite(1)}: the diverging lens has a negative focal length, so the
      same sum, f₁ + f₂, is now a difference and the pair is shorter.</p>
      <p>The focus is what decides between them. A Galilean expander never
      focuses a collimated beam to a point, so it avoids the effects of high
      power density, such as dielectric breakdown, that a focusing design can meet
      with a powerful laser${cite(2)}. A Keplerian expander
      offers the focus itself: a pinhole placed there cleans the beam, as in the
      <a href="../pinhole-spatial-filter/">pinhole spatial filter</a>.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Two 633&nbsp;nm lasers each send a 4&nbsp;mm beam into a pair of thin
      lenses. The upper pair is Keplerian: f₁&nbsp;=&nbsp;50&nbsp;mm and
      f₂&nbsp;=&nbsp;150&nbsp;mm, 200&nbsp;mm apart, with the focus drawn 50&nbsp;mm
      after the first lens. The lower pair is Galilean:
      a <a href="../../wiki/lensc/">concave lens</a> of f₁&nbsp;=&nbsp;−50&nbsp;mm
      and the same f₂, 100&nbsp;mm apart. Both widen the beam by 150/50 = 3.</p>
      <p>Each beam ends on a <a href="../../wiki/wavefrontdetector/">wavefront
      detector</a>, whose screen reads COLLIMATED, divergence 0.00°. Select a
      detector and its inspector gives the width of the beam on it: a spot span
      of 12.0&nbsp;mm, for both.</p>
      <p>Things to try. Move the second lens of either pair 10&nbsp;mm further
      from the first: the screen reads CONVERGING, 0.31°. Move it to 10&nbsp;mm
      closer than where it started instead, and the screen reads DIVERGING by
      the same angle. This is how a beam expander is focused on the bench. Put
      the lens back where it started. Then, in the upper pair, set f₁ to
      25&nbsp;mm and bring the second lens 25&nbsp;mm closer, so that the lenses
      are again f₁ + f₂ apart, now 175&nbsp;mm: the beam leaves collimated and
      24&nbsp;mm wide, six times its width.</p>
      <p>The second panel of the
      <a href="../../calculators/imaging/">Imaging with lenses</a> calculator
      works out the same pairs, thin and with real, thick lenses, and what they
      do to an object at a finite distance.</p>`,
    limitations: `<p>The lenses are ideal thin lenses, so both expanders are
      free of aberrations at any beam width, and the two designs differ only in
      length and in the focus. With real singlets they differ in aberrations too,
      and the best orientation of each lens matters; neither is shown here.</p>
      <p>The beam is a bundle of 25 parallel rays with sharp edges. There is no
      Gaussian profile, so the beam does not spread by diffraction after the
      expander, and no account of how expansion lowers a real beam's divergence.
      The focus of the Keplerian pair is a point with no size: nothing is computed
      about the intensity there.</p>`,
    citations: [
      { label: 'Wikipedia — Refracting telescope (the Galilean and Keplerian designs, magnification)', url: 'https://en.wikipedia.org/wiki/Refracting_telescope' },
      { label: 'Wikipedia — Beam expander', url: 'https://en.wikipedia.org/wiki/Beam_expander' },
    ],
    resources: [],
    related: ['lens', 'lensc', 'telescope', 'wavefrontdetector', 'ruler', 'cwlaser'],
  },

  {
    match: 'Total internal reflection — right angle prism',
    title: 'Total internal reflection in a right-angle prism',
    tagline: 'Light inside glass that meets a face at 45° cannot leave: a right-angle prism turns a beam by 90° with one such reflection, and sends it back with two.',
    html: `
      <p>Light passing from glass to air bends away from the normal of the
      surface. As the angle of incidence inside the glass grows, the refracted
      ray leans further over, until at the critical angle, arcsin(1/n) for glass
      of index n in air, it runs along the surface. Beyond that angle there is
      no refracted ray: the light is completely reflected back into the
      glass${cite(1)}.</p>
      <p>For common optical glass the critical angle is close to 42°, just under
      45°, and that makes a prism with angles of 45°, 90° and 45° a mirror with no
      coating. A beam entering one of the short faces meets the long face at 45°
      and is turned by 90°. A beam entering the long face is reflected by both
      short faces in turn and leaves through the long face again, turned by
      180° and shifted sideways: the Porro prism, named after Ignazio Porro, and
      used in pairs to turn the image upright in binoculars${cite(1, 2)}.</p>
      <p>The reflection is total, but the light is not confined to the glass. An
      evanescent wave runs along the outside of the face, its amplitude falling
      off exponentially with distance; a second piece of glass brought close
      enough picks it up, and the reflection is no longer total (frustrated total
      internal reflection)${cite(1)}. The reflection also shifts the phase of the
      two polarizations by different amounts, which the Fresnel rhomb uses to do the work of
      a quarter-wave plate${cite(1)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Both prisms are drawn with <a href="../../wiki/freeglass/">Freeform
      glass</a>, a polygon of N-BK7 with short faces of 25.4&nbsp;mm. (The
      <a href="../../wiki/prism/">Prism</a> element is an isosceles prism whose
      apex angle stops at 80°.) At 633&nbsp;nm the glass catalogue gives
      n&nbsp;=&nbsp;1.515, so the critical angle is 41.3°.</p>
      <p>In the upper setup the beam enters a short face head-on, meets the long
      face at 45° and leaves through the other short face, turned by 90°. In the
      lower one it enters the long face, 9&nbsp;mm above the middle, is reflected
      by both short faces and returns parallel to itself, 18&nbsp;mm lower.</p>
      <p>Each power meter reads 922&nbsp;µW of the laser's 1&nbsp;mW. None of
      the loss is at the reflections. Freeform glass has a setting for the
      transmission of each face a ray crosses, here 96%, the value for uncoated
      glass of this index met head-on (the reflected part is ((n−1)/(n+1))²,
      4.2%). Each beam crosses two faces: 0.96² = 0.9216.</p>
      <p>Things to try. Set the per-surface transmission of a prism to 100%: its
      meter reads 1.00&nbsp;mW, all of the light. Select the upper prism, choose
      <em>Constant index</em> as its glass model and lower the index: at 1.42
      the critical angle is 44.8° and the beam is still reflected; at 1.41 it
      is 45.2°, more than the 45° at which the beam arrives, and the beam leaves
      through the long face instead. The limit is n&nbsp;=&nbsp;1/sin&nbsp;45° =
      1.414. Turn the lower prism by up to 5.5° either way: the beam still comes
      back parallel to the way it went in, which is what makes two mirrors at 90°
      a retroreflector in their plane. Past 5.6° one of the two reflections
      falls below the critical angle and the light leaves the prism there.</p>`,
    limitations: `<p>Below the critical angle the tracer sends all of the
      light through the face, less the per-surface setting. Real glass reflects a
      part that depends on the angle and on the polarization, and that part rises
      steeply to 100% as the critical angle is approached; here the change at the
      critical angle is a step. The faces the beam enters and leaves by keep their
      set transmission at any angle, with no Fresnel calculation.</p>
      <p>There is no evanescent wave, so a second prism brought up to the
      reflecting face does not frustrate the reflection, however close. The
      reflection changes the polarization as an ideal mirror does, keeping p and
      s and swapping the two diagonals, but the phase shift total internal
      reflection adds between the two polarizations is not applied, so a Fresnel
      rhomb drawn this way leaves linear light linear.</p>`,
    citations: [
      { label: 'Wikipedia — Total internal reflection', url: 'https://en.wikipedia.org/wiki/Total_internal_reflection' },
      { label: 'Wikipedia — Porro prism', url: 'https://en.wikipedia.org/wiki/Porro_prism' },
    ],
    resources: [],
    related: ['freeglass', 'prism', 'retroreflector', 'powermeter', 'cwlaser'],
  },

  {
    match: 'Law of Malus — polarizers and a half wave plate',
    title: 'The law of Malus',
    tagline: 'A polarizer passes cos² θ of light polarized at an angle θ to its axis: half of an unpolarized beam, nothing through crossed polarizers, and everything again once a half-wave plate turns the polarization between them.',
    html: `
      <p>An ideal linear polarizer transmits the part of the light whose electric
      field lies along its axis. For light already linearly polarized at an angle
      θ to that axis, the transmitted intensity is I = I₀&nbsp;cos²&nbsp;θ, the
      law named after Étienne-Louis Malus${cite(1)}. Unpolarized light is an
      even mixture of all directions, and the average of cos²&nbsp;θ over all
      angles is one half: an ideal polarizer passes half of it${cite(1)}.</p>
      <p>Two polarizers in a row make the law visible. The first sets the
      polarization; the second, usually called the analyzer, passes cos²&nbsp;θ
      of what the first let through, θ now being the angle between the two axes.
      With the axes at right angles the polarizers are crossed and no light
      passes${cite(1)}.</p>
      <p>A half-wave plate between them changes that. It turns linear
      polarization by twice the angle between the polarization and the plate's
      fast axis${cite(2)}, and absorbs nothing. With its axis at 45° it turns the
      polarization by 90°, onto the axis of the crossed analyzer, and all the
      light passes. A wave plate turned in front of a fixed polarizer is the
      usual way to set the power of a polarized laser beam without touching the
      laser.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>In the upper setup a red <a href="../../wiki/ledsource/">LED</a>, 1&nbsp;mW
      and unpolarized, passes a <a href="../../wiki/polarizer/">polarizer</a> at 0°
      and an analyzer at 30°. The power meter reads 375&nbsp;µW: half of the
      light after the first polarizer, and cos²&nbsp;30° = 0.75 of that after
      the second. Its inspector gives the polarization, linear at 30°.</p>
      <p>Things to try. Turn the analyzer (its <em>Axis angle</em>):</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Analyzer</th><th>Power meter</th></tr></thead>
        <tbody>
          <tr><td>0°</td><td>500&nbsp;µW</td></tr>
          <tr><td>30°</td><td>375&nbsp;µW</td></tr>
          <tr><td>45°</td><td>250&nbsp;µW</td></tr>
          <tr><td>60°</td><td>125&nbsp;µW</td></tr>
          <tr><td>90°</td><td>no light</td></tr>
        </tbody>
      </table></div>
      <p>In the lower setup a laser polarized at 0° passes a polarizer at 0°, a
      <a href="../../wiki/hwp/">half-wave plate</a> and an analyzer at 90°. The
      plate's fast axis is at 45°, and the power meter reads the laser's full
      1.00&nbsp;mW, polarized at 90°. Turn the plate: at 0° the meter is dark,
      at 22.5° it reads 500&nbsp;µW, at 30°, 750&nbsp;µW. The transmitted
      fraction is sin²&nbsp;2a for a fast axis at an angle a, because the
      polarization is turned by 2a and the analyzer is at 90°.</p>`,
    limitations: `<p>The polarizers are ideal: they pass all of the light
      polarized along their axis and none of the other. A real polarizer loses a
      little of the first and leaks a little of the second, so crossed polarizers
      are never completely dark. The half-wave plate is a half wave at every
      wavelength; a real plate is made for one wavelength range, and away from it
      the light leaves elliptically polarized.</p>
      <p>The polarization is carried as a Stokes vector, which holds for these
      elements met head-on. A mirror placed in the beam would act as an ideal
      mirror: p and s light come back as they went in, and the two diagonals
      swap.</p>`,
    citations: [
      { label: 'Wikipedia — Polarizer (Malus’s law and its use)', url: 'https://en.wikipedia.org/wiki/Polarizer' },
      { label: 'Wikipedia — Waveplate (half-wave plate)', url: 'https://en.wikipedia.org/wiki/Waveplate' },
    ],
    resources: [],
    related: ['polarizer', 'hwp', 'qwp', 'pbs', 'polarimeter', 'powermeter', 'ledsource'],
  },
  {
    match: 'Handedness after a mirror',
    title: 'Handedness after a mirror',
    tagline: 'A mirror reverses the handedness of circular light and swaps the two diagonals, while p and s light come back as they went in: two mirrors give the state back, one does not.',
    html: `
      <p>Circular light is right-handed when its field turns clockwise as seen
      by someone looking towards the source, and left-handed when it turns the
      other way${cite(1)}. A quarter-wave plate makes it from linear light at
      45° to the plate's fast axis${cite(2)}: in that convention, linear light
      along 0° through a plate whose fast axis is at 45° comes out right
      circular.</p>
      <p>A mirror reverses the handedness${cite(1)}. The reason is a matter of
      directions. Of the two directions across the ray, the one perpendicular
      to the plane of incidence, s, is the same before and after the
      reflection; the one in the plane, p, turns over with the ray. The field
      still turns the same way in space, but the light now travels the other
      way, and seen looking towards its new source the rotation runs
      backwards. A second mirror reverses it again.</p>
      <p>The same happens to linear light at any angle other than along p or s.
      Light polarized at +45° leaves the mirror at −45°, which is 135°: the
      mirror image. An analyzer at 45° that would pass all of it before the mirror
      passes none of it after. Light along p or along s is its own mirror
      image and leaves unchanged.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>In the upper setup a laser polarized at 0° passes a
      <a href="../../wiki/qwp/">quarter-wave plate</a> with its fast axis at
      45°, then two <a href="../../wiki/mirror/">mirrors</a>. Three beam probes
      show the polarization on the way: right circular after the plate, left
      circular after the first mirror, right circular after the second. The
      <a href="../../wiki/polarimeter/">polarimeter</a> at the end reads right
      circular, with s₃ = +1: its screen puts the state at the north pole of
      the Poincaré sphere.</p>
      <p>In the lower setup a laser polarized at 45° meets one mirror. The probe
      after it reads linear 135°, and the power meter behind an
      <a href="../../wiki/polarizer/">analyzer</a> at 45° reads nothing.</p>
      <p>Things to try, each a single change from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Change</th><th>Reading</th></tr></thead>
        <tbody>
          <tr><td>Fast axis of the plate at 135°</td><td>left, right, left circular; the polarimeter reads s₃ = −1, the south pole</td></tr>
          <tr><td>Analyzer at 135°</td><td>the power meter reads 1.00&nbsp;mW</td></tr>
          <tr><td>Lower laser polarized at 0°</td><td>the probe reads linear 0° and the power meter 500&nbsp;µW</td></tr>
          <tr><td>Lower laser polarized at 90°</td><td>the probe reads linear 90° and the power meter 500&nbsp;µW</td></tr>
        </tbody>
      </table></div>
      <p>An element's axis angle is fixed to the element. Light crossing a plate
      or a polarizer in the other direction, after a mirror for instance, sees
      the same axis at the opposite angle in its own frame, and the inspector
      says which direction the angle refers to.</p>`,
    limitations: `<p>The mirrors are ideal: they add no phase between s and p.
      A real metal or dielectric mirror adds some, which turns linear light at
      45° slightly elliptical and circular light slightly elliptical, by an
      amount that depends on the coating and the angle of incidence. Every ray
      and mirror normal lies in the drawing plane, so s is out of the drawing at
      every mirror; a fold out of the plane, as in a periscope, is not
      drawn.</p>`,
    citations: [
      { label: 'Wikipedia — Circular polarization (handedness conventions)', url: 'https://en.wikipedia.org/wiki/Circular_polarization' },
      { label: 'Wikipedia — Waveplate (quarter-wave plate)', url: 'https://en.wikipedia.org/wiki/Waveplate' },
    ],
    resources: [],
    related: ['qwp', 'mirror', 'polarizer', 'polarimeter', 'probe', 'powermeter'],
  },

  {
    match: 'Brewster window',
    title: 'Brewster window',
    tagline: 'At Brewster’s angle a glass surface reflects none of the light polarized in the plane of incidence: a plate turned to that angle passes p light whole and takes part of s, and a pile of such plates polarizes unpolarized light.',
    html: `
      <p>Light meeting a glass surface is partly reflected, by an amount that
      depends on the angle and on the polarization. For light polarized in the
      plane of incidence, p, the reflection vanishes at one angle, Brewster’s
      angle, where tan θ<sub>B</sub> = n<sub>2</sub>/n<sub>1</sub>${cite(1, 3)}:
      56.3° from air into glass of index 1.5. Light polarized across that
      plane, s, is still partly reflected there.</p>
      <p>A plate of glass turned to Brewster’s angle therefore passes p light
      without loss at either face. Laser tubes are closed with such windows for
      that reason${cite(3)}. Unpolarized light loses part of its s half at
      every face, so a stack of plates at Brewster’s angle, a pile of plates,
      leaves it more and more polarized along p${cite(2, 4)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Each plate is <a href="../../wiki/freeglass/">freeform glass</a> of
      index 1.5 with its surfaces set to <em>Bare glass (Fresnel)</em>, so each
      face transmits s and p by the Fresnel equations at the angle the ray
      actually meets it. The plates are turned to 56.3°.</p>
      <p>In the first row a laser polarized at 0°, p in the drawing, passes one
      plate and the <a href="../../wiki/powermeter/">power meter</a> reads
      1.00&nbsp;mW: nothing is lost. In the second row the laser is polarized at
      90°, s, and the meter reads 726&nbsp;µW: each face reflects about 15 % of
      it. In the third row an unpolarized <a href="../../wiki/ledsource/">LED</a>
      passes four plates. The <a href="../../wiki/polarimeter/">polarimeter</a>
      reads 639&nbsp;µW, partly linear 0°, with a degree of polarization of 57 %:
      all of the p half arrives, and 28 % of the s half.</p>
      <p>Things to try, each a single change from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Change</th><th>Reading</th></tr></thead>
        <tbody>
          <tr><td>Both single plates turned to 30°</td><td>p 950&nbsp;µW, s 888&nbsp;µW: away from Brewster’s angle p is reflected too</td></tr>
          <tr><td>Both single plates set to Per-surface transmission</td><td>p and s both 960&nbsp;µW (98 % a face, the same for both)</td></tr>
          <tr><td>Two of the four plates removed</td><td>the polarimeter reads 764&nbsp;µW and a degree of polarization of 31 %</td></tr>
        </tbody>
      </table></div>`,
    limitations: `<p>Only the light that passes each face is followed: the part
      a face reflects is not drawn, and reflections between the faces of a plate
      (ghosts) and their interference are not modelled. The plates are lossless
      and uncoated, with one index at every wavelength.</p>`,
    citations: [
      { label: 'M. Born and E. Wolf, Principles of Optics, 7th ed. (Cambridge University Press, 1999), §1.5.2: the Fresnel formulae', url: 'https://doi.org/10.1017/CBO9781139644181' },
      { label: 'M. Lintz, J. Guéna, M.-A. Bouchiat and D. Chauvat, “Demonstration of an optical polarization magnifier with low birefringence,” Review of Scientific Instruments 76, 043102 (2005): a pile of uncoated plates at Brewster incidence passes p whole and attenuates s; interference inside the plates (free preprint: arXiv:physics/0410044)', url: 'https://doi.org/10.1063/1.1879292' },
      { label: 'Wikipedia — Brewster’s angle', url: 'https://en.wikipedia.org/wiki/Brewster%27s_angle' },
      { label: 'Wikipedia — Polarizer (Brewster-angle and pile-of-plates polarizers)', url: 'https://en.wikipedia.org/wiki/Polarizer' },
    ],
    resources: [],
    related: ['freeglass', 'glassrod', 'prism', 'powermeter', 'polarimeter', 'ledsource'],
  },

  {
    match: 'Fresnel rhomb as an achromatic quarter wave retarder',
    title: 'Fresnel rhomb as an achromatic quarter-wave retarder',
    tagline: 'Two total internal reflections inside a glass rhomb shift the phase of s against p by a quarter wave, nearly the same from blue to infrared, so linear light at 45° leaves circular.',
    html: `
      <p>Total internal reflection returns all of the light, but not with the
      same phase for the two polarizations: s and p come back shifted against
      each other by an amount that depends on the angle of incidence and on the
      index of the glass${cite(1, 2, 3)}. Fresnel found that two such reflections at
      the right angle add up to a quarter wave, and built a rhomb of glass that
      makes circular light from linear light at 45°${cite(5)}.</p>
      <p>A waveplate gets its quarter wave from a thickness of birefringent
      crystal, which is exactly a quarter wave only at its design wavelength.
      The rhomb gets it from the index of glass, which changes little across
      the visible and near infrared, so the rhomb is nearly
      achromatic${cite(2)}. (The app’s own quarter-wave plate is ideal: a
      quarter wave at every wavelength.)</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Each rhomb is <a href="../../wiki/freeglass/">freeform glass</a> of
      N-BK7, a parallelogram with an acute angle of 54.6°. The beam enters and
      leaves through its end faces at normal incidence and is totally reflected
      twice in between, at 54.6°.</p>
      <p>With its surfaces set to <em>Bare glass (Fresnel)</em>, each reflection
      shifts s against p by 45.8° at 450&nbsp;nm and by 44.8° at 1064&nbsp;nm.
      Laser light polarized at 45° leaves left circular at both wavelengths: the
      <a href="../../wiki/polarimeter/">polarimeter</a> in the inspector reads
      S₃/S₀ = −1.00, and S₂/S₀ = −0.03 at 450&nbsp;nm and +0.01 at 1064&nbsp;nm,
      the small remainder of a retardance of 91.6° and 89.7° instead of 90°. The
      two end faces each reflect 4 % of the light, and the polarimeter reads
      915&nbsp;µW and 920&nbsp;µW.</p>
      <p>The third rhomb keeps the default <em>Per-surface transmission</em>.
      It reflects as an ideal mirror, with no phase between s and p, and the
      light leaves linear at 45°.</p>
      <p>Things to try, each a single change from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Change</th><th>Reading</th></tr></thead>
        <tbody>
          <tr><td>Blue laser polarized at 135°</td><td>right circular, S₃/S₀ = +1.00</td></tr>
          <tr><td>Blue laser polarized at 0° or 90°</td><td>linear 0° or 90°: p and s are each reflected without change</td></tr>
          <tr><td>Blue laser at 633&nbsp;nm</td><td>left circular, S₂/S₀ = −0.01</td></tr>
        </tbody>
      </table></div>`,
    limitations: `<p>The glass is lossless and uncoated. The end faces are
      met at normal incidence, where they change no polarization; the part of
      the light they reflect is not drawn. Every ray and face normal lies in the
      drawing plane, so s is out of the drawing at every face.</p>`,
    citations: [
      { label: 'M. Born and E. Wolf, Principles of Optics, 7th ed. (Cambridge University Press, 1999), §1.5.4, pp. 49–53: total reflection and the phase difference it puts between s and p', url: 'https://doi.org/10.1017/CBO9781139644181' },
      { label: 'D. Mawet et al., “Fresnel rhombs as achromatic phase shifters for infrared nulling interferometry,” Optics Express 15, 12850 (2007): the s–p phase shift of total internal reflection (eq. 2), and a rhomb’s achromaticity limited only by the dispersion of its glass (open access)', url: 'https://doi.org/10.1364/OE.15.012850' },
      { label: 'M. Mansuripur, OPTI 501, University of Arizona, solution to chapter 7 problem 22: the phase difference in closed form, its minimum, and the rhomb angles 50.23° and 53.25° for n = 1.5', url: 'https://wp.optics.arizona.edu/opti501/wp-content/uploads/sites/109/2022/05/Chapter-07-Problem-22.pdf' },
      { label: 'Wikipedia — Total internal reflection (phase shifts)', url: 'https://en.wikipedia.org/wiki/Total_internal_reflection' },
      { label: 'Wikipedia — Fresnel rhomb', url: 'https://en.wikipedia.org/wiki/Fresnel_rhomb' },
    ],
    resources: [],
    related: ['freeglass', 'prism', 'qwp', 'polarimeter'],
  },

  {
    match: 'Pinhole spatial filter',
    title: 'Pinhole spatial filter',
    tagline: 'A lens brings light travelling along its axis to one point and light at any other angle to another; a pinhole at the first point passes the beam and stops the rest.',
    html: `
      <p>A laser beam that has passed a few optics is rarely clean. Dust,
      scratches and stray reflections add light that travels in slightly
      different directions from the beam itself, and it shows as rings and
      speckle on the beam's profile. A spatial filter removes it, and is commonly
      used to clean up the output of lasers${cite(1)}.</p>
      <p>The filter rests on what a lens does to direction. A lens brings all
      rays parallel to its axis to one point, the focal point, and all rays
      parallel to each other at an angle θ to the axis to another point, a
      distance f&nbsp;tan&nbsp;θ to the side. In the focal plane, position stands
      for direction. In wave terms the lens forms there the Fourier transform of
      the beam: the centre of the pattern corresponds to a perfect, wide plane
      wave, and light further from the centre to finer structure across the
      beam${cite(1)}.</p>
      <p>A small aperture in that plane, the pinhole, passes only the central
      spot${cite(1)}. A second lens, one focal length behind the pinhole, makes
      the light parallel again, so the filter is also a beam expander, wider by
      the ratio of the two focal lengths. The size of the pinhole is a
      compromise, chosen from the focal length of the lens and the wavelength:
      too small a hole improves the beam further but costs power${cite(1)}.
      The beam that leaves has a smooth profile, which can be almost a perfect
      Gaussian${cite(1)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 633&nbsp;nm laser sends a 4&nbsp;mm beam of 10&nbsp;mW along the axis of
      two <a href="../../wiki/lens/">lenses</a>, f&nbsp;=&nbsp;50&nbsp;mm and
      f&nbsp;=&nbsp;100&nbsp;mm, placed 150&nbsp;mm apart. A second laser of
      1&nbsp;mW, at 6° to the axis and aimed at the centre of the first lens,
      stands for light that travels in another direction. In the focal plane of
      the first lens stands the pinhole: a <a href="../../wiki/slit/">Slit</a>
      with a gap of 0.5&nbsp;mm.</p>
      <p>The beam along the axis comes to a focus in the gap and goes through.
      The light at 6° comes to a focus 50&nbsp;mm × tan&nbsp;6° = 5.3&nbsp;mm to
      the side, on the plate, and stops there; the enlarged view shows both. The
      second lens makes the beam parallel again, now 8&nbsp;mm wide. The power
      meter reads 10.0&nbsp;mW: all of the beam, none of the other light.</p>
      <p>The 10&nbsp;mW laser is drawn as its Gaussian beam rather than as rays
      (<em>Draw the beam as</em>, in the laser's <em>Gaussian beam</em>
      section): a band of its 1/e² radius, which narrows to the waist in the gap
      and widens again to the second lens. The
      light at 6° is drawn as rays, as every source is unless set otherwise.</p>
      <p>Things to try. Open the gap to 11&nbsp;mm or more: the light at 6° gets
      through as well and the meter reads 11.0&nbsp;mW. Set the gap back to
      0.5&nbsp;mm and move the pinhole 0.3&nbsp;mm to the side: the meter goes
      dark, because the focus is now on the plate. Put the pinhole back on the
      axis and move it along the axis instead: up to 6&nbsp;mm from the focus
      nothing changes; at 10&nbsp;mm the beam is 0.8&nbsp;mm wide where it meets
      the 0.5&nbsp;mm gap and the meter reads 6.00&nbsp;mW. A spatial filter is
      aligned by exactly these three movements.</p>`,
    limitations: `<p>This is a top view, in two dimensions: the pinhole is a
      slit, a gap in a line, and it filters directions within the plane of the
      drawing only.</p>
      <p>The setup shows the geometry of a spatial filter, not its effect on a
      beam profile. A traced beam is a bundle of rays that meet in a point with no
      size, so any gap passes it completely, and the 0.5&nbsp;mm gap, the smallest
      the Slit offers, is far wider than a real pinhole. A real focus has a size
      set by diffraction, and the pinhole is chosen a little larger than it. The
      tracer follows the laser's Gaussian beam beside the rays: a beam probe set
      to <em>Gaussian beam size</em> in the gap reads a waist of 5.04&nbsp;µm,
      about 10&nbsp;µm across at 1/e², fifty times narrower than the gap; the
      band drawn for the laser narrows to that waist, too small to see at this
      scale. Light
      scattered at small angles lands within that spot's surroundings, close to the
      axis; here the unwanted light is one beam at one large angle, chosen so that
      the drawing shows it. The smooth, nearly Gaussian profile a real filter
      produces, and the power it costs, are not computed.</p>`,
    citations: [
      { label: 'Wikipedia — Spatial filter', url: 'https://en.wikipedia.org/wiki/Spatial_filter' },
    ],
    resources: [],
    related: ['slit', 'lens', 'zoom', 'powermeter', 'cwlaser', 'telescope'],
  },

  {
    match: 'Spatial filtering in the Fourier plane — 4f system',
    title: 'Spatial filtering in the Fourier plane',
    tagline: 'Two lenses, four focal lengths: a grating placed in front is split into its diffraction orders, each focused at its own point between the lenses, where a mask decides which of them reach the image.',
    html: `
      <p>A fine pattern lit by a laser beam sends light into several directions:
      a grating of period d sends it into the orders m = 0, ±1, ±2…, at angles
      given by sin&nbsp;θ = mλ/d. The finer the pattern, the larger the angles.
      Each order is one spatial frequency of the pattern, m/d lines per
      millimetre.</p>
      <p>A lens one focal length behind the pattern brings each direction to its
      own point in its back focal plane, where the field is the Fourier transform
      of the field in the front focal plane${cite(1)}. A second lens, placed so
      that the two share that plane, puts the light together again in its own
      back focal plane, as an inverted image of the pattern. Input, first lens,
      Fourier plane, second lens and output are each one focal length apart: the
      4f arrangement${cite(1)}.</p>
      <p>The plane between the lenses is where the image can be edited. A mask
      there acts on the spatial frequencies one by one. An opening that passes
      only the centre removes the high frequencies, and the image loses its fine
      detail: it is blurred${cite(1)}. The
      <a href="../pinhole-spatial-filter/">pinhole spatial filter</a> is the
      extreme case, where the mask keeps the centre alone.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 633&nbsp;nm laser, 5&nbsp;mW in a 4&nbsp;mm beam, lights a
      <a href="../../wiki/grating/">transmission grating</a> of 50 lines per
      millimetre, set to send the orders −2 to +2. The first orders leave at
      1.81° and the second at 3.63°. Two <a href="../../wiki/lens/">lenses</a> of
      f&nbsp;=&nbsp;100&nbsp;mm follow: the first 100&nbsp;mm after the grating, the
      second 300&nbsp;mm after it, and the output plane lies at 400&nbsp;mm.</p>
      <p>In the Fourier plane, 200&nbsp;mm after the grating, the five orders come
      to five points: on the axis, 3.17&nbsp;mm either side of it, and
      6.34&nbsp;mm either side (f&nbsp;tan&nbsp;θ; the enlarged view shows them).
      The mask there is a <a href="../../wiki/slit/">Slit</a> with an 8&nbsp;mm
      gap. It passes the orders 0 and ±1 and stops ±2. Behind the second lens the
      three remaining beams cross again in the output plane, on a power meter that
      reads 3.00&nbsp;mW.</p>
      <p>Things to try. Narrow the mask to 6&nbsp;mm or less: only the zero order
      passes and the meter reads 1.00&nbsp;mW. Open it to 13&nbsp;mm or more: all
      five pass, 5.00&nbsp;mW. Set the mask back to 8&nbsp;mm and the grating to
      100 lines per millimetre: its first orders now land where the second ones
      did, 6.34&nbsp;mm out, and the mask stops them: 1.00&nbsp;mW. A pattern
      twice as fine needs an opening twice as wide to reach the image.</p>
      <p>The <a href="../../calculators/imaging/">Imaging with lenses</a>
      calculator treats the same pair of lenses as a 4f relay: where the Fourier
      plane lies and where the image forms, for thin lenses and for real ones.</p>`,
    limitations: `<p>The tracer follows rays, so it shows which orders
      pass the mask and how much power they carry, and nothing more. It does not
      compute the image: the pattern of lines that the orders rebuild by
      interference where they cross, and how that pattern changes when orders are
      removed (with the zero order alone, uniform light with no lines at all). The
      power meter in the output plane adds the power of the beams.</p>
      <p>The grating sends the same power into each order it is set to trace, a
      fifth each here. A real grating's orders are unequal, and their strengths are
      what encodes the shape of its lines. The mask is a slit, so it can pass a
      band around the axis but not block the centre alone; and, as everywhere in
      this top view, only spatial frequencies in the plane of the drawing
      exist.</p>`,
    citations: [
      { label: 'Wikipedia — Fourier optics (the Fourier-transforming property of a lens; the 4F correlator)', url: 'https://en.wikipedia.org/wiki/Fourier_optics' },
    ],
    resources: [],
    related: ['grating', 'lens', 'slit', 'zoom', 'telescope', 'powermeter'],
  },

  {
    match: 'Coupling a laser into a single mode fiber',
    title: 'Coupling a laser into a single-mode fibre',
    tagline: 'Two mirrors put the beam on the axis of a lens, and the lens focuses it on the end of the fibre: the layout of every fibre launch, with the one condition a ray model can check, the acceptance angle.',
    html: `
      <p>A single-mode fibre guides light in one spatial mode, a spot a few
      micrometres across. To launch a free-space beam into it, the beam has to be
      focused on the end of the fibre with a profile similar to that mode and
      with flat wavefronts${cite(1)}. The core is typically only a couple of
      microns in diameter and has to be hit, which asks for mechanics of
      sub-micron precision${cite(1)}.</p>
      <p>The layout is nearly always the same. Two mirrors steer the beam so that
      it arrives along the axis of a lens, and the lens focuses it on the fibre's
      end face. The end of the fibre sits on translation stages that set its
      position across the beam, with further controls for its
      angle${cite(1)}. The focal length of the lens is chosen so that the
      focused spot has the size of the fibre's mode.</p>
      <p>One part of this can be said with rays alone. A fibre accepts light only
      within a cone around its axis, of half-angle arcsin(NA), where NA is its
      numerical aperture. A beam of radius r focused by a lens of focal length f
      converges at a half-angle of arctan(r/f). If that is larger than the
      acceptance angle, the outer part of the beam cannot be guided, whatever the
      alignment.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 633&nbsp;nm laser, 1&nbsp;mW in a 2&nbsp;mm beam, is folded by two
      <a href="../../wiki/mirror/">mirrors</a> onto the axis of a
      <a href="../../wiki/lens/">lens</a> of f&nbsp;=&nbsp;11&nbsp;mm. The end of
      a <a href="../../wiki/fiber/">fiber</a> stands in its focal plane. The
      fibre's input NA is 0.12, an acceptance half-angle of 6.9°; the beam
      converges at arctan(1/11) = 5.2°. The fibre is set to no loss and emits
      from its far end into the same NA, onto a power meter.</p>
      <p>The laser is drawn as its Gaussian beam (<em>Draw the beam as</em>, in
      its <em>Gaussian beam</em> section): a band of its 1/e² radius that folds
      along each mirror and narrows to the waist at the end face. Past the
      fibre the light is drawn as rays, because this fibre has no mode set and
      relaunches no Gaussian beam.</p>
      <p>The meter reads 1.00&nbsp;mW. What that number means matters: the tracer
      couples every ray that lands on the end face of the fibre's connector
      within the acceptance angle, and here all 25 rays of the beam do. It is the
      condition on the angle, and nothing else.</p>
      <p>Things to try, each of which the acceptance angle explains. Each one
      starts from the setup as it opens, so undo a change before making the
      next:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>One change to the setup as it opens</th><th>What happens</th><th>Power meter</th></tr></thead>
        <tbody>
          <tr><td>Lens to f&nbsp;=&nbsp;4&nbsp;mm</td><td>The beam converges at 14°; the outer rays are refused</td><td>440&nbsp;µW</td></tr>
          <tr><td>Laser's beam widened to 4&nbsp;mm</td><td>It converges at 10.3°</td><td>600&nbsp;µW</td></tr>
          <tr><td>Fibre's input NA lowered to 0.08</td><td>The acceptance half-angle falls to 4.6°, below the beam's 5.2°</td><td>840&nbsp;µW</td></tr>
          <tr><td>Mirror 2 turned by 0.5°</td><td>The beam crosses the lens 2&nbsp;mm off its centre and the cone arrives tilted</td><td>240&nbsp;µW</td></tr>
          <tr><td>Mirror 2 turned by 1°</td><td>The cone arrives outside the acceptance angle</td><td>no light</td></tr>
        </tbody>
      </table></div>
      <p>The readings move in steps of 40&nbsp;µW, one ray of the 25. Two
      changes together do not simply add: with the beam at 4&nbsp;mm and the
      input NA at 0.08, the meter reads 440&nbsp;µW.</p>
      <p>The enlarged view shows the cone meeting the end face, and prints the
      waist of the laser's Gaussian beam as the tracer propagates it through
      the lens: 2.21&nbsp;µm, lying 1.6&nbsp;µm beyond the end face. The laser's
      1&nbsp;mm beam has its waist at the output, 348&nbsp;mm before the lens, so the
      focus falls a little past the focal point. The ideal Gaussian of the
      rays' cone, λ/(π·NA) for its NA of 0.09, would say 2.23&nbsp;µm. The power
      meter uses neither number. Whether the waist matches the fibre's mode is
      the question the
      <a href="../../calculators/fiber-coupling/">Free space to fiber
      coupling</a> calculator answers, with the efficiency lost to a mismatch in
      size, an offset, a tilt or a defocus.</p>`,
    limitations: `<p>The reading is not a coupling efficiency. The fibre
      here has no core and no mode: its entrance is the whole end face of the
      connector, 10&nbsp;mm wide in the drawing, and any ray that meets it within
      the acceptance angle is coupled in full. A focus that misses the centre of
      the face by a tenth of a millimetre, or lies a few millimetres in front of
      it, still reads 1.00&nbsp;mW here; a real single-mode fibre, whose core is
      micrometres across, would be dark. Pull the fibre's end 3&nbsp;mm back from
      the focus and the reading does not change.</p>
      <p>So the setup shows where the focus lies and at what angles the light
      arrives, and counts the rays inside the cone. The overlap of the focused
      beam with the fibre's mode, which sets the efficiency of a real launch and
      its tolerance to position, angle and focus, is not computed on the canvas,
      nor are the reflection at the end face or the aberrations of a real
      lens.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Fiber Launch Systems', url: 'https://www.rp-photonics.com/fiber_launch_systems.html' },
    ],
    resources: [],
    related: ['mirror', 'lens', 'zoom', 'powermeter', 'cwlaser', 'asphericlens'],
  },

  {
    match: 'Scan lens and tube lens — galvo to back pupil',
    title: 'Scan lens and tube lens: the galvo relayed to the back pupil',
    tagline: 'Two lenses image a scanning mirror onto the back pupil of an objective, so that turning the mirror tilts the beam in the pupil without moving it, and the focus sweeps across the sample.',
    html: `
      <p>A laser-scanning microscope moves a focused spot across the sample by
      changing the angle at which the beam enters the objective. An objective
      turns angle into position: a parallel beam entering at an angle θ is
      focused f&nbsp;tan&nbsp;θ from the axis, f being the objective's focal
      length. But the beam must still pass through the objective's back pupil at
      every angle. If it simply swung from a mirror some distance away it would
      slide across the pupil and be cut off at the ends of the scan.</p>
      <p>The answer is to image the mirror onto the pupil. The scan mirror turns
      about an axis in the focal plane of a first lens, the scan lens. Together
      with the tube lens it forms an afocal telescope that projects an enlarged
      image of the beam at the mirror onto the back pupil of the objective, so
      that the beam only pivots within the pupil, without any lateral shift,
      while the focus moves across the sample${cite(1)}.</p>
      <p>The same two lenses set two other things. They widen the beam by the
      ratio of their focal lengths, and that ratio is chosen so that the beam
      roughly fills the pupil, which is what gives the objective its numerical
      aperture${cite(1)}. And they reduce the scan angle by the same ratio: a
      telescope that magnifies the beam demagnifies its angles.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 488&nbsp;nm laser with a 1.8&nbsp;mm beam meets a
      <a href="../../wiki/galvo/">galvo mirror</a> that swings ±2° about its
      resting angle. A scan lens of f&nbsp;=&nbsp;50&nbsp;mm stands 50&nbsp;mm
      after the mirror and a tube lens of f&nbsp;=&nbsp;200&nbsp;mm a further
      250&nbsp;mm on: the two share a focal point, where the beam comes to a
      focus (the intermediate image). The <a href="../../wiki/objective/">objective</a>,
      f&nbsp;=&nbsp;10&nbsp;mm and NA&nbsp;0.4, has its back pupil 200&nbsp;mm
      after the tube lens, where the image of the mirror lies.</p>
      <p>The lenses widen the beam four times, to 7.2&nbsp;mm in a pupil of
      8&nbsp;mm. A turn of the mirror by 2° turns the beam by 4°, which the
      lenses reduce to 1° at the pupil, and the focus moves 10&nbsp;mm ×
      tan&nbsp;1° = 0.17&nbsp;mm. The enlarged view, 1&nbsp;mm across, shows the
      focus sweeping along the sample plane as the scan plays (500&nbsp;Hz,
      slowed down by the canvas's time scale). Select the objective at any
      moment of the scan: its inspector reports the back pupil 90% to 95%
      filled, <em>all through</em>.</p>
      <p>Things to try. Set the mirror's scan waveform to <em>Static</em> and
      its centre angle to 2°: the beam stays tilted, the focus stays at the
      end of its sweep, and the objective still reports <em>all through</em>.
      Now move the objective 50&nbsp;mm closer to the tube lens. The pupil is no
      longer where the mirror is imaged: the tilted beam has slid 0.9&nbsp;mm
      across it, and the inspector reports it <em>overfilled, about 80%
      through</em>. Set the angle back to 0° and all of the beam passes again:
      only the ends of a scan are cut, which in an image shows as dark
      edges.</p>`,
    limitations: `<p>The scan lens and the tube lens are ideal thin lenses,
      and the objective is a single ideal plane with a stop at its back focal
      plane. Real scan and tube lenses are corrected, multi-element designs: the article
      cited above compares the aberrations of achromats and of more elaborate
      designs used as scan lenses. None of those aberrations exist in this setup,
      and the focus is as sharp at the edge of the scan as on the axis.</p>
      <p>The scan is in the plane of the drawing only. A microscope scans in two
      directions, with a second mirror that cannot sit in the same place as the
      first; the ways around that (a second relay, or two mirrors close together)
      are not drawn. The waist printed in the enlarged view is the size an ideal
      Gaussian beam with this cone would have, and the sample is a plain
      block: no fluorescence is produced.</p>`,
    citations: [
      { label: 'A. Negrean and H. D. Mansvelder, “Optimal lens design and use in laser-scanning microscopy,” Biomedical Optics Express 5, 1588 (2014)', url: 'https://doi.org/10.1364/BOE.5.001588' },
    ],
    resources: [],
    related: ['galvo', 'lens', 'objective', 'zoom', 'telescope', 'polygonscanner'],
  },

  {
    match: 'Czerny–Turner monochromator',
    title: 'Czerny–Turner monochromator',
    tagline: 'A slit, two concave mirrors and a grating: the lines of a mercury lamp are spread across the plane of the exit slit, and turning the grating brings them through it one at a time.',
    html: `
      <p>The classical grating monochromator is the Czerny–Turner
      design${cite(1)}. Light is focused on an entrance slit and diverges behind
      it. A concave mirror, with the slit at its focus, makes the light parallel
      and sends it to a diffraction grating, which turns each wavelength by a
      slightly different angle. A second concave mirror turns those directions
      into positions: it forms an image of the entrance slit in each wavelength,
      side by side in the plane of the exit slit, so that only a narrow range of
      wavelengths gets through${cite(1, 2)}.</p>
      <p>The grating stands on a rotation stage, and its angle sets the
      wavelength at the centre of the pass band${cite(1)}. With the mirrors and
      slits fixed, the directions to and from the grating are fixed too, at an
      angle 2K to each other, and the grating equation becomes
      mλ/d = 2&nbsp;sin&nbsp;φ&nbsp;cos&nbsp;K for a grating of period d turned by
      φ from the position in which it would act as a plain mirror. The
      wavelength does not follow the angle linearly, which instruments correct in
      software${cite(1)}.</p>
      <p>The width of the band that passes depends on the widths of the slits and
      on the dispersion, the range of wavelengths per unit of slit
      width${cite(2)}. A narrower band improves the resolution and lowers the
      signal-to-noise ratio${cite(2)}. With a detector behind the exit slit and a motor on the
      grating, this is the scanning monochromator described on the
      <a href="../../wiki/spectrometer/">spectrometer</a> page; with a detector
      array in place of the exit slit, the same optics make a spectrograph.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A mercury lamp (a <a href="../../wiki/pointsource/">Point source</a> set
      to a gas discharge lamp) is imaged by a small lens onto an entrance slit of
      0.5&nbsp;mm. Two <a href="../../wiki/cmirror/">concave mirrors</a> of
      f&nbsp;=&nbsp;200&nbsp;mm, each turning the light by 16°, stand 198&nbsp;mm
      from the slits and 190&nbsp;mm from a reflection
      <a href="../../wiki/grating/">grating</a> of 600 lines per millimetre, of
      which the first order is traced. The exit slit is 1&nbsp;mm wide. Grey
      walls stand for the housing: they absorb what the grating sends
      elsewhere.</p>
      <p>The lamp's light reaches the grating as one parallel beam and leaves it
      as one beam per line, each in its own direction and drawn in its own
      colour. As shipped the grating is turned to 189.81°, 9.81° from the mirror
      position, and the green line at 546.07&nbsp;nm passes the exit slit. The
      detector behind it is a <a href="../../wiki/spectrometer/">Spectrometer</a>
      element, used here only to show what arrives: its screen shows that one
      line, and its inspector a relative ray weight of 0.24, the share of the
      lamp's light the app gives that line. The violet and blue lines and the
      yellow pair end on the plate of the slit.</p>
      <p>Things to try: turn the grating (its rotation in the inspector) to bring
      another line through. With K&nbsp;=&nbsp;16° the equation above gives:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Line</th><th>Grating rotation</th></tr></thead>
        <tbody>
          <tr><td>365.0&nbsp;nm</td><td>186.54°</td></tr>
          <tr><td>404.7&nbsp;nm</td><td>187.26°</td></tr>
          <tr><td>435.8&nbsp;nm</td><td>187.82°</td></tr>
          <tr><td>546.1&nbsp;nm</td><td>189.81°</td></tr>
          <tr><td>577.0 and 579.1&nbsp;nm</td><td>190.40°</td></tr>
          <tr><td>1014.0&nbsp;nm</td><td>198.45°</td></tr>
        </tbody>
      </table></div>
      <p>Each line passes over a range of about 0.15° around its angle. The two
      yellow lines pass together: in the plane of the exit slit the spectrum is
      spread by about 8.4&nbsp;nm per millimetre (d&nbsp;cos&nbsp;β / f, with β the
      angle at which the light leaves the grating), so lines 2.1&nbsp;nm apart
      land 0.25&nbsp;mm apart, inside the 1&nbsp;mm slit. This instrument does not
      separate them; a longer focal length, a finer grating or a narrower slit
      would. Open the exit slit to 8&nbsp;mm with the grating at 189.81° and the
      yellow pair joins the green line: the detector shows both and reads
      0.44.</p>`,
    limitations: `<p>Only the focus in the plane of the drawing is shown. A
      spherical mirror used at an angle θ focuses the rays in the plane of the
      turn at (R/2)&nbsp;cos&nbsp;θ and the rays in the plane across it at
      (R/2)/cos&nbsp;θ: here 198.1&nbsp;mm and 202.0&nbsp;mm. The slits stand at
      the first, where the image of the entrance slit is sharp across its width;
      along the slit, out of the drawing, a real instrument's image is stretched
      by this astigmatism, and the slit's height does not exist here.</p>
      <p>The lamp is a point at the centre of the entrance slit, so the width of
      that slit plays no part in the width of the line images, as it does in a
      real instrument. The lines have no width of their own and the grating no
      resolving limit: what separates two lines here is the geometry of the rays
      and the exit slit alone. The grating sends all of each line into the one
      order traced, whatever the wavelength; a real grating's efficiency varies
      across the spectrum and some light goes to other orders, which a real
      housing has to absorb. The strengths of the lamp's lines are nominal, so the
      detector's readings compare lines only roughly.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Monochromators', url: 'https://www.rp-photonics.com/monochromators.html' },
      { label: 'Wikipedia — Monochromator', url: 'https://en.wikipedia.org/wiki/Monochromator' },
    ],
    resources: [],
    related: ['grating', 'cmirror', 'slit', 'pointsource', 'spectrometer', 'lens', 'box'],
  },

  {
    match: 'Gregorian telescope — element by element',
    title: 'Gregorian telescope',
    tagline: 'A parabola and an ellipse, each placed at the one pair of points it images perfectly, and a traced spot seven ten-millionths of a millimetre across.',
    html: `
      <p>A spherical mirror does not focus. Rays near its rim cross the axis ahead of
      rays near its centre, and no plane anywhere along the axis catches them all — the
      light forms a caustic rather than a point. This is not a manufacturing defect; it
      is what a sphere is.</p>
      <p>The conic sections are the cure, and each one is exact for exactly one pair of
      points. A <strong>parabola</strong> images infinity onto its focus. An
      <strong>ellipse</strong> images one of its foci onto the other. A
      <strong>hyperbola</strong> does the same for one real focus and one virtual one.
      These are not approximations that improve on the sphere — they are geometric
      identities, true for a ray at the rim as much as one on the axis.</p>
      <p>James Gregory published this telescope in 1663, before anyone had built a
      reflecting telescope at all: a parabolic primary to collect the light, and a
      concave elliptical secondary placed <em>past</em> the primary's focus to relay that
      image out through a hole in the primary. Each mirror is asked to do the one job its
      own shape does perfectly, so the pair inherits the exactness.</p>
      <p>The arrangement costs length — the secondary must sit beyond the prime focus, so
      the tube is longer than a Cassegrain of the same focal length — and repays it with
      an upright image and, more usefully, a <em>real intermediate focus</em> inside the
      instrument, where a field stop can sit and reject stray light before it ever
      reaches the detector.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Both mirrors are real conic surfaces, intersected analytically, so nothing here
      is a paraxial stand-in: the focus is as good or as bad as the geometry makes it.</p>
      <p>The primary is a parabola (<span class="w">k = −1</span>) of
      <span class="w">f = 40 mm</span>, forming a real image at <span class="w">x = 460</span>.
      The secondary sits 20 mm beyond that, and its prescription follows directly from
      requiring its two foci to land on the intermediate image and on the focal plane:
      <span class="w">R = 2pq/(p+q) = 31.35 mm</span> and
      <span class="w">k = −((q−p)/(q+p))² = −0.3221</span>, with
      <span class="w">p = 20</span> and <span class="w">q = 72.5</span>. That is the mirror
      equation and the eccentricity, nothing more.</p>
      <p>The traced spot at the focal plane spans <strong>7×10⁻⁷ mm</strong> — zero, to the
      precision the arithmetic holds. Set either conic constant to zero and the surface
      becomes a sphere, and the point becomes a smear you can measure.</p>
      <p>The central obstruction is not drawn in. The secondary is an opaque mirror
      sitting in the beam, so it blocks the middle of the aperture because it is genuinely
      in the way, and the primary is illuminated as an annulus in consequence.</p>`,
    limitations: `<p>This is a 2D meridional section. There is no sagittal plane, so
      astigmatism and field curvature are not reproduced as a real instrument shows them,
      and the off-axis behaviour sampled here is only one cut through a rotationally
      symmetric system.</p>
      <p>Nothing is diffractive: no Airy disc, and none of the ring redistribution a
      central obstruction really causes, so the geometric point is sharper than any real
      telescope's. Reflectivity is a flat percentage with no angle, polarization or
      wavelength dependence, and the scale here is a teaching choice rather than any
      catalogue instrument.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Parabolic Mirrors', url: 'https://www.rp-photonics.com/parabolic_mirrors.html' },
    ],
    related: ['conicmirror', 'oap', 'cmirror', 'mirror'],
  },

  {
    match: 'Ritchey–Chrétien telescope — element by element',
    title: 'Ritchey–Chrétien telescope',
    tagline: 'Two hyperboloids that are measurably worse on the optical axis than a classical Cassegrain, and better everywhere else — the trade behind Hubble, the VLT and Keck.',
    html: `
      <p>A classical Cassegrain is exact on its axis. A parabolic primary brings starlight
      to a point, and a hyperbolic secondary sharing that focus relays it to another point,
      each surface doing the one thing its shape does perfectly. Measured on the axis, it
      cannot be beaten.</p>
      <p>Point it slightly off axis and the image falls apart. Rays through opposite sides
      of the aperture no longer land together; a star grows a one-sided flare, brighter at
      one end, like a small comet. This is <strong>coma</strong>, and it grows linearly
      with field angle, which is why a classical Cassegrain is a superb instrument for
      looking at one object and a poor one for surveying a field.</p>
      <p>George Ritchey and Henri Chrétien's answer, around 1910, was to stop insisting on
      the axis. Make <em>both</em> mirrors hyperbolic and two free parameters become
      available instead of one — enough to cancel spherical aberration and coma together
      rather than spherical aberration alone. The design is <em>aplanatic</em>: no longer
      perfect anywhere, and nearly as good everywhere.</p>
      <p>That trade is why it is the standard for research telescopes. Hubble, the VLT and
      the Keck telescopes are all Ritchey–Chrétiens, because a telescope earns its cost on
      the field it can image at once, not on the single point at the centre of it.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>The geometry is fixed and only the two conic constants change, so any difference
      between the designs is surface shape alone.</p>
      <p>The classical Cassegrain's secondary follows from the shared-focus construction,
      <span class="w">k = −((m+1)/(m−1))² = −2.609467</span> at a secondary magnification
      of <span class="w">m = 4.25</span>. The Ritchey–Chrétien's pair cannot be built that
      way — neither mirror images the conjugates on its own — so it was solved against this
      app's own tracer by bisection: the secondary conic chosen to null the signed
      spherical aberration at the focal plane, then the primary conic chosen to null the
      signed coma of a 0.1° bundle. That gives
      <span class="w">k₁ = −1.040245</span> and <span class="w">k₂ = −2.971093</span>.</p>
      <p>Spot size at the focal plane, measured:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Design</th><th>on axis</th><th>0.1°</th><th>0.3°</th></tr></thead>
        <tbody>
          <tr><td>Classical Cassegrain</td><td>4.5×10⁻⁷ mm</td><td>5.0×10⁻³ mm</td><td>2.2×10⁻² mm</td></tr>
          <tr><td>Ritchey–Chrétien</td><td>5.4×10⁻⁴ mm</td><td>1.9×10⁻³ mm</td><td>1.4×10⁻² mm</td></tr>
        </tbody>
      </table></div>
      <p>The Cassegrain is a thousand times better on the axis and two and a half times
      worse a tenth of a degree off it. Set the primary to
      <span class="w">k = −1</span> and the secondary to
      <span class="w">k = −2.609467</span> in the inspector and you can watch the axis
      sharpen and the field degrade together.</p>
      <p>By 0.3° the two designs are close again, and that is worth understanding rather
      than hiding: what remains at that field is largely astigmatism, which the
      Ritchey–Chrétien does not claim to correct. Removing it needs a third element — a
      corrector plate — which is exactly what wide-field survey telescopes add.</p>`,
    limitations: `<p>A 2D meridional section cannot show astigmatism or field curvature
      the way a real instrument does: a rotationally symmetric system is being sampled
      along a single cut, so the off-axis numbers above describe that cut and not a full
      spot diagram. The aplanatic pair was solved against this tracer's exact ray
      geometry rather than from third-order theory, so the conic constants are close to
      but not identical with the textbook closed-form values.</p>
      <p>Nothing is diffractive — no Airy disc, no obstruction-driven ring
      redistribution, no spider vanes — and the aperture is a teaching scale, not a
      catalogue instrument. Reflectivity carries no angle, polarization or wavelength
      dependence.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Mirrors', url: 'https://www.rp-photonics.com/mirrors.html' },
    ],
    related: ['conicmirror', 'oap', 'cmirror', 'objective'],
  },

  {
    match: 'IR Cassegrain objective — element by element',
    title: 'Inside an IR Cassegrain objective',
    tagline: 'Follow the light through an open primary, onto a convex secondary, and back to a concave primary that focuses around it.',
    html: `
      <p>A reflective microscope objective can focus infrared light without refractive
      glass. A common layout uses a large concave primary with a central opening and a
      small convex secondary. In the infinity-input focusing direction, light first
      passes through the primary opening, reflects from the secondary, returns to the
      primary, and finally converges past the secondary toward the sample.${cite(1)}</p>
      <p>This example exposes each optic as an independent, editable element. The two
      golden curves are actual traced surfaces. The small absorber and slit select the
      entrance pupil; the camera's active face marks the sample plane.</p>`,
    inOpticalSetupTitle: 'A prescription you can understand',
    inOpticalSetupHtml: `
      <p>This is a <strong>Cassegrain-type teaching design</strong>, not a manufacturer
      prescription or the classical concentric spherical Schwarzschild design. The
      convex secondary is a paraboloid with radius 80 mm and conic constant −1. It turns
      collimated light into a diverging return bundle with a virtual focus at x = 410 mm.
      The ellipsoidal primary sends that bundle to the second focus at x = 530 mm.</p>
      <p>The primary vertex is x = 250 mm. Its two focal distances are therefore 160
      and 280 mm: ellipse semi-major axis a = 220 mm, focal half-separation c = 60 mm,
      vertex radius R = (a² − c²)/a = 203.636363… mm, and k = −c²/a² = −0.074380… .
      The secondary vertex is x = 370 mm. Both radii are positive in the scene's +x
      axis; the coated sides face each other.</p>
      <p>These conics provide an exact on-axis geometrical focus. The 160 mm working
      distance and oversized dimensions make the path readable; they are illustrative
      dimensions, not a claimed commercial IR objective specification.</p>
      <ol>
        <li><strong>Clip the entrance:</strong> select the primary and reduce Central
        opening from 36 to 20 mm. Fewer rays reach the focus. The opening is an absence
        of mirror, not a transmissive surface.</li>
        <li><strong>Try spherical mirrors:</strong> set both conic constants to zero,
        leaving their radii and positions unchanged. The sensor spot span rises from
        numerical zero to about 0.152 mm; the camera inspector makes this small blur
        easier to inspect than the overview.</li>
        <li><strong>Change wavelength:</strong> change the source from 3000 to 10000 nm.
        The ray focus stays put because the modeled reflection geometry is achromatic.</li>
        <li><strong>Change loss:</strong> reduce primary reflectivity from 98% to 49%.
        The relative detected signal halves; at 0% the primary absorbs the beam.</li>
      </ol>
      <p><strong>Why this pairing, and not a classical Cassegrain.</strong> The choice is
      a directly derivable on-axis teaching construction, not a claim of better
      performance. A convex paraboloid creates a virtual source; an ellipsoid images that
      source to the chosen sample position. The generous spacing exists to make the folded
      path readable. Note also the order: here the collimated beam meets the
      <em>convex paraboloid</em> first, whereas a conventional classical Cassegrain sends
      it to the concave parabolic primary first and then to a convex hyperbolic secondary.
      Swapping the conic constants in this scene would not reproduce that arrangement.</p>
      <p><strong>On the reported signal.</strong> It is a relative sum over this 2D ray
      section, not transmitted power through a circular pupil, so central-obstruction
      losses here differ from a 3D area calculation. With the scene's 14.4&nbsp;mm central
      stop and 32&nbsp;mm illuminated width, a continuous 1D blocked fraction would be
      <span class="w">14.4/32 = 45%</span>, while the corresponding area fraction for a
      uniformly illuminated circular pupil would be
      <span class="w">(14.4/32)² = 20.25%</span>. The figure the scene reports is the
      sampled result for these rays, and the two 98% mirror reflections reduce it
      further.</p>`,    limitations: `
      <p>This is a 2D meridional ray trace, not a 3D objective design or electromagnetic
      calculation. The mirror is a zero-thickness, one-sided coated conic with an opaque
      back and absorptive coating losses. No substrate thickness, mounting spiders,
      diffraction, Airy rings, vector PSF, wavefront phase, coating dispersion, or IR
      detector responsivity is calculated. The geometric point focus is not a prediction
      of physical spot diameter. Commercial Schwarzschild objectives and their
      aberration correction are different prescriptions.${cite(2)}</p>
      <p>The selected entrance pupil is represented by two ray bands in this section.
      Its area throughput cannot be inferred from the displayed 1D ray weights. Golden
      mirror strokes and red IR rays are display colors, not a material or visible-color
      claim. Source watts are metadata for power readouts; the existing tracer continues
      to draw normalized rays at zero watts.</p>`,
    citations: [
      { label: 'Edmund Optics — Introduction to Reflective Objectives (infinity-input ray order)', url: 'https://www.edmundoptics.co.uk/knowledge-center/application-notes/microscopy/introduction-to-reflective-objectives/' },
      { label: 'Thorlabs — Reflective Microscope Objectives (Schwarzschild design)', url: 'https://www.thorlabs.com/reflective-microscope-objectives' },
    ],
    resources: [],
    related: ['cmirror', 'cmirrorx', 'oap', 'camera', 'slit'],
  },
  {
    match: 'Spherical aberration — ideal lens vs spherical singlet',
    title: 'Why a real lens has no focal point',
    tagline: 'One collimated bundle through an ideal lens and through a real N-BK7 singlet of the same focal length — a point against a 30 mm smear.',
    html: `
      <p>The lensmaker's equation gives a lens one focal length, and the thin-lens
      construction sends every ray through one point. Both are approximations that hold
      only near the axis. A real lens is bounded by spheres, and a sphere is the wrong
      shape: it bends a ray that strikes it far from the axis <em>too strongly</em>, so
      the rim of the lens focuses closer than the centre does.</p>
      <p>That is spherical aberration, and unlike chromatic aberration it does not go away
      with a single colour — it is there in monochromatic light, for a perfectly made lens,
      as a consequence of the shape alone. There is no plane anywhere along the axis where
      the light comes to a point. The best you get is the <em>circle of least confusion</em>,
      the plane where the blur is smallest.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Both rows start identically: a monochromatic point source at the front focus of a
      collimator, which turns it into a 90&nbsp;mm bundle of parallel rays. Only the lens
      under test differs, and both have the same focal length, so any difference is the
      shape of the glass and nothing else.</p>
      <p>The top row uses the idealised <code>lens</code> element. Every ray crosses the
      axis at exactly the same place, and the screen at that plane catches a point.</p>
      <p>The bottom row uses a real N-BK7 <code>thicklens</code> with the same power. The
      rays now cross the axis at five distinct places spread over 31&nbsp;mm: the rim
      focuses 31&nbsp;mm short of the paraxial focus, and the classic caustic opens up
      between the two. At the paraxial plane where the screen sits, that same light is
      spread over about 30&nbsp;mm. Even at its tightest, 24&nbsp;mm before the screen, the
      spot is still about 7&nbsp;mm across.</p>
      <p>Select the singlet and shrink its aperture — the blur collapses far faster than
      the aperture does, because the transverse blur grows as the cube of the ray height.
      That is the whole reason stopping a lens down sharpens the image, and why a fast lens
      is so much harder to build than a slow one. Bending the lens by making the two radii
      unequal at constant power also helps, and splitting the power over more surfaces
      helps most of all — which is what the lens-group element is for.</p>`,
    limitations: `<p>This singlet is deliberately fast — about f/1.3 — so the caustic is
      obvious at a glance; a normal f/8 lens would show a blur too small to see at this
      scale. The tracer samples ten rays, so the caustic is drawn as a handful of distinct
      crossings rather than the continuous surface it really is, and the drawing carries no
      information about how the energy is distributed within the blur: in a real spot most
      of the light piles up near the circle of least confusion rather than spreading evenly.
      Only spherical aberration is on show here — the bundle is on-axis, so coma,
      astigmatism, and field curvature never appear, and the single wavelength hides
      chromatic aberration entirely. Diffraction is not modelled at all, so the ideal lens
      focuses to a mathematical point rather than to an Airy disc.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spherical Aberration', url: 'https://www.rp-photonics.com/spherical_aberrations.html' },
      { label: 'Thorlabs — Plano-Convex Lens Tutorial', url: 'https://www.thorlabs.com/n-bk7-plano-convex-lenses-uncoated?tabName=Tutorial' },
    ],
    related: ['lens', 'thicklens', 'lensgroup', 'pointsource'],
  },
  {
    match: 'Singlet vs achromat — axial colour',
    title: 'Singlet vs achromat — axial colour',
    tagline: 'Two f = 40 mm prescriptions under the same 400–750 nm beam: one glass spreads the spectrum along the axis, two glasses fold it back.',
    html: `
      <p>A lens works because glass slows light, and it slows every colour by a different
      amount. The refractive index of any ordinary glass falls as wavelength rises — blue
      light sees a denser medium than red — and since the power of a thin lens is
      <span class="w">(n − 1)</span> times its curvature, a single positive lens is
      simply <em>stronger in the blue</em>. Blue focuses short, red focuses long, and the
      focal length becomes a function of colour. That is axial, or longitudinal,
      chromatic aberration.</p>
      <p>Nothing about the shape can remove it. Bending a singlet — changing the two
      radii while holding the power — is the classical cure for spherical aberration and
      does nothing at all for colour, because colour comes from the material, not the
      geometry. One glass has one dispersion curve, and the lens is stuck with it.</p>
      <p>The escape is to use two glasses with different dispersions. Put a positive
      crown element in contact with a negative flint element of much stronger dispersion,
      and choose the two powers so that
      <span class="w">φ₁/V₁ + φ₂/V₂ = 0</span>, where <span class="w">V</span> is the Abbe
      number — about 64 for N-BK7 and 26 for N-SF11. The colour errors then cancel to
      first order while the powers still add to something useful. The flint gives back
      less power than it removes colour, which is exactly the trade an achromat is.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Both lanes are identical apart from the prescription: the same 400–750&nbsp;nm
      supercontinuum, the same 20&nbsp;mm beam, the same 1-inch clear aperture, and the
      same 40&nbsp;mm focal length at the d line. Anything that differs downstream is the
      glass.</p>
      <p>The uncorrected N-BK7 singlet spreads its focus over <strong>1.39&nbsp;mm</strong>
      between 400 and 750&nbsp;nm. At the d-line focal plane, where the screen sits, that
      leaves a coloured blur about <strong>0.39&nbsp;mm</strong> across — blue core, red
      skirt, and no plane anywhere that is sharp in every colour at once. The cemented
      N-BK7 + N-SF11 achromat, at the same focal length, brings that to
      <strong>0.15&nbsp;mm</strong> of focus spread and a <strong>0.04&nbsp;mm</strong>
      spot: about ten times tighter.</p>
      <p>None of that is a flag or a display effect. Every sampled wavelength refracts
      through the drawn faces with its own catalogue index, and the separation is whatever
      those interactions produce. Select either group to read its surface table and its
      axial-colour figure, or edit a row to make a custom copy and watch the correction
      break.</p>
      <p>The residual in the corrected lane is worth looking at rather than ignoring. Two
      glasses can bring exactly two wavelengths to a common focus; everything between and
      beyond them lands slightly differently, and that leftover bow is the
      <em>secondary spectrum</em>. Removing it needs a third glass with anomalous
      dispersion — which is what separates an apochromat from an achromat, and most of
      what you pay for in one.</p>`,
    limitations: `<p>This is a 2D meridional geometric trace: it shows longitudinal
      colour, not diffraction-limited spot size, lateral colour, off-axis aberration,
      coatings, or manufacturing tolerance. The catalogue glasses use visible-band Cauchy
      fits rather than full Sellmeier data, so the residual figures are indicative rather
      than a design-grade prediction. The doublet here is solved for this aperture in this
      model; it is a teaching prescription, not a catalogue part.</p>
      <p>Both lenses are deliberately fast — f/2 on a 20&nbsp;mm beam — which makes the
      colour easy to see but also means each lane carries spherical aberration of its own.
      The spot sizes quoted are the combined blur, not colour alone.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Achromatic Optics', url: 'https://www.rp-photonics.com/achromatic_optics.html' },
      { label: 'RP Photonics Encyclopedia — Chromatic Dispersion', url: 'https://www.rp-photonics.com/chromatic_dispersion.html' },
    ],
    related: ['lensgroup', 'thicklens', 'sclaser'],
  },
  {
    match: 'Spherical aberration — sphere vs asphere vs ideal lens',
    title: 'Spherical aberration: spherical lens, aspheric lens and ideal thin lens',
    tagline: 'Three 1-inch lenses of the same 25 mm focal length under one 20 mm monochromatic bundle: a perfect point, a 7.5 mm smear, and a point again.',
    html: `
      <p>The thin-lens construction every optics course starts with sends every ray
      through a single focal point. It is an approximation, and the approximation is
      <em>paraxial</em> — it assumes rays stay close enough to the axis that
      <span class="w">sin θ ≈ θ</span>. Push light out to the rim of a real lens and the
      neglected terms arrive.</p>
      <p>A spherical surface is the shape that is easy to make, not the shape that is
      right. Grinding two glass blanks against each other with abrasive between them
      naturally produces spheres, because the sphere is the only surface that slides on
      itself in every direction — which is why almost every lens ever made has been
      spherical. But a sphere curves away from the axis faster than focusing requires. A
      ray striking it far from the axis meets a surface that is too steeply tilted, is
      refracted too strongly, and crosses the axis <em>before</em> the paraxial focus. The
      further out the ray, the worse the error: it grows as the cube of ray height, which
      is why spherical aberration is invisible near the axis and brutal at the edge, and
      why stopping a lens down cures it so dramatically.</p>
      <p>The consequence is not a blurrier focus. It is that there is <strong>no focus at
      all</strong> — no plane anywhere along the axis where the light comes to a point. The
      rays instead form a caustic, the bright cusped envelope you can see in a coffee cup.
      The best available plane is the <em>circle of least confusion</em>, sitting well
      inside the paraxial focus, and it is a disc rather than a point.</p>
      <p>An asphere breaks the manufacturing constraint to fix the optical one. Adding a
      conic constant <span class="w">k</span> to the sag equation keeps the curvature at
      the vertex — so the paraxial focal length is untouched — while flattening the
      surface progressively away from the axis, by exactly the amount needed to stop
      over-bending the marginal rays. One number, chosen correctly, removes almost the
      whole error.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Three lanes, each starting identically: a monochromatic 587.6&nbsp;nm point
      source at the front focus of a collimator, producing a 20&nbsp;mm bundle of parallel
      rays. Every lens under test is 1 inch across with a 25&nbsp;mm focal length, so all
      three are working at f/1.25 and any difference between them is shape alone.</p>
      <ul>
        <li><strong>The ideal thin lens</strong> puts every ray height through one point.
        Longitudinal spread: <strong>0.000&nbsp;mm</strong>. This is the construction, not
        a lens that can be built.</li>
        <li><strong>The N-BK7 spherical singlet</strong> focuses its paraxial rays at
        26.4&nbsp;mm and its rim rays at 19.6&nbsp;mm — <strong>6.8&nbsp;mm apart</strong>.
        At the paraxial plane, where the screen sits, the bundle is spread over
        <strong>7.5&nbsp;mm</strong>. Even at its tightest, 5.2&nbsp;mm short of that
        plane, the circle of least confusion is still <strong>1.7&nbsp;mm</strong>
        across.</li>
        <li><strong>The N-BK7 asphere</strong>, same power, same aperture, with
        <span class="w">k₁ = −0.55</span> on its front face: longitudinal spread
        <strong>0.046&nbsp;mm</strong> and a <strong>0.02&nbsp;mm</strong> spot. That is
        147 times better than the sphere longitudinally, and about 74 times tighter than
        the sphere's <em>best</em> plane.</li>
      </ul>
      <p>Two things are worth doing by hand. Select the spherical singlet and drag its
      aperture down: the blur collapses far faster than the aperture does, because the
      transverse error goes as the cube of ray height — this is why a slow lens is easy and
      a fast one is hard, and why photographers stop down. Then select the asphere and
      sweep <span class="w">k₁</span> away from −0.55: the focal length readout does not
      move, because the conic constant does not touch vertex curvature, but the rim rays
      swing through the focus and back out again.</p>
      <p>Notice also that the three screens are not at the same distance. Equal focal
      length does not mean equal back focal distance: the asphere's is shorter because its
      principal planes sit differently. Focal length is measured from the principal plane,
      not from the glass.</p>`,
    limitations: `<p>A 2D meridional trace shows only the aberrations that live in that
      plane. Spherical aberration and defocus do; coma, astigmatism and field curvature
      need the third dimension or a real off-axis field, so the asphere here is being
      judged on the one job this model can actually check. A real aspheric condenser is
      corrected for one conjugate and one wavelength, and the conic that fixes an infinite
      conjugate is not the conic that fixes a finite one.</p>
      <p>All three lenses are f/1.25 so the effect is unmistakable at a glance; a normal
      f/8 singlet would show a blur too small to see at this scale. The tracer samples nine
      rays, so the caustic is drawn as a handful of distinct crossings rather than the
      continuous envelope it really is. Nothing here is manufactured: no surface figure
      error, no roughness, no centring tolerance, and no coating — a real asphere is
      considerably harder to make than these numbers suggest, which is the whole reason
      spherical lenses dominated for four centuries.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spherical Aberration', url: 'https://www.rp-photonics.com/spherical_aberrations.html' },
      { label: 'Edmund Optics — All About Aspheric Lenses', url: 'https://www.edmundoptics.com/knowledge-center/application-notes/optics/all-about-aspheric-lenses/' },
    ],
    related: ['asphericlens', 'thicklens', 'lens', 'pointsource'],
  },
  {
    match: 'Multiphoton microscope — SHG and two photon fluorescence',
    title: 'Multimodal multiphoton microscope',
    tagline: 'One femtosecond beam, two contrast mechanisms: second-harmonic generation for non-centrosymmetric structure and two-photon fluorescence for labelled molecules.',
    html: `
      <p>Multiphoton microscopy trades one photon of high energy for two of low energy
      arriving at essentially the same instant. Because the probability of that coincidence
      scales with the square of the instantaneous intensity, it happens at a useful rate
      only where the light is most concentrated — inside the focal volume — and nowhere
      else along the beam. Optical sectioning therefore comes for free: no pinhole is
      needed, because almost nothing outside the focus is excited in the first place. The
      long excitation wavelength also scatters less in tissue and is absorbed less by it,
      which is why multiphoton imaging reaches depths that confocal microscopy cannot.</p>
      <p>That nonlinearity is also why the source has to be a femtosecond laser. What
      matters is peak intensity, and for fixed average power the peak scales inversely with
      pulse duration: compressing 1&nbsp;ns of energy into 150&nbsp;fs raises the peak by
      four orders of magnitude, generating signal at powers a sample can survive. An 80
      MHz train delivers a pulse every 12.5&nbsp;ns, fast enough to dwell on each pixel for
      many pulses while letting excited states relax in between.</p>
      <p>Two different nonlinear processes are available at once, and they report on
      different things:</p>
      <ul>
        <li><strong>Second-harmonic generation</strong> is a coherent, energy-conserving
        conversion of two photons into one at exactly half the wavelength. It is forbidden
        in any material with a centre of symmetry, so it appears only where the structure
        itself is non-centrosymmetric and ordered — collagen, myosin, microtubules,
        actin-rich structures. No label is involved and no energy is deposited, so it is
        both endogenous and gentle.</li>
        <li><strong>Two-photon excited fluorescence</strong> is an absorptive process: the
        molecule really is promoted to an excited state and re-emits after relaxing, so the
        emission is incoherent, Stokes-shifted, and broad. It reports on whatever is
        labelled — GFP and its relatives are the workhorses.</li>
      </ul>
      <p>Around 920&nbsp;nm is a good compromise between the two: it drives two-photon
      excitation of GFP efficiently while putting the second harmonic at 460&nbsp;nm, clear
      of the fluorescence band and easy to separate with a narrow bandpass.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A complete beam path from source to detectors: a 920&nbsp;nm, 150&nbsp;fs,
      80&nbsp;MHz laser, a half-wave plate and polarizer for power control, alignment
      mirrors, a galvanometer pair for scanning, and a scan lens and tube lens relaying the
      scan mirrors to the objective's back pupil.</p>
      <p>The sample is a nonlinear specimen carrying two channels, SHG and GFP two-photon
      fluorescence, and the microscope collects both on either side of it:</p>
      <ul>
        <li><strong>Forward</strong> — the second harmonic is collected by the condenser
        objective, separated from the excitation by a short-pass dichroic, and isolated by
        a 460/20&nbsp;nm bandpass onto a PMT. Selecting that PMT shows a signal at exactly
        460&nbsp;nm: half of 920, as second-harmonic generation requires. A camera on the
        same forward path records the transmitted 920&nbsp;nm excitation.</li>
        <li><strong>Epi</strong> — fluorescence is collected back through the excitation
        objective, reflected off the short-pass dichroic, and read by a second PMT. This
        one reports around 507&nbsp;nm across a 484–530&nbsp;nm band: GFP emission, not a
        harmonic of anything. Epi-collection is the practical choice for fluorescence in
        thick tissue, where scattered emission is recovered but forward transmission is
        not.</li>
      </ul>
      <p>The two channels are distinguishable by their spectra alone, which is the point:
      one narrow line locked to exactly half the excitation wavelength, one broad
      Stokes-shifted band that moves with the fluorophore rather than with the laser.</p>`,
    limitations: `<p>The nonlinear signals are generated by the sample element as
      configured channels with a set conversion efficiency, not computed from a
      susceptibility, an intensity, or a focal volume — so doubling the power does not
      quadruple the SHG here as it would on a bench. The excitation is traced
      geometrically, so the focal spot is a ray crossing rather than a diffraction-limited
      volume, and the optical sectioning that defines multiphoton microscopy is implied by
      the geometry rather than computed. Emission is launched into a fixed set of rays
      rather than the full 4π of a real fluorophore, and photobleaching, saturation, and
      the pulse broadening the excitation would really suffer through the objective are not
      modelled. The galvanometers are shown static; the scan relay is drawn correctly but
      the image is not formed.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Multiphoton Microscopy', url: 'https://www.rp-photonics.com/multiphoton_microscopy.html' },
      { label: 'RP Photonics Encyclopedia — Second-Harmonic Generation', url: 'https://www.rp-photonics.com/frequency_doubling.html' },
    ],
    related: ['pulsedlaser', 'objective', 'sample', 'galvo', 'pmt', 'dichroic'],
  },
  {
    match: 'Optical sectioning — linear versus nonlinear',
    title: 'Optical sectioning: linear versus nonlinear signals',
    tagline: 'The same objective focusing into the same fluorescent cuvette: one-photon fluorescence glows along the whole beam, two-photon fluorescence only at the focus.',
    html: `
      <p>Optical sectioning is what lets a microscope image one plane inside a thick specimen
      without the planes above and below it washing the image out. In this setup only the
      nonlinear signal is sectioned: the same focused beam excites one-photon fluorescence
      all along its path, and two-photon fluorescence only at its focus.</p>
      <h3>Linear signals come from the whole beam</h3>
      <p>A focused beam carries the same power through every plane along its path; only the
      area it is spread over changes. A signal that grows in proportion to the intensity —
      one-photon fluorescence, spontaneous Raman — therefore comes from a thin slice of the
      specimen equally well wherever the slice sits in the cone, in focus or not. A wide-field
      fluorescence microscope collects all of it, so out-of-focus light adds a haze to the
      image. A confocal microscope removes it after the fact: a pinhole in front of the
      detector, conjugate to the focus, rejects the fluorescence excited above and below the
      plane in focus${cite(2)}. The fluorescence is still generated everywhere along the beam,
      and so is the photobleaching${cite(2)}.</p>
      <h3>Nonlinear signals come from the focus</h3>
      <p>Two-photon fluorescence needs two photons absorbed together, so it grows with the
      square of the excitation intensity${cite(1, 2)}. Through each slice the power is fixed but
      the intensity falls as the beam widens, so the signal from a slice falls as the beam's
      area to the power n − 1 for an n-photon process. For a Gaussian focus that is
      (1 + (z/z<sub>R</sub>)²)<sup>−(n−1)</sup> at a distance z from the focus, where
      z<sub>R</sub> is the Rayleigh range: a slice a few Rayleigh ranges away already gives a
      small fraction of what the focal slice gives, and three-photon fluorescence and third
      harmonic generation (n = 3) fall off faster still. The fluorescence, and the bleaching,
      are confined to the focal region${cite(1)}: the sectioning is intrinsic to the
      excitation, no pinhole is needed, and every emitted photon can be collected, even
      scattered ones${cite(2)}. This is what Denk, Strickler and Webb showed in the first
      two-photon laser-scanning microscope${cite(1)}.</p>
      <p>Nonlinear light does not need a focus as such. A wide-field or speckle beam with enough
      peak power generates it too, but then it comes from everywhere the beam is, and there
      is no sectioning.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Both arms are the same: a laser, a laser-line filter, an objective (EFL 10&nbsp;mm,
      NA 0.4, working distance 5&nbsp;mm) and a cuvette of GFP solution with 1&nbsp;mm glass
      walls and 6&nbsp;mm inside, focused 3&nbsp;mm into it. Only the excitation differs.</p>
      <ul>
        <li><strong>488&nbsp;nm, continuous:</strong> one-photon fluorescence glows along the
        whole 6&nbsp;mm path through the cuvette, including the cone before and after the focus.
        The workbench emits it from spots every 0.5&nbsp;mm along the beam, one of them exactly
        at the focus — the point a confocal pinhole would image.</li>
        <li><strong>920&nbsp;nm, 150&nbsp;fs:</strong> two-photon fluorescence comes only from
        the focus. Select the cuvette: <em>Focus inside</em> gives the focus 3&nbsp;mm into the
        active layer with a Rayleigh range of about 2.4&nbsp;µm.</li>
      </ul>
      <p>Things to try. Move the lower cuvette so the focus lies in its glass wall, more than
      about 75&nbsp;µm (31.6 Rayleigh ranges) from the inside, and the two-photon signal
      disappears while the upper one does not change. Replace the objective with a weak lens,
      and the two-photon glow stretches along the beam as the focus grows longer. Put a
      diffuser in the beam, or remove the objective, and there is no focus left to section
      with: the two-photon signal comes from the whole path, like the one-photon one. The
      specimen's <em>Sample layout</em> also offers a thin layer between two glasses, the
      usual microscopy sample.</p>`,
    limitations: `<p>The cuvette is a qualitative layered specimen. Each ray crosses it in a
      straight line, with no refraction at the glass, and the signal is emitted from a few
      spots along that line. The focus is an ideal diffraction-limited Gaussian in air,
      estimated from the convergence of the traced rays: no aberrations, refractive index,
      scattering or high-NA vector effects. Two-photon light is generated only where the
      intensity is at least 1/1000 of the focus's, an illustrative limit; a real microscope's
      sectioning (a few micrometres) is set by the detected signal, not by a cutoff. The
      one-photon signal grows with the path at its efficiency per millimetre, and the
      two-photon total is its efficiency, reached when the focal region lies inside the active
      layer; neither is a cross-section or a peak-intensity calculation. No pinhole or confocal
      detection is part of this setup.</p>`,
    citations: [
      { label: 'W. Denk, J. H. Strickler and W. W. Webb, "Two-photon laser scanning fluorescence microscopy," Science 248, 73–76 (1990)', url: 'https://doi.org/10.1126/science.2321027' },
      { label: 'P. Luu, S. E. Fraser and F. Schneider, "More than double the fun with two-photon excitation microscopy," Communications Biology 7, 364 (2024)', url: 'https://doi.org/10.1038/s42003-024-06057-0' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Multiphoton Microscopy', url: 'https://www.rp-photonics.com/multiphoton_microscopy.html' },
      { label: 'RP Photonics Encyclopedia — Gaussian Beams', url: 'https://www.rp-photonics.com/gaussian_beams.html' },
    ],
    related: ['sample', 'objective', 'pulsedlaser', 'cwlaser', 'filter', 'stage'],
  },
  {
    match: 'Coherent Raman microscope — SRS and CARS',
    title: 'Coherent Raman microscope',
    tagline: 'Two synchronised picosecond beams beating at a molecular vibration, read out three ways: stimulated Raman loss, forward CARS, and epi-CARS.',
    html: `
      <p>Spontaneous Raman scattering identifies molecules by their vibrational
      frequencies without any label at all, but it is desperately weak — perhaps one photon
      in ten million — which makes it far too slow for imaging. Coherent Raman techniques
      fix that by driving the vibration rather than waiting for it. Two beams, a
      <strong>pump</strong> and a <strong>Stokes</strong>, are overlapped in space and
      time; when their frequency difference matches a Raman-active vibration, they beat at
      exactly that frequency and drive the whole ensemble of molecules in phase. The signal
      that follows is coherent and can be orders of magnitude stronger than the
      spontaneous one.</p>
      <p>Which vibration is addressed is set entirely by the difference between the two
      wavelengths, so tuning one beam sweeps the spectrum. Written as wavenumbers, the
      vibration addressed is simply the difference of the two beams' reciprocal
      wavelengths, and the anti-Stokes light that CARS produces appears at
      2/λ<sub>pump</sub> − 1/λ<sub>Stokes</sub> — shorter than either input, which is what
      makes it separable by a filter rather than by lock-in detection.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Two synchronised picosecond sources: a tunable pump, drawn at 780&nbsp;nm and
      tunable across 750–950&nbsp;nm, and a fixed 1030&nbsp;nm Stokes. Picosecond rather
      than femtosecond pulses are the deliberate choice here — their narrower bandwidth
      matches the width of a Raman line, giving chemical selectivity that a femtosecond
      pulse would wash out by driving many vibrations at once.</p>
      <p>At 780 and 1030&nbsp;nm the pair addresses a vibration near
      3100&nbsp;cm⁻¹; retuning the pump moves that anywhere across the fingerprint and
      CH-stretch regions. A retroreflector delay line on the pump arm sets the temporal
      overlap the whole technique depends on — without it the two pulses simply miss each
      other — and a short-pass dichroic recombines the beams before the scanner.</p>
      <p>The setup reads the interaction out in three independent ways:</p>
      <ul>
        <li><strong>Stimulated Raman loss.</strong> An electro-optic modulator and polarizer
        impose a 20&nbsp;MHz intensity modulation on the <em>Stokes</em> beam. Where the
        vibration is driven, energy transfers from pump to Stokes, so the <em>pump</em>
        comes out slightly depleted and carries that 20&nbsp;MHz modulation in antiphase:
        it dips while the Stokes is on and recovers while it is off. That dip is the loss
        that names the scheme; with the modulation on the pump instead, the Stokes would
        rise in step with it — stimulated Raman gain. The SRS channel therefore sits at 780&nbsp;nm — the pump — and a beamsplitter
        picks off part of the modulated 1030&nbsp;nm Stokes onto a second detector as the
        reference. Moving the modulation onto one beam and detecting it on the other is what
        lifts a signal of one part in ten thousand out of the laser noise.</li>
        <li><strong>Forward CARS.</strong> The same driven vibration also radiates a new
        anti-Stokes beam. Selecting the CARS channel shows 628&nbsp;nm, which is exactly
        where 2/λ<sub>pump</sub> − 1/λ<sub>Stokes</sub> puts it — blue-shifted of both
        inputs, which is why it can be separated from them by filtering alone.</li>
        <li><strong>Epi-CARS.</strong> A second PMT collects the backward-radiated fraction
        through the excitation objective. It reads the same 628&nbsp;nm at a much smaller
        amplitude, because CARS is a coherent process that phase-matches strongly in the
        forward direction; what returns backwards comes from small or interface-like
        structures, which is exactly what makes the epi channel informative rather than
        redundant.</li>
      </ul>
      <p><strong>The delay line earns its place.</strong> Both coherent signals need the
      two pulses inside the focus together, so the stage is not decoration: slide it and the
      CARS line goes out while the SRS trace flattens to its unmodulated level, with the
      workbench saying how far apart the pulses now arrive. Scanning it back through zero is
      how the two arms are matched on a bench in the first place. Moving other components
      matters only where it changes that path difference.</p>
      <p>Comparing the two mechanisms in one setup is the real lesson. SRS is a change in a
      beam you already have, so it scales linearly with concentration and carries no
      non-resonant background; CARS is a new colour you can filter for cleanly, but sits on
      a non-resonant background that distorts its lineshape.</p>`,
    limitations: `<p>The Raman interaction is not computed. The sample generates its CARS
      and SRS channels as configured signals with set efficiencies, so nothing here derives
      a lineshape from a susceptibility, and the non-resonant background that complicates
      real CARS is absent. Retuning the pump changes the anti-Stokes wavelength through the
      energy relation, but no vibrational resonance is modelled, so the signal does not
      rise and fall as you tune across a line. Temporal overlap, by contrast, <em>is</em>
      enforced, and the delay line is the knob for it: the two arms are matched to under a
      micron of path here, and sliding the retroreflector 1&nbsp;mm along its axis puts the
      pulses 6.7&nbsp;ps apart — twice the distance, since the beam crosses the stage and
      comes back. The anti-Stokes line then disappears, and the SRS channel loses its
      transferred modulation and returns to its unmodulated level, which is what a bench
      sees. CARS is gated as the instantaneous, non-resonant signal, which goes as
      I<sub>p</sub>²I<sub>s</sub>: the pump counts twice, so its timing window is narrower
      than the stimulated Raman one. No resonant dynamics are modelled, the spread of arrival
      times across a focused cone is not treated as a timing spread, and only trains at the
      same repetition rate are judged at all. The 20&nbsp;MHz
      modulation is applied to the beam and detected, but no lock-in demodulation happens,
      and the shot-noise-limited sensitivity that makes SRS work in practice is outside
      what a ray tracer can express.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Raman Scattering', url: 'https://www.rp-photonics.com/raman_scattering.html' },
      { label: 'RP Photonics Encyclopedia — Coherent Anti-Stokes Raman Scattering', url: 'https://www.rp-photonics.com/coherent_anti_stokes_raman_scattering.html' },
    ],
    related: ['pulsedlaser', 'eom', 'retroreflector', 'objective', 'sample', 'pmt'],
  },
  {
    match: 'Retinal imaging — Linnik interferometer with a model eye',
    title: 'Retinal imaging with a Linnik interferometer',
    tagline: 'In an ophthalmic interferometer the eye is the sample-arm objective: its own optics focus the light, the retina sends some of it back, and a lens with a mirror reproduces the same arrangement in the reference arm.',
    html: `
      <p>Optical coherence tomography (OCT) images the layers of the retina by
      interfering light returned from the eye with light from a reference
      mirror. In full-field OCT the whole field is illuminated at once and
      imaged onto a fast camera instead of scanning a single spot. A
      <strong>Linnik interferometer</strong> is a Michelson interferometer
      with an objective lens in each arm; for retinal imaging, the sample-arm
      objective is the eye itself, so the reference arm carries a lens of
      similar focal length and a mirror at its focus to match it${cite(1)}.</p>
      <p>The same lens-and-mirror pair is also how such instruments are
      tested without a volunteer: Auksorius, Borycki and Wojtkowski chose a
      2.5 cm lens in front of a resolution target as a close optical
      approximation of a human eye, and an eye focal length of 2.5 cm in
      their system estimates${cite(1)}. Their system then destroyed the
      spatial coherence of the swept laser with a fast deformable membrane, so
      that multiply scattered light from the retina no longer interferes and
      corrupts the image with crosstalk.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>The layout is a simplified version of the paper's Fig. 1, with the
      deformable membrane switched off (a flat mirror, left out here) and the
      relay lenses omitted. An 840 nm source splits at a 50/50 beamsplitter.
      The sample arm is a <em>Human eye</em> with a 25 mm focal length, a
      6 mm dilated pupil and 5 % retinal reflectivity: the collimated beam
      focuses on the retina, and the reflected part leaves the pupil
      collimated again. The reference arm is the same thing built from
      parts — a 25 mm lens with a mirror at its focus — behind a neutral
      density filter that leaves about 6 % after the double pass, as in the
      paper. Both returns recombine at the beamsplitter and a tube lens
      focuses them onto the camera.</p>
      <p>Change the eye's <em>Retinal reflectivity</em> to see the sample
      return and the camera reading change, or its power (in millimetres or
      dioptres) to give it a refractive error: the return then leaves the
      eye converging or diverging instead of collimated. Raise its
      <em>Diffuse share</em> to make the retina scatter like a real fundus:
      only the light aimed at the 6 mm pupil leaves the eye, about 1.4 % of
      what is scattered, so the sample return drops far below the reference
      — the reason the paper turns its reference arm down.</p>`,
    limitations: `<p>The retina is a single plane, mirror-like here and
      optionally diffuse, not a layered fundus, so the scene has no depth
      structure to image and no crosstalk to remove. The source is a single fixed
      wavelength rather than a sweep, and the carrier phase through the eye is
      not modeled, so the camera adds the two returns' powers instead of
      forming OCT fringes. The deformable membrane, its spatial-coherence
      gating, and the paper's three-lens defocus compensation are not
      modeled.</p>`,
    citations: [
      { label: 'E. Auksorius, D. Borycki and M. Wojtkowski, "Crosstalk-free volumetric in vivo imaging of a human retina with Fourier-domain full-field optical coherence tomography," Biomedical Optics Express 10, 6390 (2019)', url: 'https://doi.org/10.1364/BOE.10.006390' },
    ],
    resources: [],
    related: ['eye', 'bs', 'lens', 'mirror', 'filter', 'camera'],
  },
  {
    match: 'Michelson interferometer',
    title: 'Michelson interferometer',
    tagline: 'One beamsplitter, two mirror arms, one recombined output — the interferometer behind the Michelson–Morley experiment and, scaled up four kilometers, LIGO.',
    html: `
      <p>A beamsplitter divides an incoming beam into two arms, each terminated
      by a mirror that reflects it straight back. Both reflected beams retrace
      their outbound path and recombine at the very same beamsplitter,
      producing two output beams whose relative intensity depends on the
      optical path difference between the two arms. Albert Michelson built the
      first version in 1881 and, with Edward Morley, refined it into the
      famous 1887 experiment that searched for Earth's motion through the
      hypothesized luminiferous ether — and found none, a null result that
      helped motivate special relativity${cite(1)}.</p>
      <p>The same geometry, scaled to 4&nbsp;km arms and stabilized to a
      fraction of a proton's width, is what LIGO uses to detect gravitational
      waves: a passing wave stretches one arm and compresses the other by an
      almost unimaginably small amount, which shows up as a shift in the
      recombined interference pattern${cite(2)}. At the tabletop scale, the
      same layout is a standard tool for measuring small displacements,
      testing optical flats, and — with a scanning mirror — for
      Fourier-transform spectroscopy.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>This example places one laser, one beamsplitter, and two mirrors in
      exactly the Michelson topology: the beam splits at the beamsplitter,
      each half reflects off its own mirror, and both return to recombine at
      the same beamsplitter into two output directions, each read by a
      detector. Every reflection and split follows the same exact vector
      geometry used throughout OpticalSetup — moving either mirror changes
      the traced ray paths precisely, the way moving a real mirror would.</p>`,
    limitations: `<p>This particular scene keeps a line source and a scalar
      photodetector, so it remains a geometry lesson rather than an
      interferometric readout. OpticalSetup's bounded coherent model is
      available for sized monochromatic CW beams and enabled sized pulsed or supercontinuum sources. Switching the source to beam
      mode can expose supported flat-mirror/beamsplitter path interference,
      but the app still does not
      model diffraction, surface figure, vibration, or a
      laboratory detector response.</p>`,
    citations: [
      { label: 'Michelson & Morley, "On the Relative Motion of the Earth and the Luminiferous Ether," American Journal of Science (1887)', url: 'https://en.wikipedia.org/wiki/Michelson%E2%80%93Morley_experiment' },
      { label: 'LIGO Scientific Collaboration — how LIGO works', url: 'https://www.ligo.caltech.edu/page/what-is-ligo' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Michelson Interferometers', url: 'https://www.rp-photonics.com/michelson_interferometers.html' },
    ],
    related: ['bs', 'mirror', 'detector'],
  },
  {
    match: 'Mach–Zehnder interferometer',
    title: 'Mach–Zehnder interferometer',
    tagline: 'Two beamsplitters, two fully separate arms, two output ports — shown three ways: a mechanical delay, a driven phase modulator, and a phase object that turns the layout into a phase-contrast imager.',
    html: `
      <p>Where a Michelson interferometer sends both arms back through the
      same beamsplitter, a Mach–Zehnder interferometer uses two: the first
      splits the beam onto two completely separate paths, each folded once by
      a mirror, and the second recombines them into two spatially distinct
      output ports. Because each arm is traversed only once — no
      retroreflection — the two arms can be made physically very different in
      length or content, which is exactly what makes the layout useful.
      Ludwig Zehnder proposed it in 1891 and Ludwig Mach refined it in
      1892${cite(1)}.</p>
      <p>Putting anything that shifts phase or path length in one arm — a
      flame, a gas flow, a transparent sample, a voltage-driven phase
      modulator — changes how the two arms recombine, so a Mach–Zehnder
      interferometer converts an invisible phase difference into a visible
      intensity difference between its two outputs. That principle shows up
      at wildly different scales: wind-tunnel schlieren imaging of density
      gradients, single-photon "quantum eraser" experiments in quantum optics,
      and — as a microscopic waveguide pair on a chip — the Mach–Zehnder
      modulator that encodes data onto light in most fiber-optic
      telecommunications hardware${cite(2)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>One layout, two ways to put phase into an arm. Each row is the same
      Mach–Zehnder diamond — a laser, two beamsplitters, a mirror folding each
      of the two separate arms — recombining onto two cameras with their own
      screens. Both arms are genuinely separate ray paths: move a mirror on
      one and only that arm's traced path changes, exactly as on a bench.</p>
      <p>The invariant to watch in both is that the ports are complementary.
      Whatever leaves one arrives at the other, and they always sum to the
      input — the light is redirected, never absorbed.</p>
      <p><strong>Row 1, a delay line.</strong> Lengthen one arm mechanically.
      Equal arms make one port bright and the other dark; half a wavelength
      (0.000266&nbsp;mm at 532&nbsp;nm) swaps them, and a full wavelength brings
      them back. It ships set to <em>Periodic sweep</em>, walking a micrometre
      back and forth at 0.1&nbsp;Hz, so the two screens trade the light
      continuously rather than sitting on one point of the fringe. That is the
      interferometer as a ruler for optical path.</p>
      <p><strong>Row 2, a phase object.</strong> A half-wave bar across part of
      the beam. The arms now disagree by different amounts at different heights,
      so the output is not a level but a <em>pattern</em>, and the split follows
      how much of the beam the bar actually covers. That is phase contrast — and
      the object absorbs nothing: put a detector after it on its own and the
      reading is unchanged.</p>
      <p>A third way to drive an arm is the
      <a href="../../wiki/phasemodulator/">phase modulator</a>, which does the
      same swap from a voltage and at megahertz rather than by moving a stage.
      Its own page carries that setup.</p>
      <p>Worth trying on both rows: give the laser a coherence length. It
      defaults to zero, meaning idealised, and interferes at any arm mismatch.
      Set a real value and sweep the delay further, and the fringes fade out
      where the arms are mismatched by more than that distance.</p>`,
    limitations: `<p>The tracer combines only phase-valid routes from this
      sized monochromatic CW laser. Optical path, 100%-reflective flat-mirror phase,
      and a unitary non-polarizing beamsplitter phase are represented. Compatible
      fields are grouped at the second beamsplitter before the output beams are drawn;
      a camera additionally integrates any remaining cross terms over its finite 1D
      pixels.</p>
      <p>Temporal coherence is modelled only as a visibility envelope in the arm
      mismatch, set by the source's coherence length: the beam still carries a single
      wavelength, so the linewidth that coherence length implies is reported but never
      propagated, and spatial coherence is not modelled at all. This is not a general
      wave-optics solver either — diffraction, vibration, surface figure, and 2D sensor
      response are absent. Putting an optic whose carrier phase is not modeled in either
      arm makes the tracer fall back to conservative deposited intensity instead of
      inventing a fringe.</p>`,
    citations: [
      { label: 'Wikipedia — Mach–Zehnder interferometer (history and applications)', url: 'https://en.wikipedia.org/wiki/Mach%E2%80%93Zehnder_interferometer' },
      { label: 'RP Photonics Encyclopedia — Interferometers (Mach–Zehnder section)', url: 'https://www.rp-photonics.com/interferometers.html' },
      { label: '“Coherence Length,” RP Photonics Encyclopedia', url: 'https://www.rp-photonics.com/coherence_length.html' },
    ],
    resources: [],
    related: ['bs', 'mirror', 'camera', 'delayline', 'phaseplate', 'cwlaser'],
  },
  {
    match: 'Ultrashort pulse chirping',
    title: 'Ultrashort pulse chirping',
    tagline: 'The same 150 fs pulse measured three ways — bare, chirped by 100 mm of dense flint, and recompressed — each on its own autocorrelator.',
    html: `
      <p>A transform-limited pulse is the shortest envelope its spectrum allows: every
      frequency component arrives in phase. Glass takes that away. Because the refractive
      index varies with wavelength, the blue components travel slower than the red ones,
      so the pulse leaves the glass <em>chirped</em> — its colours strung out in time —
      and therefore longer, even though nothing about its spectrum has changed and its ray
      still runs dead straight.</p>
      <p>The quantity that governs this is the group delay dispersion, the second
      derivative of spectral phase. It accumulates along the path, adds up over every piece
      of glass, and can be undone by anything supplying the opposite sign.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Three identical 150&nbsp;fs, 532&nbsp;nm Gaussian sources, each measured by its
      own autocorrelator wired to a detector screen.</p>
      <p>The first arm has nothing in the beam and reads 150&nbsp;fs — the reference. The
      second passes through 100&nbsp;mm of N-SF11, a dense flint whose GVD at 532&nbsp;nm
      is about 387&nbsp;fs²/mm: roughly +38&nbsp;680&nbsp;fs² in total, stretching the pulse
      to about 731&nbsp;fs, nearly five times longer. The third adds a compressor set to
      −38&nbsp;680&nbsp;fs², which cancels the glass exactly and returns the measurement to
      150&nbsp;fs.</p>
      <p>Each screen shows what an autocorrelator actually produces: delay on the horizontal
      axis rather than laboratory time, the self-convolution of the pulse envelope, the
      half-maximum chord that constitutes the measurement, and the duration inferred by
      dividing out the shape factor (√2 for a Gaussian). Change the assumed shape on any
      autocorrelator and it will tell you how far wrong that assumption puts the answer.</p>
      <p>Wavelength matters as much as path length here: the same rod at 800&nbsp;nm
      contributes only about 18&nbsp;750&nbsp;fs², because N-SF11's GVD falls steeply toward
      the infrared. Retune the sources and watch all three traces change together.</p>`,
    limitations: `<p>Only second-order dispersion is modelled. Real glass also has
      third-order and higher terms that reshape a pulse asymmetrically rather than simply
      widening it, and a real compressor is a grating, prism, or chirped-mirror assembly
      with its own higher-order dispersion, loss, and alignment sensitivity rather than a
      single signed number. The pulse is assumed to enter transform-limited; an input chirp
      would add to or subtract from the glass instead of simply being stretched by it. The
      autocorrelation curve is drawn from the inferred duration, not from a simulated
      scanning measurement, and absorption in the glass is not modelled at all.</p>`,
    citations: [],
    resources: [
      { label: 'RP Photonics Encyclopedia — Group Delay Dispersion', url: 'https://www.rp-photonics.com/group_delay_dispersion.html' },
      { label: 'RP Photonics Encyclopedia — Optical Autocorrelators', url: 'https://www.rp-photonics.com/autocorrelators.html' },
    ],
    related: ['pulsedlaser', 'glassrod', 'pulsecompressor', 'autocorrelator'],
  },
  {
    match: 'Prism compressor — undoing the chirp of a glass rod',
    title: 'Prism compressor',
    tagline: 'A 31 fs pulse stretched to 122 fs by 30 mm of N-BK7, and brought back to 31 fs by four Brewster prisms whose GDD comes from the traced ray paths.',
    html: `
      <p>Glass gives a pulse positive group delay dispersion: the red end of its spectrum
      travels faster than the blue, so the pulse leaves longer than it arrived. A prism
      pair gives the opposite sign without needing a lens or a grating. The first prism
      fans the colours out at slightly different angles; the second, cut and turned the
      same way but inverted, catches each colour where it has arrived and sends it on
      parallel to the others.</p>
      <p>Each colour leaves with the phase <span class="w">φ(ω) = ωP(ω)/c</span> of its
      optical path <span class="w">P</span>; its group delay is
      <span class="w">dφ/dω</span> and the GDD is <span class="w">d²φ/dω²</span>. What
      makes the pair's GDD negative is how that phase changes with frequency, not which
      colour's path happens to be longer: through the pair the blue colours have the
      <em>shorter</em> group delay and arrive before the red ones, the opposite of what glass
      does${cite(1)}.</p>
      <p>Fork, Martinez and Gordon showed that the optical path between the wavefronts
      through the two apices is simply <span class="w">P = l cos β</span>, with
      <span class="w">l</span> the distance between the apices and <span class="w">β</span>
      the angle between that line and each colour's ray. The GDD that follows from
      <span class="w">ωP/c</span> is negative and grows with <span class="w">l</span>, so
      the spacing <em>within</em> a pair sets it; pushing a prism further into the beam adds
      glass, and with it positive GDD, so insertion fine-tunes it. A second, mirror-image
      pair (or a mirror sending the light back through the first) gathers the colours back
      into one beam; between the two pairs the colours travel parallel, so that gap adds no
      GDD.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Three identical 31&nbsp;fs, 800&nbsp;nm transform-limited Gaussian sources, each
      measured by its own autocorrelator wired to a screen.</p>
      <p>The first arm is the reference. The second passes through 30&nbsp;mm of N-BK7, about
      +1&nbsp;340&nbsp;fs², and the pulse stretches to about 122&nbsp;fs. The third adds four
      N-SF10 prisms cut for Brewster's angle at 800&nbsp;nm, in two mirror-image pairs; within
      each pair the central ray crosses 161&nbsp;mm of air between the prisms, and their apices
      are 165.3&nbsp;mm apart. Nothing in the scene states their GDD: each
      colour of the pulse is traced through the glass and the air between, and the
      autocorrelator reads the GDD from the phases of those paths. Here they cancel the rod
      to within a fraction of a fs², and the pulse is back to 31&nbsp;fs.</p>
      <p>Select a prism and move it. Spreading the two prisms of a pair further apart along
      the beam (keeping every colour on their faces) adds negative GDD; moving the second
      pair as a whole further from the first changes nothing, since the colours are
      parallel there; pushing a prism into the beam adds the glass back. The screen of the
      third arm follows, and its inspector names where the GDD came from.</p>`,
    limitations: `<p>The duration is computed from the GDD alone: the prisms' third-order
      dispersion, which limits real compressors for very short pulses, is in the traced
      phase but not in the duration (the duration model line says so when it is large).
      The layout is two-dimensional, so the folded double pass of a lab compressor, where a
      mirror sends the beam back slightly lower and a D-shaped mirror picks it off, is
      drawn here as the equivalent four-prism line. Surface losses are a fixed fraction
      per face rather than the Fresnel loss at the actual angle and polarization. The pulse
      packets drawn along the beam still use each colour's glass GDD alone: after the
      prisms the drawn packet looks like a pulse of about 260&nbsp;fs, while the
      autocorrelator, which reads the GDD from the ray paths, gives 31&nbsp;fs. The
      recompression shows in the detector reading, not in the drawn packets.</p>`,
    citations: [
      { label: 'R. L. Fork, O. E. Martinez and J. P. Gordon, “Negative dispersion using pairs of prisms,” Opt. Lett. 9, 150–152 (1984)', url: 'https://materias.df.uba.ar/onla2020c2/files/2020/10/1984_Fork_OPtLett_Negative-dispersion-using-pairs-of-prisms.pdf' },
    ],
    resources: [
      { label: 'Wikipedia — Prism compressor', url: 'https://en.wikipedia.org/wiki/Prism_compressor' },
      { label: 'Light Conversion Optics Toolbox — Two prism compressor, an outside calculator to double-check a prism pair’s GDD and TOD', url: 'https://toolbox.lightcon.com/tools/prismpair' },
    ],
    related: ['prism', 'glassrod', 'pulsedlaser', 'autocorrelator', 'pulsecompressor'],
  },
  {
    match: 'Phase matching — doubling 800 nm in BBO',
    title: 'Phase matching: doubling 800 nm in BBO',
    tagline: 'A frequency-doubling crystal works at one angle: turn it by half a degree, or tune the laser, and the blue light goes.',
    html: `
      <p>A nonlinear crystal makes second-harmonic light all along its length.
      The contributions add up only if the harmonic travels in step with the
      light that drives it, and ordinary dispersion prevents that: blue light is
      slower than red. The slip is written as a phase mismatch Δk, and a crystal of
      length L makes sinc²(Δk·L/2) of what it would make in step${cite(1)}.</p>
      <p>A birefringent crystal offers a way out. In beta barium borate (BBO) the
      index of the extraordinary wave falls as its direction turns away from the
      optic axis. In type I phase matching the 800&nbsp;nm light is the
      ordinary wave and the 400&nbsp;nm light the extraordinary one, and at one
      angle, 29.2° with the measured indices${cite(2)}, the two have the same index.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A Ti:sapphire laser sends 1&nbsp;W of 100&nbsp;fs pulses at 800&nbsp;nm into
      0.5&nbsp;mm of BBO cut at 29.2°, a <a href="../../wiki/crystal/">crystal</a>
      with <em>Phase matching</em> switched on. The laser is polarized at 90°, out
      of the drawing plane, which makes it the ordinary wave. A dichroic
      separates the 400&nbsp;nm light.</p>
      <p>The crystal's efficiency is set to 0.5, its value in perfect step, and the
      400&nbsp;nm power meter reads 414&nbsp;mW: phase matching leaves 82.9&nbsp;%.
      Select the crystal to see why it is not all of it. The angle is right, Δk·L is
      only 0.167&nbsp;rad, but the crystal accepts 9.8&nbsp;nm of 800&nbsp;nm light
      and the edges of the pulse's spectrum lie outside it. Losing them also
      lengthens the pulse: the beam probe reads 88&nbsp;fs, where a very thin crystal
      gives 71&nbsp;fs.</p>
      <p>Things to try. Each starts from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>One change</th><th>400&nbsp;nm</th></tr></thead>
        <tbody>
          <tr><td>Turn the crystal by 0.3°</td><td>267&nbsp;mW</td></tr>
          <tr><td>Turn the crystal by 0.5°</td><td>107&nbsp;mW</td></tr>
          <tr><td>Laser polarization to 45°: half of the light can convert, and it counts twice</td><td>104&nbsp;mW</td></tr>
          <tr><td>Laser polarization to 0°</td><td>nothing</td></tr>
          <tr><td>Laser to 820&nbsp;nm</td><td>12.6&nbsp;mW</td></tr>
          <tr><td>Laser to 820&nbsp;nm and the crystal turned by −1.1° (358.9 in its Angle box): back in step</td><td>417&nbsp;mW</td></tr>
          <tr><td>Crystal length to 0.1&nbsp;mm: 71&nbsp;fs pulses</td><td>496&nbsp;mW</td></tr>
          <tr><td>Crystal length to 2&nbsp;mm: 339&nbsp;fs pulses</td><td>171&nbsp;mW</td></tr>
        </tbody>
      </table></div>
      <p>The last two lines are the choice behind every doubling crystal for short
      pulses. The 400&nbsp;nm light falls behind the 800&nbsp;nm light by 0.19&nbsp;ps
      per millimetre, so a long crystal stretches it.</p>`,
    limitations: `<p>The efficiency is a setting, not a prediction. A real crystal
      four times as long would, at low conversion, make up to sixteen times as much
      harmonic light from a narrow line; here the length only sets how sharply
      the light has to be in step, so a longer crystal can only read lower. The real
      efficiency also depends on the peak intensity and the focus, which are not
      computed.</p>
      <p>The walk-off of the 400&nbsp;nm light, 3.9° inside the crystal, is given
      in its panel and not drawn. Temperature, absorption and the crystal's own
      dispersion of the 800&nbsp;nm pulse are not modelled.</p>`,
    citations: [
      { label: 'R. W. Boyd, “The Nonlinear Optical Susceptibility,” chapter 1 of Nonlinear Optics, 3rd edition, Academic Press (2008)', url: 'https://doi.org/10.1016/B978-0-12-369470-6.00001-0' },
      { label: 'G. Tamošauskas, G. Beresnevičius, D. Gadonas and A. Dubietis, “Transmittance and phase matching of BBO crystal in the 3−5 μm range and its application for the characterization of mid-infrared laser pulses,” Optical Materials Express 8, 1410 (2018) — open access', url: 'https://doi.org/10.1364/OME.8.001410' },
    ],
    resources: [],
    related: ['crystal', 'pulsedlaser', 'dichroic', 'powermeter', 'hwp'],
  },
  {
    match: 'Optical isolator — isolation across a pulse spectrum',
    title: 'Optical isolator across a pulse spectrum',
    tagline: 'An isolator turns light by exactly 45° at one wavelength only: a short pulse, tens of nanometres wide, leaks back at the wings of its spectrum.',
    html: `
      <p>An optical isolator lets light through one way and blocks it the other.
      It is an input polarizer, a Faraday rotator that turns the polarization by
      45°, and an output polarizer at 45° to the first. Going forward the light
      arrives aligned with the output polarizer; coming back it is turned a
      further 45° in the same sense and reaches the input polarizer crossed,
      because the Faraday rotation is fixed by the magnet's field, not by the
      direction the light travels${cite(1)}.</p>
      <p>The rotation is the Verdet constant of the rotator's material times the
      field times the length, and the Verdet constant depends on wavelength: in
      terbium gallium garnet (TGG) it falls roughly as the inverse square of the
      wavelength${cite(2)}. An isolator is therefore built for one wavelength.
      Away from it the turn is wrong by an angle δ, the forward transmission
      falls as cos²δ and the backward leakage rises as sin²δ. A narrow laser line
      barely notices; a femtosecond pulse, whose spectrum is tens of nanometres
      wide, does.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A Ti:sapphire laser sends 1&nbsp;W of 15&nbsp;fs pulses at 800&nbsp;nm, a
      spectrum about 63&nbsp;nm wide, into an
      <a href="../../wiki/isolator/">optical isolator</a> from its output side,
      polarized along its output polarizer: the state in which a reflection of
      the forward beam comes back. The isolator is set to its physical model:
      TGG, designed for 800&nbsp;nm, with polarizers of 40&nbsp;dB extinction. A
      <a href="../../wiki/spectrometer/">spectrometer</a> behind it shows what
      gets through.</p>
      <p>The isolator's inspector gives its figures: a field-length product of
      0.0106&nbsp;T·m makes the turn 45° at 800&nbsp;nm, where the isolation is the
      polarizers' 40.0&nbsp;dB; at 768.6 and 831.4&nbsp;nm, half the pulse's
      bandwidth either side, it is only 22.0 and 23.2&nbsp;dB. The spectrometer
      reads 3.95&nbsp;mW, and its spectrum is two humps, at 761 and 836&nbsp;nm,
      with a hole at 800&nbsp;nm: what gets through is the light whose
      wavelength the isolator was not built for.</p>
      <p>Things to try. Each starts from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>One change</th><th>Spectrometer</th></tr></thead>
        <tbody>
          <tr><td>Isolator model to the ideal one-way gate</td><td>nothing</td></tr>
          <tr><td>Design wavelength to 780&nbsp;nm: the hole moves there</td><td>5.32&nbsp;mW</td></tr>
          <tr><td>Polarizer extinction to 30&nbsp;dB</td><td>4.85&nbsp;mW</td></tr>
          <tr><td>Laser pulse to 100&nbsp;fs, about 9&nbsp;nm wide</td><td>185&nbsp;µW</td></tr>
          <tr><td>Laser pulse to 1000&nbsp;fs, under 1&nbsp;nm wide</td><td>101&nbsp;µW</td></tr>
        </tbody>
      </table></div>
      <p>The last line is the isolator at its best: 1&nbsp;W × 10⁻⁴, the
      40&nbsp;dB of its polarizers. The 15&nbsp;fs pulse gets through 39 times
      more.</p>`,
    limitations: `<p>The pulse is sent into the isolator backwards rather than
      reflected after a forward pass. A beam that has crossed the isolator
      forward leaves in a state that differs very slightly from one wavelength to
      another; the app carries a beam's polarization as one state, the average
      over its spectrum, and past a second pass through a Faraday element it
      says the result is not computed. Light arriving along the output
      polarizer is what a reflection of the forward beam is, so the leak is the
      same, computed exactly. The light that gets through also leaves in a state
      that varies across its spectrum (along the input polarizer at the wings,
      across it at the centre, where only the polarizers' leak passes), which the
      spectrometer's card says; its duration is not computed.</p>
      <p>The isolator's rotator uses the Verdet constant of one TGG sample at room
      temperature, measured between 500 and 1100&nbsp;nm; other samples read up to
      about 19&nbsp;% higher, which moves the figures away from the design
      wavelength. The polarizers are ideal apart from their extinction, which is
      the same at every wavelength, and absorption, thermal effects at high power
      and the rotator's dispersion of the pulse are not modelled.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Faraday Isolators', url: 'https://www.rp-photonics.com/faraday_isolators.html' },
      { label: 'D. Vojna, O. Slezák, A. Lucianetti and T. Mocek, “Verdet constant of magneto-active materials developed for high-power Faraday devices,” Applied Sciences 9, 3160 (2019) — open access (CC BY 4.0)', url: 'https://doi.org/10.3390/app9153160' },
    ],
    resources: [],
    related: ['isolator', 'faraday', 'pulsedlaser', 'spectrometer', 'bs', 'mirror'],
  },
  {
    match: 'Optical parametric oscillator — ring cavity, element by element',
    title: 'Optical parametric oscillator',
    tagline: 'A synchronously pumped singly resonant OPO in a bow-tie ring: green pump photons split into an 800 nm signal and a 1588 nm idler.',
    html: `
      <p>An optical parametric oscillator makes new colours of coherent light without a
      laser transition. Inside a crystal with a χ⁽²⁾ nonlinearity, a pump photon splits
      into two lower-energy photons, the <em>signal</em> and the <em>idler</em>, whose
      frequencies add up to the pump's. Which pair appears is chosen by phase matching,
      so turning the crystal or changing its temperature tunes the output${cite(1)}.</p>
      <p>Energy conservation fixes the idler once the signal is chosen, and because the
      two are made in equal numbers of photons, the higher-energy signal carries the
      larger share of the generated power:</p>
      <div class="formula"><span class="w">1/λ<sub>p</sub> = 1/λ<sub>s</sub> + 1/λ<sub>i</sub></span>
        <div class="caption">Pumped at 532 nm with an 800 nm signal, the idler is at 1588 nm.</div></div>
      <div class="formula"><span class="w">P<sub>s</sub> / P<sub>i</sub> = λ<sub>i</sub> / λ<sub>s</sub></span>
        <div class="caption">Equal photon numbers: the 800 nm signal takes 66.5 % of the generated power and the 1588 nm idler 33.5 %.</div></div>
      <p>A single pass through the crystal gives little gain, so the crystal sits in a
      cavity that feeds one of the waves back. In a <strong>singly resonant</strong>
      OPO only that wave, here the signal, is reflected by the mirrors; the pump and
      idler pass straight through their coatings. Oscillation starts once the round-trip
      gain beats the round-trip loss, which is why an OPO has a pump threshold, and
      driven well above it the pump is depleted and the generated waves can start to
      convert back${cite(2)}.</p>
      <p>Here the cavity is a four-mirror <strong>bow-tie ring</strong>. In this singly
      pumped, co-propagating phase-matched configuration, parametric gain favours the signal
      travelling with the pump, selecting one circulation direction around the ring${cite(1)}. The mirror after the crystal is the output
      coupler: its coating reflects most of the signal and transmits the rest together with
      the pump and idler, so all three leave collinearly and are separated outside. A real
      ring resonator still requires a suitable mode, mirror curvatures, coatings and cavity
      length.</p>
      <p>With a mode-locked pump the crystal only has gain while a pump pulse is inside it,
      so the resonator is <strong>synchronously pumped</strong>: its round trip takes exactly
      one pump period, and a signal pulse that leaves the crystal comes round to meet the
      next pump pulse and is amplified again${cite(1)}. For a ring that fixes the perimeter,
      <span class="w">c / f<sub>rep</sub></span> — strictly the group optical path, so a
      dispersive crystal makes the real ring slightly shorter.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 532 nm, 2 ps, 80 MHz pump drives a χ⁽²⁾ crystal between M1 and M2, the lower
      pair of a bow-tie ring completed by M3 and M4. All four are band reflectors for the
      650–950 nm signal band and transmit the pump and idler, and every one is met at a 12°
      angle of incidence. The signal runs M2 → M3 → M4 → M1 → crystal, crossing itself
      between the upper and lower pairs. The perimeter is exactly
      <span class="w">c / 80 MHz = 3747.4 mm</span>, a 12.5 ns round trip equal to the pump
      period; the crystal is a thin surface, so the whole path is air. Because of that, the
      animated packets of successive round trips overlap instead of forming offset
      clusters. The schematic view still draws several illustrative packets around the ring
      at a fixed fraction of the pulse spacing; the physical view shows the true
      pump-period spacing. The overlap follows from the length ratio, not from a simulated
      synchronisation or gain process. M2 is the output coupler: it reflects 80 % of
      the signal band and transmits the rest, so signal, idler and residual pump leave
      together; a longpass and a shortpass dichroic then separate them. Beam probes read
      the wavelength of the pump, the signal circulating on the upper arm, and each
      separated output: idler, signal and residual pump.</p>
      <p>The crystal is set to a 532 nm pump and an 800 nm signal, so the inspector shows
      the idler at 1588 nm. It converts a fixed 30 % of the pump: 19.95 % becomes signal
      and 10.05 % idler. The idler detector reads that 10.05 % in one pass. The signal
      leaks through M2 on every round trip, each time with 80 % of the power it had on the
      one before. The tracer follows the first round trips and sums the rest of that series
      in closed form, so the signal detector reads the whole 19.95 %. Those are successive
      round trips of one launched signal,
      not amplified passes: the tracer does not add gain from later pump pulses. It also
      launches the signal only in the pump's direction and does not calculate the gain
      competition that selects that direction. The signal is authored with the same frequency
      (wavenumber) FWHM as the pump, a heuristic, which is about 0.47 nm at 800 nm; the idler width is derived from pump and signal, and the output pulses
      keep the pump's duration; all are illustrative, not one instrument's.</p>
      <p>Things to try: move the signal wavelength and watch the idler follow; lower M2's
      in-band reflectivity and more of the signal leaves on each round trip; or tune the pump more
      than 1 nm away from 532 nm and the oscillator goes dark.</p>`,
    limitations: `<p>This is a phenomenological OPO. The crystal converts a fixed fraction of
      the pump on its first pass: there is no threshold, gain, build-up or back-conversion,
      and phase matching is not calculated, so turning or heating the crystal does nothing.
      The signal output is a finite sum of traced leaks, not a steady state, and changing
      the ring's length does not detune anything — in a real synchronously pumped OPO it
      shifts the signal and can stop oscillation. Ring cavities usually use curved mirrors
      to focus into the crystal; these four are drawn flat. The pump is a
      single axial ray, so only the chief-ray routing is shown, with no mode, focus or beam
      overlap. Mirror coatings switch perfectly at their band edges and do not depend on
      angle.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Optical Parametric Oscillators', url: 'https://www.rp-photonics.com/optical_parametric_oscillators.html' },
      { label: 'A. Berrou, J.-M. Melkonian, M. Raybaut, A. Godard, E. Rosencher, M. Lefebvre, “Specific architectures for optical parametric oscillators,” C. R. Physique 8, 1162–1173 (2007)', url: 'https://doi.org/10.1016/j.crhy.2007.09.012' },
    ],
    resources: [],
    related: ['crystal', 'dichroic', 'mirror', 'pulsedlaser', 'detector'],
  },

  {
    match: 'Synchronously pumped picosecond OPO',
    title: 'Synchronously pumped picosecond OPO',
    tagline: 'A frequency-doubled 1032 nm picosecond laser pumps a cavity whose round trip lasts one pump period, giving an 800 nm signal.',
    html: `
      <p>An optical parametric oscillator feeds one of its two generated waves back through
      a χ⁽²⁾ crystal so that it keeps being amplified. With a mode-locked pump the
      crystal only has gain while a pump pulse is inside it, and between pulses there is
      none${cite(1)}.</p>
      <p><strong>Synchronous pumping</strong> makes the cavity's round-trip time equal one
      pump period. A signal pulse leaves the crystal, travels once around the
      resonator and arrives back just as the next pump pulse does, so it is amplified on
      every pass. For a pump at repetition rate <span class="w">f<sub>rep</sub></span> the
      round trip must take <span class="w">1/f<sub>rep</sub></span>: a one-way optical path
      of <span class="w">c / (2 f<sub>rep</sub>)</span>, 1.87 m at 80 MHz. Strictly this is
      the <em>group</em> optical path, so a dispersive crystal inside the cavity makes the
      mirrors sit a little closer together than that distance.</p>
      <p>Frequency-doubled mode-locked lasers can pump picosecond OPO sources for coherent
      Raman imaging, which needs two synchronised colours. Near-transform-limited pulses of
      a few picoseconds can provide bandwidths comparable to many molecular Raman bands,
      balancing spectral selectivity against peak intensity${cite(2)}. A singly resonant
      cavity reflects only the signal band: the pump enters through one of its mirrors, the
      idler and residual pump leave through another, and a fraction of the signal leaves
      through the output coupler on every round trip.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>The scene is an illustrative layout with illustrative settings, representative of
      picosecond OPOs of this kind rather than any one instrument or publication. A 1032 nm, 2 ps, 80 MHz
      laser is frequency-doubled in an SHG crystal that converts half of it to 516 nm. A
      shortpass dichroic sends the residual 1032 nm fundamental up to a dump and passes the
      green pump on to the OPO; in coherent Raman sources that fundamental can instead serve
      as a third synchronised beam.</p>
      <p>The green pump enters a Z-shaped cavity, M3 → F1 → M1 → crystal → M2 → M4, whose
      one-way path is exactly <span class="w">c / (2 × 80 MHz) = 1873.7 mm</span> — a round
      trip of 12.5 ns, the pump period. Every fold is at a 12° angle of incidence, so the
      beam turns back on itself as it does on real cavity mirrors, and one flat fold, F1,
      keeps the long arm on the page. The crystals are thin surfaces, so the whole path is
      air and group and geometric lengths coincide. M1 and M2 are band reflectors that
      return the 650–950 nm signal band and transmit the pump and idler. The pump enters
      through M1; the idler and residual pump leave together through M2 and are separated by
      a dichroic outside the cavity. M4 is an output coupler reflecting 90 % of the
      signal.</p>
      <p>The OPO crystal is set to a 516 nm pump and an 800 nm signal, placing the idler at
      1453.5 nm. The SHG crystal makes the green pulses √2 shorter than the
      laser's, 1.41 ps. The signal is authored with a 10 cm⁻¹ FWHM (0.64 nm) and 1.414 times the
      green pump's duration, 2 ps, a time–bandwidth product of 0.60, longer than the 1.47 ps its bandwidth allows;
      its pulses are therefore set as <em>positively chirped</em>, a transform-limited pulse
      carrying the dispersion that stretches it to 2 ps, which a pulse compressor on the
      output could remove. That is an authored assumption, not a result of the cavity. The
      idler width, about 3.0 nm, is derived from pump and signal as uncorrelated Gaussians. Beam probes read the wavelength of the
      1032 nm fundamental, the 516 nm pump, the signal circulating in the long arm and the
      residual pump, and spectrum probes show the separated idler and signal.</p>
      <p>The OPO crystal removes a fixed, illustrative 35 % of the green pump, its authored pump depletion. By photon
      energy that is 22.6 % of the green as signal and 12.4 % as idler — 11.3 % and 6.2 % of
      the 1032 nm laser, which is what the detectors read against. The idler detector reads
      its 6.2 % in one pass. The signal leaks through the output coupler on every round
      trip, each time with 90 % of the power it had on the one before; the tracer follows
      the first round trips and sums the rest of that series in closed form, so the signal
      detector reads the whole generated 11.3 %. That is the average output of a pump
      pulse train within this model, which has no gain, not a steady-state prediction of
      a real OPO.</p>`,
    limitations: `<p>This is a phenomenological OPO, not a cavity simulation. Both crystals
      convert a fixed fraction on a single pass; there is no threshold, gain, build-up or
      saturation, and changing the cavity length does not detune anything — in a real
      synchronously pumped OPO it shifts the signal and can stop oscillation. The signal
      output is the sum of one launched signal's leaks through the output coupler,
      without amplification by later pump pulses. The SHG crystal is taken as thin and
      perfectly phase-matched at low conversion: its harmonic is √2 wider in frequency than
      the laser, about 10.4 cm⁻¹, and √2 shorter. A long crystal, or the 50 % conversion
      set here, would change both.</p>
      <p>Drawing concessions: M1 and M2 are drawn flat. Synchronously pumped cavities
      commonly focus into the crystal with curved mirrors, but the workbench's curved
      mirrors are not wavelength-selective. Many picosecond OPOs couple signal and idler out
      collinearly; here the idler leaves through M2. The pump is a single axial ray, so the
      scene shows chief-ray routing only, with no focus, waist, resonator mode or beam
      overlap. Crystal lengths, temperature tuning and intracavity dispersion are not
      modelled, and the output widths, durations, output coupling and conversion fractions
      are authored.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Optical Parametric Oscillators', url: 'https://www.rp-photonics.com/optical_parametric_oscillators.html' },
      { label: 'K. Kieu, B. G. Saar, G. R. Holtom, X. S. Xie, F. W. Wise, “High-power picosecond fiber source for coherent Raman microscopy,” Optics Letters 34, 2051–2053 (2009)', url: 'https://doi.org/10.1364/OL.34.002051' },
    ],
    resources: [],
    related: ['crystal', 'dichroic', 'mirror', 'pulsedlaser', 'probe'],
  },
  {
    match: 'Finding time zero — sum frequency of two beams',
    title: 'Finding time zero — sum frequency of two beams',
    tagline: 'Two colours in one crystal: the second harmonics are always there, and the line between them appears only when the pulses coincide.',
    html: `
      <p>Two beams that have to work together — a pump and a probe, the two colours of a
      coherent Raman source, an amplifier and its seed — must reach the sample at the same
      instant. Position is easy to see; timing is not. A picosecond of error is 0.3 mm of
      path, and nothing on the table shows it.</p>
      <p><strong>A χ⁽²⁾ crystal can show it.</strong> The same second-order polarization that
      doubles a beam also sums two of them: both processes are allowed by the one
      susceptibility, though whether each is <em>observable</em> in a given setup depends on
      the wavelengths, the polarizations, the crystal's orientation and the detection. What
      does not depend on the setup is the timing: doubling needs one beam and happens
      whatever the delay, while mixing is instantaneous and needs both pulses inside the
      crystal at once. So the spectrum behind the crystal has a fixed reference and a
      variable peak — two second harmonics that sit where they are, and a third peak between
      them that appears only as the delay approaches zero${cite(1)}.</p>
      <p>That is the standard bench recipe. Focus both beams into one crystal, look at the
      spectrum, and scan the delay until the third line appears. Its peak is
      <strong>time zero</strong>, and its width is the cross-correlation of the two pulses.
      The beams must be synchronous on every shot, so they come from one locked source or
      from oscillators locked to a common clock. Sum-frequency mixing between two such beams
      is a working technique in its own right, used to reach wavelengths neither beam
      has${cite(2)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 1032 nm and a 790 nm laser, both 200 fs at 80 MHz, are combined on a shortpass
      dichroic and focused into one crystal by a 150 mm lens that sits one focal length in
      front of it. A shortpass dichroic behind the crystal dumps the two fundamentals, so
      the spectrometer sees only what the crystal made: <strong>516 nm</strong> and
      <strong>395 nm</strong>, the two second harmonics, and — at time zero —
      <strong>447.5 nm</strong>, their sum frequency. The peaks are those of
      ideal Gaussian pulses in a thin crystal, not of a calculated phase matching: each
      harmonic is √2 wider in frequency than its own beam, and the mixed peak is given the
      two inputs' widths added in quadrature, so that all three can be read on one intensity
      axis.</p>
      <p><strong>The delay.</strong> The 1032 nm beam is folded down onto the combiner and
      so carries 200 mm of path the other arm does not have. The delay line in the 790 nm
      arm is set to exactly that, so the two pulses reach the crystal together and the
      example opens with the third line present: the crystal's <em>Two-beam mixing</em>
      readout says 0 fs apart, 100 % temporal overlap. A real mechanical stage carries a
      fold, so moving it by Δx changes the path by <span class="w">2Δx</span>; this delay
      line adds its ΔL directly.</p>
      <p><strong>Scanning it.</strong> Retune the delay line and watch the spectrum. At
      0.02 mm — 67 fs — the sum-frequency peak keeps 86 % of its height; at 0.06 mm, 200 fs,
      a quarter; at 0.2 mm it is gone and the readout says the pulses are 667 fs apart. Throughout, <em>the two second harmonics do
      not move at all</em>, which is what makes the third line a measurement rather than a
      brightness change. For two Gaussians of FWHM τ₁ and τ₂ arriving Δt apart, the line
      follows <span class="w">exp(−4 ln2 Δt² / (τ₁² + τ₂²))</span>. That 2 % floor is where
      the drawing stops, not a physical edge: Gaussian pulses never stop overlapping
      abruptly.</p>
      <p>Both lasers are set to 80 MHz, and the scene <em>assumes they are locked to one
      clock</em> — two sources that merely share a nominal rate would drift through each
      other, and equal numbers in the inspector do not by themselves establish
      synchronisation. This model mixes only trains at the same repetition rate. Difference-frequency generation is a checkbox on
      the crystal, left off here because its 3.4 µm line falls outside the range this bench
      would look at.</p>`,
    limitations: `<p>The crystal gates mixing on arrival time and nothing else. There is no
      phase matching, so the polarizations, crystal cut and angle each process would need
      are absent. This idealised χ⁽²⁾ proxy enables every beam's own second harmonic and
      every pair's sum frequency at once; their relative strengths, and whether all three
      would be visible together in any particular crystal and geometry, are not predicted
      here. A bench normally aligns for the line it wants. The reverse reading is not safe either — on a real
      bench a missing sum-frequency peak can mean a polarization, angle or overlap problem
      rather than a timing one. The focusing lens is drawn because a real setup
      focuses, but the overlap of the two foci is not calculated, and neither is the
      conversion's dependence on intensity: each harmonic is an authored 30 % of its beam
      and the mixed peak 30 % of what doubling leaves of <em>both</em> beams, scaled by the
      temporal overlap: 0.30 in each harmonic and 0.42 in the sum frequency, for two equal
      beams. That proportion is a drawing convention chosen so the three peaks sit in the
      same range, as they do on a bench, rather than a calculated efficiency: both beams
      contribute the same fraction of themselves, which is not the photon-energy-weighted
      depletion a real stage would show. The workbench caps authored conversion fractions at
      60 %, which is a conservative application limit rather than a physical one.
      Holding the two second harmonics fixed while the mixed peak rises is the
      weak-conversion convention this model draws; a strongly depleted experiment would show
      them change too.</p>
      <p>The drawn width of the correlation is therefore a timing proxy built from the two
      authored pulse durations, not a measurement: it cannot be used to retrieve a pulse
      width the way a real cross-correlation can, and it assumes ideal Gaussian envelopes
      with no dispersion between the arms. The two beams are drawn as single chief rays with
      no beam size, and the delay line is an ideal added path with no alignment or beam
      walk.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Autocorrelators', url: 'https://www.rp-photonics.com/autocorrelators.html' },
      { label: 'R. Quintero-Torres, J. L. Domínguez-Juárez, “Green-Yellow-Orange-Red Spectral Range with Sum-Frequency Generation Using BIBO Crystal Pumped with an Optical Parametric Amplifier,” Photonics 7, 91 (2020)', url: 'https://doi.org/10.3390/photonics7040091' },
    ],
    resources: [],
    related: ['crystal', 'delayline', 'dichroic', 'pulsedlaser', 'probe'],
  },
  {
    match: 'Near infrared supercontinuum in YAG',
    title: 'Near infrared supercontinuum in YAG',
    tagline: 'Femtosecond pulses in a bulk crystal broaden into a continuum; the red side of a 1035 nm pump in YAG is a ready near-infrared band.',
    html: `
      <p>Focus intense femtosecond pulses into a transparent crystal and, above the critical
      power for self-focusing, the beam collapses into a filament whose self-phase
      modulation broadens the spectrum across hundreds of nanometres on both sides of the
      pump. Bulk crystals do this with no fiber to couple into and little alignment. Where
      the spectrum ends depends on the medium and the pump: intensity clamping ties the blue
      cut-off mostly to the bandgap and the material's dispersion, and the red side grows
      with the pump wavelength, a looser focus and a longer medium${cite(1)}.</p>
      <p>YAG is a good match for Yb lasers. Its large nonlinear index starts a continuum at
      sub-µJ energies, and pumped in the near infrared it gives more infrared light than
      sapphire${cite(1)}. That red side is useful on its own: Vernuccio and co-workers pumped
      a 10 mm YAG plate with 1035 nm, 270 fs pulses at 2 MHz, kept the red lobe with a
      longpass filter, and used 1050–1300 nm as the broadband Stokes of a fingerprint
      multiplex CARS microscope, alongside an etalon-narrowed pump, a prism compressor and a
      delay line${cite(2)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 1035 nm, 270 fs, 2 MHz laser is focused by a 100 mm lens into a crystal in
      <em>Supercontinuum</em> mode with YAG as the medium, and a second lens recollimates the
      output. The crystal's band is estimated from the pump that arrives: no YAG reference is at
      1035 nm, so each edge is interpolated between its own neighbours — the blue edge between
      the 800 nm and 1.1 µm references, the red edge between 800 nm and 2 µm — giving about
      <strong>506–1776 nm</strong>. The 2 µm red edge was limited by the detector, which is why
      the crystal's <em>Continuum</em> readout notes that the spectrum can reach further.</p>
      <p>A longpass dichroic at 1050 nm reflects the residual pump and the visible side of the
      continuum to one spectrometer and transmits the red side. A bandpass then selects
      <strong>1050–1300 nm</strong>, and the second spectrometer and its screen show that band.
      The upper edge is an authored selection: a longpass alone would pass everything out to
      1776 nm. Change the laser's wavelength or the crystal's medium and the band follows;
      pump fused silica at 1035 nm, outside the reference data this estimate includes, and the
      crystal draws no continuum and asks for a manual range.</p>`,
    limitations: `<p>The continuum is a flat band between estimated edges, not a model of
      filamentation or self-phase modulation. The edges are interpolated between reference
      spectra from single experiments and summaries with different focusing, energies,
      durations and crystal lengths, so they illustrate rather than predict. The 10 mm plate
      length is drawn for context and does not enter the estimate, and neither do the focus,
      pulse energy or duration; whether the pump exceeds the critical power, and the damage
      threshold, are not checked. The converted fraction is authored, and the spectral shape,
      the continuum's chirp and its pulse duration are not calculated.</p>
      <p>The rest of the multiplex CARS bench — the pump etalon, the prism compressor for the
      continuum, the delay, the sample and the CARS detection — is not drawn. The specimen model
      draws CARS as a single line and does not evaluate a broadband Stokes spectrum against
      Raman resonances, so it cannot produce a multiplex CARS spectrum.</p>`,
    citations: [
      { label: 'A. Dubietis, G. Tamošauskas, R. Šuminas, V. Jukna, A. Couairon, “Ultrafast supercontinuum generation in bulk condensed media,” Lithuanian Journal of Physics 57, 113–157 (2017)', url: 'https://www.lmaleidykla.lt/ojs/index.php/physics/article/view/3541' },
      { label: 'F. Vernuccio, A. Bresci, B. Talone, A. de la Cadena, C. Ceconello, S. Mantero, C. Sobacchi, R. Vanna, G. Cerullo, D. Polli, “Fingerprint multiplex CARS at high speed based on supercontinuum generation in bulk media and deep learning spectral denoising,” Optics Express 30, 30135–30148 (2022)', url: 'https://doi.org/10.1364/OE.463032' },
    ],
    resources: [],
    related: ['crystal', 'pulsedlaser', 'lens', 'dichroic', 'filter', 'spectrometer'],
  },
  {
    match: 'Hollow core pulse compressor',
    title: 'Hollow-core pulse compressor',
    tagline: 'A gas-filled capillary broadens the spectrum of an intense pulse; a negative-GDD compressor then makes it shorter — and an autocorrelator shows how far its reading can be trusted.',
    html: `
      <p>A pulse cannot be shorter than its spectrum allows, so compressing an intense
      femtosecond pulse starts by giving it more bandwidth. Focused into a hollow glass
      capillary filled with a noble gas, the pulse travels as a guided mode over a metre or so
      at high intensity, and self-phase modulation adds new frequencies on both sides of the
      carrier — red on the rising edge, blue on the falling one. The capillary guides the light
      without the damage a solid fiber would suffer at millijoule energies, and the gas pressure
      tunes both the nonlinearity and the dispersion. The broadened, positively chirped pulse
      is then compressed by negative group-delay dispersion — chirped mirrors or a prism pair —
      into a pulse several times shorter than the input${cite(1)}.</p>
      <p>The guided mode loses light to the wall. For a smooth dielectric capillary the loss of
      the fundamental mode falls with the cube of the core radius and rises approximately with
      the square of the wavelength — the wall's dispersion adds a smaller factor — which is why
      compressors use wide cores${cite(2)}. The argon's
      refractive index and Kerr coefficient come from measurements${cite(3, 4)}.</p>
      <p>Measuring the result is its own problem. An intensity autocorrelator records the
      correlation of the pulse with itself, which is wider than the pulse by a factor set by
      the pulse's shape — √2 for a Gaussian, 1.543 for sech². The instrument cannot know that
      shape, so its reading is only as good as the shape the user assumes.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 800 nm, 100 fs, 30 µJ laser at 1 kHz is coupled into a 1 m capillary with a
      250 µm core and 2 bar of argon. The capillary propagates the complex pulse envelope
      numerically — its dispersion, its Kerr self-phase modulation and its loss, 0.615 dB/m
      computed for a smooth silica wall at this core and wavelength. Select the gold cable to see
      the coupled energy, the nonlinear phase (about 2 rad) and the computed output.</p>
      <p>A 10&nbsp;% tap sends part of the output to one <strong>autocorrelator</strong> before
      compression; the rest goes through a −650&nbsp;fs² compressor to a second. Each screen
      draws the numerical intensity autocorrelation of the computed pulse and reports the
      duration the way a real instrument does: the trace's width divided by the Gaussian
      factor. Beside it, <em>SIM</em> is the simulated pulse's intensity FWHM — model knowledge
      a real autocorrelator does not have, shown here for comparison. Before compression the
      pulse is still close to Gaussian, and the reading is right to about 1&nbsp;%:
      <strong>101 fs</strong> for a 102 fs pulse. After compression the pulse carries the wings
      self-phase modulation leaves behind, its own autocorrelation ratio is 1.64 rather than
      1.41, and the Gaussian assumption reads <strong>54 fs</strong> for a pulse that is really
      <strong>47 fs</strong> — 16&nbsp;% long. Switch an autocorrelator's assumed shape to sech²
      and it reads 50 fs, closer but still not exact.</p>
      <p>Try the controls on the cable and the laser: pressure 0 for no gas, Kerr off for purely
      linear propagation, a smaller core for more nonlinearity and far more loss, or 1&nbsp;W of
      average power — beyond the solver's bounds, where the light continues with argon's linear
      dispersion only and every readout downstream says so. Tune the compressor: for these
      settings, about −650&nbsp;fs² gives the shortest computed pulse.</p>`,
    limitations: `<p>The capillary is a single-mode model with second-order dispersion, the
      Kerr effect and loss. It has no ionization, higher-order dispersion, higher modes, wall
      resonances, Raman response or self-steepening, and its effective area is the Gaussian
      approximation of the capillary mode, which makes the nonlinearity about 16&nbsp;% stronger
      than the exact mode would. The loss is the ideal straight-capillary value at the carrier
      wavelength, applied to the whole broadened spectrum. The compressor is a lumped GDD, not a
      traced pair of chirped mirrors or prisms. The layout is illustrative, not the
      reconstruction of a particular experiment.</p>
      <p>The autocorrelators compute the intensity autocorrelation of the pulse envelope; they
      do not model the second-harmonic crystal, its phase-matching bandwidth or the detector.
      Cross-correlation of two computed envelopes is not modelled.</p>`,
    citations: [
      { label: 'M. Nisoli, S. De Silvestri, O. Svelto, “Generation of high energy 10 fs pulses by a new pulse compression technique,” Applied Physics Letters 68, 2793–2795 (1996)', url: 'https://doi.org/10.1063/1.116609' },
      { label: 'E. A. J. Marcatili, R. A. Schmeltzer, “Hollow metallic and dielectric waveguides for long distance optical transmission and lasers,” Bell System Technical Journal 43, 1783–1809 (1964)', url: 'https://doi.org/10.1002/j.1538-7305.1964.tb04108.x' },
      { label: 'E. R. Peck, D. J. Fisher, “Dispersion of argon,” Journal of the Optical Society of America 54, 1362–1364 (1964)', url: 'https://doi.org/10.1364/JOSA.54.001362' },
      { label: 'S. Zahedpour, J. K. Wahlstrand, H. M. Milchberg, “Measurement of the nonlinear refractive index of air constituents at mid-infrared wavelengths” (2015), Table 1', url: 'https://arxiv.org/abs/1509.02232' },
    ],
    resources: [],
    related: ['fiber', 'pulsecompressor', 'autocorrelator', 'pulsedlaser', 'display'],
  },
  {
    match: 'Wavelength combining and separation — dichroic mirrors',
    title: 'Wavelength combining and separation',
    tagline: 'Three lasers put on one axis by two dichroic mirrors, then taken apart again by the same two coatings: colour used as a routing label.',
    html: `
      <p>Two mutually incoherent beams of the same colour and polarization cannot
      be merged onto one axis without losing power: a 50:50 beamsplitter that
      overlaps them sends half of each the wrong way. (Two beams locked in phase
      can be — that is coherent beam combining, and it needs the phase held.)
      Two beams of <em>different</em> colour can, with no phase to hold, because
      a mirror can be made to tell them apart. A dichroic mirror is a multilayer
      interference coating that reflects one wavelength band and transmits
      another, with almost nothing absorbed${cite(1)}. Put it at 45° where a
      second laser crosses the first, and both leave along the same line.</p>
      <p>The trick chains. Each further dichroic transmits everything already
      on the axis and reflects one more colour onto it, which is how the laser
      combiners that feed confocal microscopes and flow cytometers are built,
      and — with gratings or many more, much narrower filters — how
      wavelength-division multiplexing puts tens of channels into one optical
      fibre${cite(2)}. The same idea scales power as well as channel count:
      combining many lasers of slightly different wavelength onto one axis
      raises the brightness beyond what any single emitter gives, which is
      spectral beam combining${cite(3)}.</p>
      <p>Run backwards, the same coatings separate. A beam carrying several
      colours meets the dichroics in turn and each one peels off its own band —
      the detection side of a multicolour fluorescence microscope, or the
      demultiplexer at the far end of the fibre.</p>
      <p>What limits a real system is the edge. A coating's transition from
      reflecting to transmitting has a finite width, it moves to shorter
      wavelengths as the angle of incidence grows, and at 45° it sits at
      different wavelengths for s- and p-polarized light${cite(1)}. Colours
      therefore have to be spaced further apart than the edge is wide, and
      every extra dichroic adds a little loss and a little leakage to every
      channel that passes it.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Three CW lasers — 640, 561 and 488&nbsp;nm — are combined by two
      long-pass <a href="../../wiki/dichroic/">dichroic mirrors</a>. The 640&nbsp;nm
      beam starts on the axis. The first dichroic, with its edge at 600&nbsp;nm,
      transmits it and reflects the 561&nbsp;nm beam arriving from the side; the
      second, with its edge at 525&nbsp;nm, transmits both and reflects the
      488&nbsp;nm beam. From there on the three colours are one beam.</p>
      <p>A 10% pick-off sends a sample of that shared beam to a spectrometer,
      whose screen shows the three lines together. The rest meets the same two
      edges in the opposite order: 525&nbsp;nm takes the blue off first, 600&nbsp;nm
      takes the yellow, and the red continues straight on. Each detector reads
      0.9 of one laser, at one wavelength.</p>
      <p>Things to try. Select the first separating dichroic and drag its edge
      below 488&nbsp;nm: the blue is no longer reflected there, travels on, and
      arrives at the 561&nbsp;nm port together with the yellow. Do the same to the
      dichroic that brings the 488&nbsp;nm laser in and that laser never joins
      the axis at all — it goes straight through its own combiner. Change a
      laser's wavelength across an edge and it changes port.</p>`,
    limitations: `<p>The dichroic here is an ideal step: everything on one side
      of the edge is reflected, everything on the other is transmitted, and nothing
      is lost. The edge does not shift with the angle of incidence or the polarization,
      and it has no width, so there is no leakage between ports and no minimum channel
      spacing. A real combiner has all three, and they are usually what sets how many
      colours it can carry.</p>
      <p>Coating absorption, ghost reflections from the uncoated face, and the small
      sideways displacement a beam picks up crossing a tilted plate are not modelled
      either. The combined colours are drawn as one beam but stay incoherent with each
      other: this is power routing, not interference.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Dichroic Mirrors', url: 'https://www.rp-photonics.com/dichroic_mirrors.html' },
      { label: 'Wikipedia — Wavelength-division multiplexing', url: 'https://en.wikipedia.org/wiki/Wavelength-division_multiplexing' },
      { label: 'T. Y. Fan, “Laser beam combining for high-power, high-radiance sources,” IEEE Journal of Selected Topics in Quantum Electronics 11, 567–577 (2005)', url: 'https://doi.org/10.1109/JSTQE.2005.850241' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Spectral Beam Combining', url: 'https://www.rp-photonics.com/spectral_beam_combining.html' },
      { label: 'RP Photonics Encyclopedia — Coherent Beam Combining', url: 'https://www.rp-photonics.com/coherent_beam_combining.html' },
    ],
    related: ['dichroic', 'cwlaser', 'bs', 'spectrometer', 'detector', 'display'],
  },
  {
    match: 'Polarization send–return separation — PBS and quarter wave plate',
    title: 'Polarization send–return separation',
    tagline: 'A polarizing beamsplitter and a quarter-wave plate send light out and take the reflection off at a different port, without the 75% loss of a plain beamsplitter.',
    html: `
      <p>Many instruments send a beam out and want the light that comes back
      along the same line: a disc reader, a reflectance microscope, a
      displacement interferometer, a double-passed modulator. A plain 50:50
      beamsplitter does it, but wastefully — half the light is lost on the way
      out and half of the return on the way back, so at best a quarter of the
      power reaches the detector, and another quarter goes straight back into
      the laser.</p>
      <p>Polarization does it without the loss. A polarizing beamsplitter (PBS)
      transmits one linear polarization and reflects the orthogonal one. Send
      the transmitted polarization through a quarter-wave plate with its axis at
      45° and it becomes circular. On reflection the handedness reverses, and
      the second pass through the same plate turns it back into linear light —
      but rotated by 90°. Two passes through a quarter-wave plate are one pass
      through a half-wave plate${cite(1)}. The return is now the polarization
      the PBS reflects, so it leaves by the side port instead of retracing its
      way to the source.</p>
      <p>The arrangement is the standard way to double-pass an acousto-optic
      modulator, where the return has to be separated from an input it exactly
      overlaps${cite(2)}, and it is the reason a quarter-wave plate sits in front
      of the objective in an optical pickup.</p>
      <p>It is not an optical isolator, although it is often used as one. It
      works only if the target hands the polarization back as it received it. A
      surface that depolarizes, or anything birefringent in the double-passed
      path, returns some light in the original polarization, and that part goes
      back to the laser. A Faraday isolator rotates the polarization
      non-reciprocally and blocks the return whatever happened to it on the
      way${cite(3)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A horizontally polarized 532&nbsp;nm laser passes a
      <a href="../../wiki/hwp/">half-wave plate</a>, a
      <a href="../../wiki/pbs/">polarizing beamsplitter</a> and a
      <a href="../../wiki/qwp/">quarter-wave plate</a> at 45°, and a lens focuses
      it on a mirror standing in for the target. The return is recollimated by
      the same lens, crosses the quarter-wave plate a second time, and the PBS
      reflects all of it to the return port, which reads 1.</p>
      <p>Things to try. Rotate the quarter-wave plate to 0°: its axis is now
      along the polarization, it does nothing, and the whole return retraces to
      the laser — the return port goes dark. At 22.5° the split is half and half.
      That curve is what an alignment walks up: maximise the side port and the
      plate is at 45°.</p>
      <p>The half-wave plate in front is the other common use of the same cube.
      Rotating it turns the input polarization, the PBS sends the unwanted part
      to the beam dump on the opposite side, and what is left goes out: a
      continuously variable attenuator. At 22.5° half the power is sent, and the
      return port reads 0.5; at 45° nothing is sent at all. Note that the
      rejected input and the return leave by <em>opposite</em> faces of the cube,
      because they arrive from opposite directions.</p>`,
    limitations: `<p>The polarization is carried as a Stokes vector through ideal
      components: the PBS has perfect extinction, the wave plates have exactly their
      nominal retardance at this wavelength, and the mirror is ideal, adding no phase
      between s and p. The returning light meets the quarter-wave plate's axis from
      the other side, at −45° in its own frame, which is why the two passes add up to
      a half-wave plate rather than cancelling. A real
      cube leaks about a part in a thousand, a real plate is a quarter wave at one
      wavelength and one angle only, and a real target may depolarize — each of these
      sends some of the return back to the source, and none is modelled.</p>
      <p>There is no interference between the outgoing and returning beams, no
      standing wave, and no feedback into the laser: light that retraces to the source
      simply ends there.</p>`,
    citations: [
      { label: 'RP Photonics Encyclopedia — Waveplates', url: 'https://www.rp-photonics.com/waveplates.html' },
      { label: 'E. A. Donley, T. P. Heavner, F. Levi, M. O. Tataw, S. R. Jefferts, “Double-pass acousto-optic modulator system,” Review of Scientific Instruments 76, 063112 (2005)', url: 'https://doi.org/10.1063/1.1930095' },
      { label: 'RP Photonics Encyclopedia — Faraday Isolators', url: 'https://www.rp-photonics.com/faraday_isolators.html' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Polarizers', url: 'https://www.rp-photonics.com/polarizers.html' },
    ],
    related: ['pbs', 'qwp', 'hwp', 'mirror', 'lens', 'detector', 'beamdump'],
  },
  {
    match: 'Beam displacer — two polarizations side by side',
    title: 'Beam displacer',
    tagline: 'A calcite block splits light into its two polarizations and sets them side by side, 4.3 mm apart, both leaving parallel to the beam that came in.',
    html: `
      <p>A birefringent crystal has two refractive indices. In a uniaxial crystal
      such as calcite, light polarized across the plane that holds the crystal's
      optic axis (the ordinary wave) sees one index in every direction, while
      light polarized in that plane (the extraordinary wave) sees an index that
      depends on its direction, and its energy travels at an angle to its wave
      normal: it walks off${cite(1)}.</p>
      <p>A beam displacer uses the walk-off. A block cut with the optic axis at
      about 45° to its faces passes the ordinary beam straight through and shifts
      the extraordinary one sideways, so the two polarizations leave side by side
      and parallel, each in a clean linear state. Unlike a polarizing
      beamsplitter cube it loses neither beam, and the two stay on parallel
      paths, which is what polarization interferometers and fibre isolators
      need${cite(2)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 632.8&nbsp;nm laser of 10&nbsp;mW, polarized at 30° to the drawing
      plane, crosses a 40&nbsp;mm <a href="../../wiki/beamdisplacer/">beam
      displacer</a> of calcite with its optic axis at 45° to the faces. The
      ordinary beam, s-polarized, goes straight on to one power meter: it carries
      sin²30° of the light, 2.50&nbsp;mW. The extraordinary beam, p-polarized,
      walks off by 6.19° inside the block and leaves 4.34&nbsp;mm to the side,
      where a small mirror picks it off to the other power meter: cos²30°,
      7.50&nbsp;mW. The displacer's inspector gives the indices, the walk-off and
      the displacement.</p>
      <p>Things to try. Each starts from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>One change</th><th>Extraordinary, ordinary</th></tr></thead>
        <tbody>
          <tr><td>Laser polarization to 0°: all of it is p</td><td>10.0&nbsp;mW, nothing</td></tr>
          <tr><td>Laser polarization to 45°</td><td>5.00&nbsp;mW, 5.00&nbsp;mW</td></tr>
          <tr><td>Optic axis perpendicular to the drawing plane: no walk-off, both beams reach the ordinary meter</td><td>nothing, 10.0&nbsp;mW</td></tr>
          <tr><td>Crystal to YVO₄, a positive crystal: the extraordinary beam walks off towards the axis, the other way, and misses the pick-off</td><td>nothing, 10.0&nbsp;mW</td></tr>
        </tbody>
      </table></div>
      <p>Where both beams land on one meter, its reading says that the
      polarization it shows is their average: the app adds the two beams as
      mutually incoherent, which gives their power exactly while they stay
      orthogonal, but not the polarization of their overlap.</p>`,
    limitations: `<p>The two beams are traced as mutually incoherent: their relative
      phase, their interference after a polarizer and the polarization of their
      overlap are not modelled (readings say where that matters). The faces apply
      a fixed transmission, here 100&nbsp;%; the Fresnel coefficients of an
      anisotropic face are not modelled. The calcite indices are Ghosh's fit at
      room temperature${cite(3)}. The optic axis lies in the drawing plane or
      perpendicular to it.</p>`,
    citations: [
      { label: 'J. Lekner, “Reflection and refraction by uniaxial crystals,” Journal of Physics: Condensed Matter 3, 6121–6133 (1991)', url: 'https://doi.org/10.1088/0953-8984/3/32/017' },
      { label: 'V. G. Dmitriev, G. G. Gurzadyan and D. N. Nikogosyan, Handbook of Nonlinear Optical Crystals, 3rd ed. (Springer, 1999)', url: 'https://doi.org/10.1007/978-3-540-46793-9' },
      { label: 'G. Ghosh, “Dispersion-equation coefficients for the refractive index and birefringence of calcite and quartz crystals,” Optics Communications 163, 95–102 (1999)', url: 'https://doi.org/10.1016/S0030-4018(99)00091-7' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Birefringence', url: 'https://www.rp-photonics.com/birefringence.html' },
    ],
    related: ['beamdisplacer', 'pbs', 'polarizer', 'hwp', 'powermeter'],
  },
  {
    match: 'Faraday mirror — a double pass that undoes an unknown retarder',
    title: 'Faraday mirror',
    tagline: 'A 45° Faraday rotator in front of a mirror returns light at 90° to how it left, whatever an unknown birefringent element did to it on the way out and back.',
    html: `
      <p>Light sent down a fibre and reflected back at the far end comes back in
      a polarization nobody chose: the fibre's birefringence changes with
      temperature, stress and bending, so the state that returns drifts. A
      Faraday mirror removes the drift. It is a Faraday rotator that turns the
      polarization by 45° on each pass, followed by a mirror${cite(1)}.</p>
      <p>The trick is that the Faraday effect is not reciprocal. A waveplate
      crossed backwards undoes what it did on the way out, so a reciprocal
      element followed by a mirror and the same element again returns light
      in a state that depends on that element. A Faraday rotator turns the
      polarization in a sense fixed by its magnetic field, so the return pass
      adds a second 45° instead of taking the first away. The 90° in total
      turns the light orthogonal, and the birefringent element, crossed again
      on the way back, cannot undo that: whatever it is, the light comes back
      at 90° to how it entered${cite(1)}. Interferometric fibre sensors and
      fibre lasers use it to make the round trip insensitive to the fibre's
      state.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A horizontally polarized 1064&nbsp;nm laser of 10&nbsp;mW passes a
      <a href="../../wiki/pbs/">polarizing beamsplitter</a>, a
      <a href="../../wiki/qwp/">quarter-wave plate</a> at 20° standing in for an
      unknown birefringence, a <a href="../../wiki/faraday/">Faraday rotator</a>
      of TGG and a mirror. The rotator is 20.94&nbsp;mm long in a 1&nbsp;T field, a
      turn of 45° per pass at 1064&nbsp;nm; its inspector gives the turn in each
      direction. The light comes back horizontal-turned-vertical, and the PBS
      reflects all of it to the power meter, which reads 10.0&nbsp;mW.</p>
      <p>Things to try. Each starts from the setup as it opens:</p>
      <div class="table-wrap"><table>
        <thead><tr><th>One change</th><th>Power meter</th></tr></thead>
        <tbody>
          <tr><td>Turn the quarter-wave plate to any angle, 65° say</td><td>10.0&nbsp;mW</td></tr>
          <tr><td>Field of the rotator to 0&nbsp;T: the plate alone, crossed twice, acts as a half-wave plate at 20°</td><td>4.13&nbsp;mW</td></tr>
          <tr><td>Field to 0&nbsp;T and the plate to 45°: the ordinary send–return trick, which works only at this angle</td><td>10.0&nbsp;mW</td></tr>
          <tr><td>Rotator length to 10.47&nbsp;mm, 22.5° per pass</td><td>7.07&nbsp;mW</td></tr>
        </tbody>
      </table></div>
      <p>The setup is the <a href="../polarization-send-return-separation-pbs-and-quarter-wave-plate/">polarization send–return separation</a>
      with the quarter-wave plate's job taken over by the rotator: there the
      plate must sit at exactly 45°, here it may sit anywhere.</p>`,
    limitations: `<p>The fibre is represented by a quarter-wave plate: the
      fiber element passes polarization unchanged, so a waveplate at an arbitrary
      angle stands in for the birefringence of a real fibre. The rotator is a thin
      element with a Verdet constant measured at room temperature (TGG, one sample);
      its index, path delay and absorption, and the mirror's own phase between s and
      p, are not modelled, and the PBS has perfect extinction. The light that
      returns through the PBS towards the laser simply ends there.</p>`,
    citations: [
      { label: 'M. Martinelli, “A universal compensator for polarization changes induced by birefringence on a retracing beam,” Optics Communications 72, 341–344 (1989)', url: 'https://doi.org/10.1016/0030-4018(89)90436-7' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Faraday Rotators', url: 'https://www.rp-photonics.com/faraday_rotators.html' },
    ],
    related: ['faraday', 'pbs', 'qwp', 'mirror', 'powermeter', 'isolator'],
  },
  {
    match: 'IQ optical modulator — nested Mach–Zehnder',
    title: 'I/Q optical modulator',
    tagline: 'Two push-pull Mach–Zehnder modulators nested inside a third, 90° apart: one sets the real part of the optical field, the other the imaginary part.',
    html: `
      <p>An optical field has an amplitude and a phase, or equivalently two
      independent components a quarter of a cycle apart: the in-phase part
      <em>I</em> and the quadrature part <em>Q</em>. A modulator that changes only
      the intensity uses one of them. Coherent optical links use both, and both
      polarizations, which is most of how fibre capacity grew from 10 to 100
      gigabits per second and beyond on the same glass${cite(1)}.</p>
      <p>The device that writes <em>I</em> and <em>Q</em> is three
      interferometers. The light is split in two. Each half passes through its own
      Mach–Zehnder modulator, driven <em>push-pull</em>: a phase +φ/2 in one arm
      and −φ/2 in the other. The two arms then recombine to a field proportional to
      sin(φ/2) or cos(φ/2), depending on the port — a real number that goes
      smoothly from +1 through zero to −1, with no phase rotation along the way.
      That is what push-pull buys: driving one arm alone gives the same intensity
      but drags the phase with it, which is chirp${cite(2)}. One of the two
      branches is then delayed by a quarter of a wavelength, and the branches are
      recombined. The output field is <em>I</em>&nbsp;+&nbsp;i<em>Q</em>, with
      <em>I</em> and <em>Q</em> set independently by two voltages.</p>
      <p>Setting each of them to ±1 gives the four points of QPSK; more drive
      levels give 16-QAM and denser constellations${cite(2)}. In practice the
      three interferometers are waveguides on one lithium niobate or indium
      phosphide chip a few centimetres long, and the path lengths that have to be
      held to a small fraction of a wavelength are held by the chip
      itself, with three slow bias voltages trimming what is left${cite(3)}.</p>
      <p>One feature is intrinsic rather than a flaw: combining two fields in
      quadrature on a 50:50 combiner puts half of their power in the port that is
      not used. An I/Q modulator at full drive passes at most half its input.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>The same device in free space, at 1550&nbsp;nm: a splitter, two
      Mach–Zehnder interferometers built from
      <a href="../../wiki/bs/">beamsplitters</a> and mirrors, a
      <a href="../../wiki/phasemodulator/">phase modulator</a> in each of their four
      arms, a fifth holding the 90° shift, and a combiner. Every path is traced
      and the fields are added with their phases, so the readings come from the
      geometry and not from a formula for the device.</p>
      <p>Each child interferometer has two outputs. One goes on to the combiner;
      the other lands on a monitor detector, which is where a real modulator has
      its monitor photodiode. As shipped, both children are driven by a full 180°
      (+90° and −90° in their arms): the monitors are dark, <em>I</em>&nbsp;=&nbsp;<em>Q</em>&nbsp;=&nbsp;1,
      and the output and the unused port each carry 0.5.</p>
      <p>Things to try, in this order.</p>
      <p><strong>Change a sign.</strong> Swap the two drives of the Q modulator to
      −90° and +90°. <em>Q</em> is now −1: a different QPSK symbol. Nothing on
      the screen moves, because the power is <em>I</em>²&nbsp;+&nbsp;<em>Q</em>²
      and a detector does not see the phase of the light. That is the meaning of
      quadrature — the two components do not interfere.</p>
      <p><strong>Remove the quadrature.</strong> Set the 90° shifter to 0° and
      repeat. Now the two branches do interfere: with both at +1 the unused port
      takes everything and the output is dark, and flipping the sign of <em>Q</em>
      moves all of it to the output. The sign that was invisible is now the whole
      signal, which is also why a real device needs that bias held.</p>
      <p><strong>Turn one down.</strong> Reduce the I drives towards 0° and its
      light moves from the output to the I monitor, as sin²(φ/2). With both
      children undriven nothing leaves the modulator at all: it is biased at its
      null, as a real one is.</p>`,
    limitations: `<p>The drives here are static phases. Nothing is modulated in
      time, so there is no symbol stream, no bandwidth, no drive voltage or
      V<sub>π</sub>, and no chirp from an imperfect push-pull. The phase modulators
      are ideal: exactly the phase asked for, at this wavelength, with no loss.</p>
      <p>The detectors measure power. There is no coherent receiver — no local
      oscillator, no 90° hybrid — so the constellation itself is never displayed;
      what the setup shows is the power relations that follow from it. The
      interferometers are exactly balanced because they are drawn on a grid: there
      is no drift, no bias control, no finite extinction from unequal splitting,
      and none of the waveguide loss of a real chip.</p>
      <p>The interference is that of an ideal monochromatic CW source through
      unitary non-polarizing beamsplitters and fully reflective flat mirrors, the
      same model as the Mach–Zehnder example.</p>`,
    citations: [
      { label: 'K. Kikuchi, “Fundamentals of coherent optical fiber communications,” Journal of Lightwave Technology 34, 157–179 (2016)', url: 'https://doi.org/10.1109/JLT.2015.2463719' },
      { label: 'P. J. Winzer, R.-J. Essiambre, “Advanced optical modulation formats,” Proceedings of the IEEE 94, 952–985 (2006)', url: 'https://doi.org/10.1109/JPROC.2006.873438' },
      { label: 'C. Wang et al., “Integrated lithium niobate electro-optic modulators operating at CMOS-compatible voltages,” Nature 562, 101–104 (2018)', url: 'https://doi.org/10.1038/s41586-018-0551-y' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Electro-optic Modulators', url: 'https://www.rp-photonics.com/electro_optic_modulators.html' },
      { label: 'Wikipedia — In-phase and quadrature components', url: 'https://en.wikipedia.org/wiki/In-phase_and_quadrature_components' },
    ],
    related: ['phasemodulator', 'bs', 'mirror', 'camera', 'detector', 'cwlaser'],
  },
  {
    match: 'Epi fluorescence microscope',
    title: 'Epi-fluorescence microscope',
    tagline: 'One objective both illuminates the sample and collects its fluorescence; a dichroic and two filters keep the laser out, and a pinhole rejects out-of-focus light.',
    html: `
      <p>A fluorescent molecule absorbs light of one colour and, a few nanoseconds
      later, emits light of a longer wavelength. The emission is weak — typically
      many orders of magnitude weaker than the light that excites it — and it
      leaves in all directions. A fluorescence microscope is therefore mostly an
      exercise in separating a faint colour from a bright one${cite(1)}.</p>
      <p>The epi arrangement does the first part of that with geometry. The
      excitation is sent to the sample <em>through the objective</em>, so most of
      it carries on through the sample and away from the detector; the objective
      then collects only the fluorescence emitted back towards it, plus whatever
      excitation the sample scatters or reflects. The rest is done with three
      coatings, usually mounted together in one cube${cite(1,2)}:</p>
      <p>an <strong>excitation filter</strong> that passes only the band the dye
      absorbs; a <strong>dichroic mirror</strong> that reflects that band towards
      the objective and transmits the longer-wavelength emission coming back; and
      an <strong>emission filter</strong> in front of the detector that passes
      the dye's emission band and blocks, by five or six orders of magnitude,
      the excitation that still got through the dichroic.</p>
      <p>The objective is used in the infinity configuration: the light from a
      point in its focal plane leaves it collimated and crosses the dichroic as a
      parallel beam — which is why a tilted flat plate can be put there without
      disturbing the image — and a tube lens focuses it to an image.</p>
      <p>In a <em>widefield</em> microscope, the kind used to find cells, a lamp or
      an LED lights the whole field at once and a camera records that image. Every
      layer of a thick sample glows, and the layers above and below the focus add a
      blurred haze to the picture. A <em>confocal</em> microscope focuses a laser to
      a spot instead and puts a pinhole where the tube lens images that spot: light
      from the focus passes the pinhole, light from above or below it arrives
      spread out and is mostly stopped. The image is built up one point at a time
      by scanning, and what is left is a thin optical section of the
      sample${cite(1)}.</p>
      <p>The filter set is chosen for the dye. Enhanced GFP, used here, absorbs
      most strongly near 488&nbsp;nm and emits with a peak near 507&nbsp;nm${cite(3)},
      so its excitation and emission bands are only about 20&nbsp;nm apart and the
      dichroic edge has to fall between them.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>A 488&nbsp;nm laser passes a narrow 488/2 excitation filter and an
      <a href="../../wiki/isolator/">optical isolator</a>, and is reflected
      downwards by a long-pass <a href="../../wiki/dichroic/">dichroic</a> with its
      edge at 495&nbsp;nm. The <a href="../../wiki/objective/">objective</a> focuses
      it into a GFP sample on a <a href="../../wiki/stage/">piezo stage</a>, which
      scans the sample sideways under the fixed focus; the round inset enlarges that
      region. The 6&nbsp;mm beam fills 75% of the objective's 8&nbsp;mm back pupil,
      so the laser is focused with an NA of about 0.3, not the full 0.4.</p>
      <p>The sample emits GFP's band in all directions. The part that falls
      inside the objective's acceptance cone is collected and collimated, passes
      the dichroic, and is focused by a 180&nbsp;mm tube lens, through a 525/50
      emission filter, onto a 0.5&nbsp;mm <a href="../../wiki/slit/">pinhole</a>.
      The small part of GFP's band below 495&nbsp;nm is reflected by the dichroic back
      towards the laser, and the isolator stops it.
      A <a href="../../wiki/pmt/">photomultiplier</a> behind the pinhole receives a
      relative ray weight of about 0.003 — the tracer's relative weight, not a
      calibrated power — which its gain of 10<sup>4</sup> turns into about 30&nbsp;a.u.
      at its output. Its spectrum runs from 502 to 532&nbsp;nm.</p>
      <p>Things to try. Each one starts from the setup as it opens, so undo your
      changes, or open the example again, before the next.</p>
      <p><strong>Pinhole.</strong> Widen it to 2&nbsp;mm: the PMT's amplified output
      rises from about 30 to 50&nbsp;a.u. The extra light comes from the parts of the
      3&nbsp;mm fluorescent layer above and below the focus. Set it back to
      0.5&nbsp;mm.</p>
      <p><strong>Optical section.</strong> With the pinhole at 0.5&nbsp;mm, set the
      active sample thickness to 0.5&nbsp;mm and the stage to Z. If the stage does
      not move, press <strong>Play animation</strong>. The PMT reads about
      32&nbsp;a.u. for the short moment in each sweep when the thin layer is within a
      quarter of a millimetre of the focus, and is dark the rest of the time. With a 2&nbsp;mm pinhole it would still read
      about 11&nbsp;a.u. at 0.8&nbsp;mm from the focus. Set the thickness back to
      3&nbsp;mm and the stage to XY.</p>
      <p><strong>Filters.</strong> Move the emission filter's centre to 620&nbsp;nm,
      clear of GFP's band, and the PMT goes dark, because no excitation was leaking
      through for it to pass instead. Set it back to 525&nbsp;nm, then move the
      dichroic edge to 450&nbsp;nm, below the laser line: the laser goes straight
      through it and never reaches the sample. Set the edge back to 495&nbsp;nm.</p>
      <p><strong>Overfilled pupil.</strong> Widen the laser beam to 12&nbsp;mm, more
      than the objective's 8&nbsp;mm back pupil. The PMT's output falls to about
      20&nbsp;a.u., 68% of what it was, because the pupil clips the excitation. The
      objective's inspector says about 44% through a round pupil. That is an area
      estimate for a real, round beam; the drawing clips a line across the pupil, so
      its loss is smaller.</p>`,
    limitations: `<p>The fluorescence is qualitative. The sample converts a set
      fraction per millimetre of the excitation that reaches it into the dye's
      emission band and sends it out in all directions in the plane of the drawing, from
      points along the beam's centre line; there is no quantum yield, extinction
      coefficient, concentration, saturation or bleaching. The detector readings are
      relative ray weights, and they do not measure how much light an objective
      collects. Each point of the sample sends out 30 rays (the stage's "Emission
      rays") of equal weight, spaced more closely along the excitation axis so that
      some of them meet the optics, and only a few fall inside the objective's cone.
      With the pinhole removed, raising the NA from 0.40 to 0.65 multiplies the PMT's
      reading by 1.2 to 1.3, depending on the number of rays. That is the throughput of this drawing, not a collection
      efficiency: a real objective's collection cone in air grows about 2.9 times (the
      fluorescence calculator gives the real fraction), and more rays do not bring the
      drawing closer to it. The share the pinhole passes and the shape of the optical
      section depend on the number of rays too.</p>
      <p>The filters and the dichroic are ideal: full transmission inside the band,
      none outside, edges that do not move with angle. So the excitation rejection
      here is perfect, where a real filter set is specified by how many orders of
      magnitude it achieves, and the sample neither reflects nor scatters the laser
      back. The isolator is ideal too: it stops everything that comes back and loses
      nothing going forward. Autofluorescence and background are absent.</p>
      <p>There is no image. Nothing models diffraction, the point-spread function or
      resolution, so the confocal's sharper image is not shown, only its rejection of
      light from outside the focus. That optical section has sharp steps here, one for
      each ray the pinhole cuts off, and is a fraction of a millimetre thick at the
      drawing's scale. A real section
      falls off smoothly, about a micrometre thick, and is set by the pinhole's size in
      Airy units. Scanning the stage sideways moves a uniform sample under the focus,
      so the reading stays the same; scanning it along Z changes it, as above.</p>`,
    citations: [
      { label: 'J. W. Lichtman, J.-A. Conchello, “Fluorescence microscopy,” Nature Methods 2, 910–919 (2005)', url: 'https://doi.org/10.1038/nmeth817' },
      { label: 'Nikon MicroscopyU — Introduction to Fluorescence Microscopy', url: 'https://www.microscopyu.com/techniques/fluorescence/introduction-to-fluorescence-microscopy' },
      { label: 'R. Y. Tsien, “The green fluorescent protein,” Annual Review of Biochemistry 67, 509–544 (1998)', url: 'https://doi.org/10.1146/annurev.biochem.67.1.509' },
    ],
    resources: [
      { label: 'RP Photonics Encyclopedia — Fluorescence Microscopy', url: 'https://www.rp-photonics.com/fluorescence_microscopy.html' },
    ],
    related: ['objective', 'dichroic', 'filter', 'isolator', 'stage', 'slit', 'pmt', 'lens', 'cwlaser'],
  },
  {
    match: 'Pulsed Mach–Zehnder',
    title: 'Pulsed Mach–Zehnder',
    tagline: 'Two arms, complementary spectra, and a path-dependent average power.',
    html: `<p>This interferometer splits a 150 fs, 800 nm pulsed laser and recombines the two copies
      at an ideal beamsplitter. Each output has a spectrometer. Different wavelengths
      acquire different relative phases, so changing the delay changes the output
      spectrum as well as the total power.</p>`,
    inOpticalSetupTitle: 'Try the delay control',
    inOpticalSetupHtml: `<p>The source has <strong>Interference</strong> enabled,
      and the delay line sweeps one arm from 0 to 0.02 mm and back at 0.05 Hz. As
      it moves, the fringes run across the two spectrometer screens (shown from 790
      to 810 nm) and the light trades between the ports. The two output powers
      always sum to the input in this lossless example.</p>
      <p>To hold one point, select the delay line and set <strong>Motion</strong>
      to <em>Static</em>. At <strong>0 mm</strong> the arms are matched: one port
      receives all the light and the other is dark. At 0.01 mm the ports read 0.016
      and 0.984; at 0.02 mm, 0.937 and 0.063.</p>
      <p>Select the laser and open its Interference panel: the coherence length,
      about 45 µm for this 150 fs pulse, is the arm difference at which the fringes
      fall to half contrast. The 20 µm sweep stays well inside it.</p>
      <p>Turn Interference off on the source to compare with power addition:
      each port receives half the input and the spectra retain the source shape.</p>`,
    limitations: `<p>This is same-source, time-integrated interference through
      ideal phase-known optics. It does not reconstruct the combined temporal
      field: pulse duration, autocorrelation and oscilloscope traces after
      recombination are unavailable. Pulse animation stops at recombination.
      Unknown coating/material phase or an exceeded spectral/path budget is
      reported rather than assigned a phase. Older saved sources keep their
      previous power-only behavior until Interference is enabled.</p>`,
    citations: [],
    resources: [{ label: 'Model, numerical bounds and reference checks', url: '/docs/physics/broadband-interference.md' }],
    related: ['pulsedlaser', 'sclaser', 'bs', 'spectrometer', 'delayline'],
  },
  {
    match: 'Supercontinuum Mach–Zehnder',
    title: 'Supercontinuum Mach–Zehnder',
    tagline: 'Two arms, complementary spectra, and a path-dependent average power.',
    html: `<p>This interferometer splits a flat 400–700 nm supercontinuum and recombines the two copies
      at an ideal beamsplitter. Each output has a spectrometer. Different wavelengths
      acquire different relative phases, so changing the delay changes the output
      spectrum as well as the total power.</p>`,
    inOpticalSetupTitle: 'Try the delay control',
    inOpticalSetupHtml: `<p>The source has <strong>Interference</strong> enabled,
      and the delay line sweeps one arm from 0 to 0.002 mm and back at 0.1 Hz. As
      it moves, the fringes run across the two spectrometer screens (400 to
      700 nm) and the spectra of the two ports stay complementary. The two output
      powers always sum to the input in this lossless example.</p>
      <p>To hold one point, select the delay line and set <strong>Motion</strong>
      to <em>Static</em>. At <strong>0 mm</strong> the arms are matched: one port
      receives all the light and the other is dark. At 0.0005 mm the ports read
      0.769 and 0.231; at 0.002 mm, 0.553 and 0.447.</p>
      <p>Select the laser and open its Interference panel: the coherence length of
      this band is about 0.58 µm, so the 2 µm sweep runs from full contrast to
      well past it, where the total power at each port settles towards one half
      while the spectrum is still deeply modulated.</p>
      <p>Turn Interference off on the source to compare with power addition:
      each port receives half the input and the spectra retain the source shape.</p>`,
    limitations: `<p>This is same-source, time-integrated interference through
      ideal phase-known optics. It does not reconstruct the combined temporal
      field: pulse duration, autocorrelation and oscilloscope traces after
      recombination are unavailable. Pulse animation stops at recombination.
      Unknown coating/material phase or an exceeded spectral/path budget is
      reported rather than assigned a phase. Older saved sources keep their
      previous power-only behavior until Interference is enabled.</p>`,
    citations: [],
    resources: [{ label: 'Model, numerical bounds and reference checks', url: '/docs/physics/broadband-interference.md' }],
    related: ['pulsedlaser', 'sclaser', 'bs', 'spectrometer', 'delayline'],
  },
  {
    match: 'DWDM link — dispersion compensation',
    title: 'DWDM link with dispersion compensation',
    tagline: 'Four 40 GHz pulse trains on the ITU grid share 10 km of fibre: the fibre spreads every pulse past its bit slot, and a short spool of dispersion-compensating fibre gathers them back.',
    html: `
      <p>Dense wavelength-division multiplexing (DWDM) is how one optical fibre
      carries many independent signals: each channel gets its own optical
      frequency, all of them travel together, and the receiving end separates
      them again. The frequencies are not chosen freely: ITU-T G.694.1 defines
      the grid they sit on, anchored to 193.1&nbsp;THz, with fixed channel
      spacings from 12.5&nbsp;GHz to 100&nbsp;GHz and integer multiples of
      100&nbsp;GHz${cite(1)}.</p>
      <p>One classic way to combine and separate the channels is the thin-film
      filter: a stack of dielectric layers on a substrate that, by interference,
      transmits one channel and reflects all the others. A multichannel
      demultiplexer cascades such filters, each taking the light the previous
      one reflected${cite(2)}; run backwards, the same cascade adds channels
      onto a common fibre.</p>
      <p>The fibre itself limits how fast each channel can go. For links of
      standard single-mode fibre (ITU-T G.652), the typical values given for
      the 1530–1565&nbsp;nm band are an attenuation coefficient of
      0.275&nbsp;dB/km and a chromatic dispersion coefficient D of
      17&nbsp;ps/(nm·km)${cite(3)}. D is related to the group-velocity dispersion
      by D = −2πcβ₂/λ²${cite(4)}, which gives β₂ ≈ −21.7&nbsp;ps²/km at
      1550&nbsp;nm. A short pulse contains a band of wavelengths that travel at
      different speeds, so it spreads. A transform-limited Gaussian pulse of
      full width at half maximum Δt that picks up a group-delay dispersion
      φ₂ = β₂L leaves with a width Δt·√(1 + (4&nbsp;ln2·φ₂/Δt²)²)${cite(5)}: the
      shorter the pulse, the faster it spreads.</p>
      <p>At 40&nbsp;Gb/s the bit slot is 25&nbsp;ps. A return-to-zero pulse carver
      can make pulses with a 33% duty cycle, a full width at half maximum of a
      third of the bit slot${cite(4)}, here about 8.3&nbsp;ps. After 10&nbsp;km of
      standard fibre a Gaussian pulse of that width is about 73&nbsp;ps wide and
      smears across about three bit slots. The resulting intersymbol interference
      distorts the amplitude of the one-bits and raises the level within the
      zero-bits${cite(4)}. In Winzer and Essiambre's comparison of formats at
      42.7&nbsp;Gb/s, most tolerate an accumulated dispersion of only about
      50&nbsp;ps/nm, for a 2&nbsp;dB OSNR penalty with no add/drop multiplexers and
      85&nbsp;GHz mux/demux bandwidths${cite(4)}; 10&nbsp;km of this fibre
      accumulates 170&nbsp;ps/nm. The distortion can be
      undone: fibre with negative dispersion (DCF) compensates the dispersion
      accumulated in the positive-dispersion transmission fibre. Its dispersion
      is made strongly negative, around −100&nbsp;ps/(nm·km), so that a short
      length is enough and adds little loss${cite(4)}.</p>`,
    inOpticalSetupTitle: 'What this setup demonstrates',
    inOpticalSetupHtml: `
      <p>Four <a href="../../wiki/pulsedlaser/">pulsed lasers</a> sit on the grid
      at a 200&nbsp;GHz spacing: 193.4, 193.2, 193.0 and 192.8&nbsp;THz, which
      are 1550.12, 1551.72, 1553.33 and 1554.94&nbsp;nm. Each emits 1&nbsp;mW of
      8.3&nbsp;ps transform-limited Gaussian pulses at 40&nbsp;GHz. A train with a
      pulse in every slot is the clock of a 40&nbsp;Gb/s return-to-zero signal,
      every bit a one, with no data pattern on it. Three
      <a href="../../wiki/dichroic/">band-pass filters</a>, 1.2&nbsp;nm wide, put the
      channels on one path. CH4 needs no filter of its own: the CH3 filter
      reflects it onto the path. The <a href="../../wiki/probe/">probe</a> just after the
      multiplexer shows the four lines.</p>
      <p>The link is 10&nbsp;km of standard fibre: D = 17&nbsp;ps/(nm·km), so
      β₂ = −21.7&nbsp;ps²/km, and 0.275&nbsp;dB/km. Then come 1.7&nbsp;km of DCF:
      D = −100&nbsp;ps/(nm·km), so β₂ = +127.6&nbsp;ps²/km, with an assumed
      0.5&nbsp;dB/km. Together the two fibres add a group-delay dispersion of
      −217&nbsp;ps² and +216.9&nbsp;ps², which leaves −0.08&nbsp;ps². The demultiplexer
      drops one channel at each filter. Every receiver reads 8.3&nbsp;ps and
      0.44&nbsp;mW: 0&nbsp;dBm launched, less 2.75&nbsp;dB in the standard fibre and
      0.85&nbsp;dB in the DCF. The duration and power probes on the RX3 path
      show the pulse width and the power. The time probe on RX1 marks when pulses arrive, one per
      25&nbsp;ps slot; it shows timing, not pulse shape.</p>
      <p>Things to try. Select the blue DCF and set its β₂ to 0. The duration
      probe, and the pulse width in any receiver's inspector, now read
      73&nbsp;ps: each pulse spans about three 25&nbsp;ps bit slots, so
      neighbouring bits overlap. Set the DCF back and shorten it to 1.2&nbsp;km:
      64&nbsp;ps² of dispersion remain and the pulses read 22.9&nbsp;ps, nearly the
      whole bit slot. Delete a laser and only its receiver goes dark.</p>`,
    limitations: `<p>Each laser emits a regular train of Gaussian pulses, not
      data, and not the exact pulse shape of a modulator-carved RZ signal. So
      there are no bit patterns, no eye diagram and no bit-error rate. Noise
      from sources, amplifiers and receivers is not modelled. Neither are fibre
      nonlinearity, polarization-mode dispersion, or the variation of
      dispersion with wavelength. Every channel sees the same β₂ here, while
      the typical slope of standard fibre, 0.056&nbsp;ps/(nm²·km)${cite(3)}, makes
      D at the outer channels differ by about 0.27&nbsp;ps/(nm·km). The DCF
      loss is an assumed value, not taken from a product.</p>
      <p>The filters are ideal flat tops: complete transmission inside a
      1.2&nbsp;nm band, complete reflection outside it, and no roll-off, ripple or
      dispersion of their own. A real filter's passband, defined at 0.5&nbsp;dB
      below the transmission at the centre wavelength, is typically 40–50% of
      the channel spacing${cite(2)}. The one here is wider (75%), so the ideal
      edges do not clip the pulse spectrum. The fibres are characterised by a
      fixed loss per metre and a constant β₂. Coupling at their ends is
      geometric and does not compute mode-field overlap.</p>
      <p>Pulse widths are computed for each Gaussian pulse on its own. The time
      probe marks arrival times and does not draw the broadened pulses, so it
      does not show neighbouring bits running into each other; the duration
      readouts do.</p>`,
    citations: [
      { label: 'ITU-T Recommendation G.694.1, “Spectral grids for WDM applications: DWDM frequency grid” (10/2020), clauses 6–7', url: 'https://www.itu.int/rec/T-REC-G.694.1' },
      { label: 'C. He, D. Ma and W.-Z. Li, “Thin-film filters are the building blocks of multiplexing devices,” Lightwave (1 May 2001)', url: 'https://www.lightwaveonline.com/network-design/dwdm-roadm/article/16668366/thin-film-filters-are-the-building-blocks-of-multiplexing-devices' },
      { label: 'ITU-T Recommendation G.652, “Characteristics of a single-mode optical fibre and cable” (08/2024), Table I.1', url: 'https://www.itu.int/rec/T-REC-G.652' },
      { label: 'P. J. Winzer and R.-J. Essiambre, “Advanced optical modulation formats,” Proceedings of the IEEE 94, 952–985 (2006): §IV-B, §V-A, §VI-E and Table 5', url: 'https://doi.org/10.1109/JPROC.2006.873438' },
      { label: 'MKS Newport, “The Effect of Dispersion on Ultrashort Pulses,” application note, Eq. 8', url: 'https://www.newport.com/n/the-effect-of-dispersion-on-ultrashort-pulses' },
    ],
    resources: [
      { label: 'Wikipedia — Wavelength-division multiplexing', url: 'https://en.wikipedia.org/wiki/Wavelength-division_multiplexing' },
      { label: 'Same mechanism in the visible: Wavelength combining and separation', url: '../wavelength-combining-and-separation-dichroic-mirrors/' },
    ],
    related: ['pulsedlaser', 'dichroic', 'fiber', 'probe', 'detector', 'beamdump'],
  },
];
