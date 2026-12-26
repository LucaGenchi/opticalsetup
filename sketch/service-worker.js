// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// The current app at /sketch/ and each kept release at /v1.2/sketch/ are
// separate workers on one origin, and they share CacheStorage. Each owns a
// family of cache names and only ever deletes, or reads, its own.
const KEPT_RELEASE = (/\/(v\d+\.\d+)\/sketch\/$/.exec(new URL('./', self.location.href).pathname) || [])[1] || '';
const CACHE_FAMILY = KEPT_RELEASE ? `opticalsetup-kept-${KEPT_RELEASE}-` : 'opticalsetup-pwa-';
const CACHE_NAME = `${CACHE_FAMILY}v218`;

// Keep this explicit so a successful install guarantees that the complete
// build-free workbench and its bundled examples are available offline.
const PRECACHE_PATHS = [
  "./",
  "./index.html",
  "./license.html",
  "./manifest.webmanifest",
  "./css/style.css",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./js/acousto-optic.js",
  "./js/arrival-split.js",
  "./js/asphere.js",
  "./js/beam-envelope.js",
  "./js/beam-overlap.js",
  "./js/beam-propagation.js",
  "./js/bessel.js",
  "./js/gaussian-beam.js",
  "./js/lp01.js",
  "./js/conic-mirror.js",
  "./js/aotf.js",
  "./js/electro-optic.js",
  "./js/camera-profile.js",
  "./js/canvas.js",
  "./js/point-source-rendering.js",
  "./js/polygon-scanner.js",
  "./js/clipboard.js",
  "./js/coherent-raman.js",
  "./js/lamps.js",
  "./js/probe.js",
  "./js/community-data.js",
  "./js/detector-instruments.js",
  "./js/detector-measurements.js",
  "./js/elements.js",
  "./js/emission.js",
  "./js/etalon.js",
  "./js/examples-data.js",
  "./js/export.js",
  "./js/gif.js",
  "./js/faraday.js",
  "./js/phase-matching.js",
  "./js/uniaxial.js",
  "./js/fiber.js",
  "./js/fluorescence.js",
  "./js/fluorophore-library.js",
  "./js/fresnel.js",
  "./js/glass.js",
  "./js/hub-search.js",
  "./js/inspector.js",
  "./js/immersion.js",
  "./js/lensgroup.js",
  "./js/main.js",
  "./js/markdown.js",
  "./js/materials/catalogue.js",
  "./js/materials/glasses.js",
  "./js/mueller.js",
  "./js/tex.js",
  "./js/object-aim.js",
  "./js/object-imaging.js",
  "./js/objective.js",
  "./js/parametric.js",
  "./js/parametric-amplifier.js",
  "./js/opa.js",
  "./js/poincare.js",
  "./js/polarization.js",
  "./js/polygon.js",
  "./js/proposal.js",
  "./js/source-access.js",
  "./js/pulse-field.js",
  "./js/path-phase.js",
  "./js/pulses.js",
  "./js/pwa.js",
  "./js/qr.js",
  "./js/raytrace.js",
  "./js/readout-scope.js",
  "./js/release.js",
  "./js/ruler.js",
  "./js/search.js",
  "./js/sectioning.js",
  "./js/share.js",
  "./js/spectrum.js",
  "./js/state.js",
  "./js/theme.js",
  "./js/timescale.js",
  "./js/two-photon-handoff.js",
  "./js/util.js",
  "./js/vipa.js",
  "./js/viewport.js",
  "./js/wiki-types.js",
  "./js/spectral-coherence.js",
  "./js/zoom.js",
  "./js/zoom-focus.js",
  "./js/zoom-view.js",
  "../Examples/Fundamentals/Imaging%20with%20one%20lens.json",
  "../Examples/Fundamentals/Beam%20expanders%20%E2%80%94%20Keplerian%20and%20Galilean.json",
  "../Examples/Fundamentals/Total%20internal%20reflection%20%E2%80%94%20right-angle%20prism.json",
  "../Examples/Fundamentals/Law%20of%20Malus%20%E2%80%94%20polarizers%20and%20a%20half-wave%20plate.json",
  "../Examples/Fundamentals/Handedness%20after%20a%20mirror.json",
  "../Examples/Fundamentals/Brewster%20window.json",
  "../Examples/Fundamentals/Fresnel%20rhomb%20as%20an%20achromatic%20quarter-wave%20retarder.json",
  "../Examples/Fundamentals/Pinhole%20spatial%20filter.json",
  "../Examples/Fundamentals/Spatial%20filtering%20in%20the%20Fourier%20plane%20%E2%80%94%204f%20system.json",
  "../Examples/Fundamentals/Coupling%20a%20laser%20into%20a%20single-mode%20fiber.json",
  "../Examples/Fundamentals/Scan%20lens%20and%20tube%20lens%20%E2%80%94%20galvo%20to%20back%20pupil.json",
  "../Examples/Fundamentals/Czerny%E2%80%93Turner%20monochromator.json",
  "../Examples/Lens%20Physics/Singlet%20vs%20achromat%20%E2%80%94%20axial%20colour.json",
  "../Examples/Lens%20Physics/Spherical%20aberration%20%E2%80%94%20ideal%20lens%20vs%20spherical%20singlet.json",
  "../Examples/Lens%20Physics/Spherical%20aberration%20%E2%80%94%20sphere%20vs%20asphere%20vs%20ideal%20lens.json",
  "../Examples/Reflective%20Imaging%20Systems/Gregorian%20telescope%20%E2%80%94%20element%20by%20element.json",
  "../Examples/Reflective%20Imaging%20Systems/IR%20Cassegrain%20objective%20%E2%80%94%20element%20by%20element.json",
  "../Examples/Reflective%20Imaging%20Systems/Ritchey%E2%80%93Chr%C3%A9tien%20telescope%20%E2%80%94%20element%20by%20element.json",
  "../Examples/Beam%20Routing/Beam%20displacer%20%E2%80%94%20two%20polarizations%20side%20by%20side.json",
  "../Examples/Beam%20Routing/Faraday%20mirror%20%E2%80%94%20a%20double%20pass%20that%20undoes%20an%20unknown%20retarder.json",
  "../Examples/Beam%20Routing/Polarization%20send%E2%80%93return%20separation%20%E2%80%94%20PBS%20and%20quarter-wave%20plate.json",
  "../Examples/Beam%20Routing/Wavelength%20combining%20and%20separation%20%E2%80%94%20dichroic%20mirrors.json",
  "../Examples/Interferometers/IQ%20optical%20modulator%20%E2%80%94%20nested%20Mach%E2%80%93Zehnder.json",
  "../Examples/Interferometers/Mach%E2%80%93Zehnder%20interferometer.json",
  "../Examples/Interferometers/Michelson%20interferometer.json",
  "../Examples/Interferometers/Pulsed%20Mach%E2%80%93Zehnder.json",
  "../Examples/Interferometers/Supercontinuum%20Mach%E2%80%93Zehnder.json",
  "../Examples/Nonlinear%20Optics/Near%20infrared%20supercontinuum%20in%20YAG.json",
  "../Examples/Nonlinear%20Optics/Optical%20parametric%20oscillator%20%E2%80%94%20ring%20cavity%2C%20element%20by%20element.json",
  "../Examples/Nonlinear%20Optics/Phase%20matching%20%E2%80%94%20doubling%20800%20nm%20in%20BBO.json",
  "../Examples/Nonlinear%20Optics/Synchronously%20pumped%20picosecond%20OPO.json",
  "../Examples/Microscopy%20Implementations/Optical%20sectioning%20%E2%80%94%20linear%20versus%20nonlinear.json",
  "../Examples/Microscopy%20Implementations/Epi-fluorescence%20microscope.json",
  "../Examples/Microscopy%20Implementations/Multiphoton%20microscope%20%E2%80%94%20SHG%20and%20two%20photon%20fluorescence.json",
  "../Examples/Microscopy%20Implementations/Coherent%20Raman%20microscope%20%E2%80%94%20SRS%20and%20CARS.json",
  "../Examples/Ophthalmology/Retinal%20imaging%20%E2%80%94%20Linnik%20interferometer%20with%20a%20model%20eye.json",
  "../Examples/Optical%20Communications/DWDM%20link%20%E2%80%94%20dispersion%20compensation.json",
  "../Examples/Scanning/Polygon%20scanner%20%E2%80%94%20line%20scanning.json",
  "../Examples/Ultrashort%20Pulses/Finding%20time%20zero%20%E2%80%94%20sum%20frequency%20of%20two%20beams.json",
  "../Examples/Ultrashort%20Pulses/Hollow-core%20pulse%20compressor.json",
  "../Examples/Ultrashort%20Pulses/OPCPA%20%E2%80%94%20stretch%2C%20amplify%2C%20recompress.json",
  "../Examples/Ultrashort%20Pulses/Optical%20isolator%20%E2%80%94%20isolation%20across%20a%20pulse%20spectrum.json",
  "../Examples/Ultrashort%20Pulses/Prism%20compressor%20%E2%80%94%20undoing%20the%20chirp%20of%20a%20glass%20rod.json",
  "../Examples/Ultrashort%20Pulses/Ultrashort%20pulse%20chirping.json"
];

const APP_ENTRY = new URL('./', self.location.href).href;
const PRECACHE_URLS = PRECACHE_PATHS.map(path => new URL(path, self.location.href).href);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_FAMILY) && key !== CACHE_NAME)
          .map(key => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      } catch (_) {
        // Storage may be full or unavailable. The network response is still
        // usable and must not be replaced by stale content or an error.
      }
    }
    return response;
  } catch {
    // Only this worker's cache: caches.match() searches every cache on the
    // origin in creation order, so it could answer with another release's
    // module, or with a copy a previous version of this app left behind.
    let cache;
    try { cache = await caches.open(CACHE_NAME); } catch (_) { return Response.error(); }
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      return (await cache.match(APP_ENTRY)) || Response.error();
    }
    return Response.error();
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first keeps installed copies current after a deployment even when
  // the service-worker source itself did not change. The precache remains the
  // fallback for every workbench request while offline.
  event.respondWith(networkFirst(request));
});
