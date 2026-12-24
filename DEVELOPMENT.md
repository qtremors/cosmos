# Cosmos - Developer Documentation

> Setup, architecture, implementation conventions, and verification guidance.

**Version:** 0.1.6 | **Last Updated:** 2026-12-24

## Table of Contents

- [Setup](#setup)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Architecture and Runtime](#architecture-and-runtime)
- [Configuration](#configuration)
- [Testing](#testing)
- [Performance Profiling](#performance-profiling)
- [Production Build](#production-build)
- [Maintenance](#maintenance)
- [Troubleshooting](#troubleshooting)

## Setup

Use Node.js 24, or Node.js 22.13+ on the 22.x line. Run application commands from `cosmos-app`.

```bash
cd cosmos-app
npm ci
npm run dev
```

The development server opens at [localhost:5173](http://localhost:5173). Dependency versions are declared in `package.json` and resolved in `package-lock.json`.

## Technology Stack

| Area | Technology |
|---|---|
| Interface | React 19 and CSS |
| Rendering | Three.js 0.188 (WebGPU, with a WebGL 2 fallback) and custom TSL shaders |
| Language | TypeScript 5.9 with strict checks |
| Astronomical positions | Astronomy Engine 2.1.19 and checked-in JPL orbital elements |
| Build | Vite 7 |
| Verification | ESLint, TypeScript, Vitest, and Playwright |

## Project Structure

```text
cosmos/
├── cosmos-app/
│   ├── src/
│   │   ├── App.tsx             # React state and asynchronous runtime startup
│   │   ├── main.tsx            # Application entry point
│   │   ├── index.css           # Interface and responsive layouts
│   │   ├── components/        # Navigation, settings, object details, touch input
│   │   ├── core/              # Runtime, physical model, input, assets, diagnostics
│   │   ├── objects/
│   │   │   ├── common/        # Shared planets, moons, orbit paths, heliospheres
│   │   │   ├── solar/         # Solar System objects
│   │   │   └── quantumania/   # Model-backed fictional entities
│   │   ├── shaders/           # Sun, Earth, atmosphere, black hole, Alien X
│   │   ├── materials/         # Sunlit, cratered and custom materials
│   │   └── __tests__/         # Unit regressions and reference vectors
│   ├── public/
│   │   ├── textures/          # Surface images
│   │   ├── sky/               # Generated star catalogue and Milky Way map
│   │   └── models/            # GLB assets
│   ├── e2e/                  # Browser regressions
│   └── scripts/              # Production profiling and asset tools
├── README.md                 # User overview and controls
├── DEVELOPMENT.md            # Development and verification
├── COSMOS.md                 # Physical model and accuracy limits
├── TASKS.md                  # Unfinished work
├── CHANGELOG.md              # Version history
└── LICENSE.md                # Project license
```

## Architecture and Runtime

React owns interface state. Three.js owns the scene graph, animation loop, input integration, and rendering resources. Per-frame simulation stays in the runtime; sampled values and events update the React interface.

| Module | Responsibility |
|---|---|
| `App.tsx` | Load the runtime asynchronously, pass settings/callbacks, and dispose it on unmount |
| `OpeningView.ts` / `Journey.ts` | Move the camera through the opening sunrise and between destinations |
| `Renderer.ts` | Start WebGPU or WebGL 2 and name the graphics in use |
| `SceneController.ts` | Own the renderer, input listeners, clocks, camera, and runtime lifecycle |
| `World.ts` | Construct objects and register navigation entities |
| `SystemRenderer.ts` | Render independently lit Solar, Quantumania, interstellar, and Arishem scenes |
| `SceneLifecycle.ts` | Own one animation loop and release scene resources |
| `SceneAssets.ts` | Track texture/model loading, failures, retries, and stale completions |
| `InputHandler.ts` | Integrate keyboard, mouse, touch-button, and gamepad input |
| `Entity.ts` / `SystemManager.ts` | Define entity metadata and identify the active destination |
| `WorldDetail.ts` | Choose each world's geometry, picture or point of light from its size on screen |
| `WarmUp.ts` | Compile the shaders of worlds before they are first drawn |
| `Pace.ts` | Turn uneven frame times into steps that look even |
| `LabelOcclusion.ts` / `Picking.ts` | Choose which names show, and find the world under the pointer |
| `Store.ts` / `Telemetry.ts` | Carry live figures to the interface without rendering all of it |
| `Destinations.ts` / `Format.ts` | Search and group worlds, and write quantities |
| `Moments.ts` | List the dates and places that the Moments panel offers |
| `AdaptiveResolution.ts` | Trade drawing resolution for smooth motion |
| `Performance.ts` | Collect bounded timing samples and resource estimates |

### Rendering and lifetime

The controller removes listeners and invalidates asset owners before disposal. Cleanup releases geometry, materials, textures, skeletons, shadow resources, and decoded bitmaps. Asynchronous imports and asset completions are guarded against creating or attaching objects after teardown.

Solar, Quantumania, interstellar objects, and Arishem render in separate scene passes with shared depth. Arishem owns ambient, key, fill, and scale-adjusted accent lights. Three.js layers control visibility; separate scene light collections isolate illumination.

Vite separates the React interface, scene runtime, Three core, Three renderer, and deferred GLTF loader into chunks. The interface can render before the scene runtime loads.

### Interface

The toolbar opens one panel at a time (`Panel.tsx`), which takes the focus and gives it back. `TimeBar.tsx` holds date and speed, and a single card at the right shows the visited world (`WorldCard.tsx`) or the flight (`FlightCard.tsx`). On phones the world card moves to the foot of the view.

Values that change several times a second live in the stores of `Telemetry.ts`. Read them with `useStore` in the smallest component that shows them; keeping them in `App` state would render the whole interface at that rate.

### Travel

`Journey.ts` turns the camera to the destination, waits there for up to 1.5 seconds while `WarmUp` or a picture is not ready, and then sets off. Work that can stall a frame belongs before departure:

- Compile a shader with the depth setting that it is drawn with. The canvas has no depth buffer and the scene's render target has, so `WarmUp` sets `renderer.depth` around `compileAsync`. WebGPU otherwise builds every pipeline again at first sight.
- A driver may finish a shader only when it is first drawn. `WarmUp` shows each compiled world for one frame.
- A trip prepares the shaders of its destination only. A world that is met before it is ready stays a point of light (`WorldDetail.held`), and is next in line once the view rests.
- `SceneAssets.admitPicture` uploads one picture per frame. On a trip, only the destination, its moons and its planet load pictures.
- `AdaptiveResolution` keeps its size until arrival, because a resize stalls too.

`Pace.ts` keeps a late frame from becoming a leap: a step is at most half as long again as recent frames usually are. Only when stalls keep coming does it make up their time, spread over the frames that follow. `Streaks.ts` draws lines of light in the empty middle of long trips, where nothing else shows movement.

### Graphics interfaces

`Renderer.ts` starts Three.js's `WebGPURenderer`, which falls back to WebGL 2 by itself. Shaders are written once in TSL, Three.js's shading language, and compiled for whichever is running. Add `?renderer=webgl` to the address to choose WebGL 2; the performance panel (`?profile=1`) names the one in use.

Import scene objects from `three`, node materials and render targets from `three/webgpu`, and shader functions from `three/tsl`. WebGPU has no points or lines wider than a pixel: draw dots with `ScreenPoints.ts`.

### Exposure and bloom

`PostProcessing.ts` renders into a half-float target, spreads light brighter than the display on Medium and High, and tone maps once. Shaders output linear colour.

Automatic exposure reaches hundreds of times near the outer planets. Wrap unlit guides, markers and glows in `displayReferred()`, or multiply by its shared `uInverseExposure` uniform, so they keep a steady brightness.

### Sky

`Sky.ts` draws the star catalogue as small squares, and the Milky Way from a cube map baked on the GPU, one face per frame, when it loads or the quality changes. Only the strip of sky that contains it is drawn. Both files in `public/sky` are generated by `scripts/build_sky.py`, which documents their formats and needs Python with NumPy and Pillow.

### Planets

`Atmosphere.ts` draws scattered sunlight in a shell around a body, and `PlanetRings.ts` lights rings from a radial profile. Both work in the planet's own flattened frame, using the camera and Sun positions that `LocalLight.ts` calculates on the CPU: GPU floats are too coarse for a planet's detail at interplanetary coordinates. `PlanetSurface.ts` adds limb darkening, ring shadows and craters to standard materials. `addCloseGround` there adds detail finer than a map as the camera descends; each layer starts only when it is wider than a few pixels. `Shape.ts` moves the vertices of irregular bodies and works out their slopes per pixel. `MoonSurfaces.ts` paints the moons and dwarf planets that have no map; +x faces the planet, +y is north and +z leads along the orbit.

`GiantWeather.ts` drifts a cloud map along its latitudes. Two copies, half a period apart, fade into each other so that the map never stretches far. `Aurora.ts` hangs ribbons around the magnetic poles in the vertex shader.

`Comet.ts` scales a comet's activity with its distance to the Sun and aims its tails; `shaders/comet.ts` marches through them. `python scripts/build_comets.py` fetches the orbits again from JPL Horizons.

Decorative motion takes its clock from the controller's `elapsedTime`, which stops with Pause.

`installSolarOcclusion` adds eclipses to any material with an `eclipses` property. `SunlitMaterial` has one and dims its own sunlight; a `CustomMaterial` opts in by multiplying its light by an `Eclipses` node and assigning it to `eclipses`.

### Level of detail

`WorldDetail.ts` runs once per frame, before exposure is metered. It works from a world's radius in drawn pixels (`ScreenSize.ts`):

- `SphereDetail.ts` picks one of five spheres, from 16 to 256 segments. Below half a pixel the sphere is not drawn. It hides the material and not the mesh, because labels and moons hang from the mesh.
- `SurfaceMap.ts` loads a picture from a radius of 4 pixels, and releases it after 20 seconds below 1.5 pixels. Until then the world has the picture's average colour. Add new pictures to its `MAPS` table.
- `Glints.ts` draws a world without a shape as a point of light, with a magnitude from its size, albedo, phase and distances.
- `WarmUp.ts` compiles one world at a time while the camera rests, and a chosen destination at once. A new world that implements `DetailedWorld` is included; list other objects in `SceneController.ts`.

A new world takes part by having `parts` that list its spheres, maps and other meshes.

### Asteroids

`OrbitSwarm.ts` stores orbital elements once and moves the bodies in the vertex shader. `AsteroidBelt.ts` adds solid rocks for the few bodies beside the camera.

### Adaptive resolution

`AdaptiveResolution.ts` compares the median of 24 frames with the time that smooth motion needs, and changes the size of the scene's render target in five steps down to 58%. It undoes a step that does not help. Labels, panels and the canvas keep their full resolution. Turn the setting off before comparing performance or pictures.

### Alien X

`AlienXBody.ts` describes half of the body as limbs and ellipsoids that flow into each other. `SmoothBody.ts` turns them into one closed mesh in a worker, on the way there. Parts thinner than the sampling distance lose their ends, so keep radii above it.

### Black hole

`BlackHole.ts` draws one sphere, in units of the horizon radius. Its fragment shader integrates each pixel's light path from the actual camera position, through a volumetric disk, and looks up escaping rays in a cube map of the interstellar scene. That sky is captured once on approach; call `refreshSky` if anything changes the background. Bending fades out towards the sphere's edge so the lensed and direct skies meet.

### Assets and model residency

Textures are shared through the scene asset manager. Pictures of worlds are decoded off the main thread, and their memory is freed once the GPU has a copy. Failed textures receive a neutral fallback and an explicit retry action. Model entities share in-flight promises and discard late results after disposal or eviction.

Quantumania loads through a sequential queue that suspends when the area is hidden. Arishem and its interiors load on approach or selection. The GLTF loader itself is imported on demand.

After 30 active wall-clock seconds away from a model area, its owned resources are evicted. Navigation targets survive eviction, and returning reloads the models. Pictures of worlds have their own rule; see [Level of detail](#level-of-detail).

After adding a model, run `python scripts/optimize_assets.py` in `cosmos-app`. It needs NumPy and Pillow. It stores positions in 16 bits and pictures as WebP, compares the result with the original, and then replaces the file.

### Simulation

`PhysicalScale.ts` defines the common conversion for astronomical distances and sizes. `BodyData.ts` stores physical parameters and source links. `Ephemeris.ts` supplies dated positions, velocities, body orientations, and orbit guides. `SolarOcclusion.ts` supplies analytic eclipse masks.

The astronomical clock defaults to the current UTC date at real-time speed. Saved date, speed, and pause preferences override those defaults. Active wall time advances the model at the selected rate in every destination. Camera and decorative animation use bounded frame deltas; hidden tabs suspend advancement. Pause freezes astronomical and decorative motion while retaining camera controls and loading.

See [COSMOS.md](COSMOS.md) for reference frames, orbital approximations, and verification bounds.

## Configuration

Change configuration at its owning module rather than duplicating values across objects.

| Module | Configuration |
|---|---|
| `PhysicalScale.ts` | 149,597,870.7 km per AU; 200 render units per AU |
| `TimeConfig.ts` | Real-time default, accelerated time presets, and supported dates (1900-01-01 through 2100-01-01) |
| `Lighting.ts` | Automatic exposure metering |
| `Preferences.ts` | 15% default dark-side fill and validated `cosmos-preferences` local storage |
| `Quality.ts` | Quality presets and the `cosmos-quality` local-storage preference |
| `SDK.ts` | Shared object, lighting, and control configuration |
| `Simulation.ts` | Visibility distances, unit conversion, and elapsed-time damping |

| Setting | Low | Medium (default) | High |
|---|---|---|---|
| Main belt representatives | 1500 | 4000 | 8000 |
| Largest picture of a world (pixels wide) | 2048 | 4096 | 4096 |
| Stars | 5000 | 14000 | 24000 |
| Milky Way map (per cube face) | 512 | 1024 | 1024 |
| Fine procedural detail | Off | On | On |
| Texture anisotropy | 1 | 4 | 8 |
| Black-hole light-path steps | 48 | 96 | 150 |
| Black-hole sky capture (per cube face) | 512 | 1024 | 1024 |
| Maximum pixel ratio | 1 | 1 | 1.5 |
| High dynamic range and bloom | Off | On | On |

Solar eclipses use analytic occlusion at every preset. The Solar light does not allocate a shadow cubemap. Automatic exposure and dark-side fill are separate viewing settings.

Settings persist on the same browser origin: graphics quality, exposure, fill light, orbit guides, fictional extras, labels, HUD visibility, time speed, pause, diagnostics, and an explicit information-panel choice. A selected date is restored as the starting date; choosing Now returns future sessions to the current clock. Corrupt or unavailable browser storage falls back to defaults without preventing exploration.

## Testing

```bash
npm run check
npx playwright install chromium
npm run test:e2e
```

`npm run check` runs lint, typechecking, unit tests, and a production build. The build also enforces typechecking. For focused work, use `npm run lint`, `npm run typecheck`, `npm test`, or `npm run test:watch`.

Unit regressions cover physical calculations, reference vectors, input, animation ownership, assets, disposal, model residency, pause behavior, and resource estimates. Browser regressions cover rendering, navigation, focus, responsive layouts, loading/retry, touch input, dated camera tracking, and lighting isolation.

`playwright.config.ts` uses one worker and starts the development server. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium executable. Tests run on WebGL 2; set `GRAPHICS=webgpu` to run them on WebGPU. Software rendering and viewport emulation exercise browser behavior but do not establish physical-device performance.

## Performance Profiling

### Collect a report

After installing dependencies and Chromium, run:

```bash
npm run profile
```

The command builds the app and runs `scripts/profile.mjs` against a production preview on port 5174. It samples Low/Medium/High at desktop and phone viewport sizes, then loads, evicts, and reloads the actual Quantumania and Arishem models. Failed residency conditions time out.

| Environment variable | Purpose |
|---|---|
| `PROFILE_OUTPUT` | Report path; defaults to `test-results/performance.json` |
| `PROFILE_BASE_URL` | Profile an existing instance instead of starting a preview |
| `PROFILE_SAMPLES` | Samples per overview; defaults to 60, with a 300-sample window |
| `PROFILE_SYSTEM=cosmic` | Run only the Arishem travel scenario |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Use a specified Chromium executable |

For example, in PowerShell:

```powershell
$env:PROFILE_SAMPLES = '300'
npm run profile
Remove-Item Env:PROFILE_SAMPLES
```

For interactive measurements, open `?profile=1` or enable Performance measurements in Settings, then download the report.

### Interpret results

Reports include frame p50/p95, draw counts, geometry/texture/shadow estimates, model parsing time, and resident model counts. Memory estimates exclude some renderer buffers and driver overhead. Parsing durations include dependency and image decoding; they are not isolated JavaScript CPU timings. JS heap alone does not establish whether resources leak.

Collect isolated samples after warmup before making timing comparisons or hardware recommendations. Software rendering and viewport emulation do not establish performance on physical phones or GPUs.

### Validate physical devices

On a phone, serve the production build on a reachable address and open `?profile=1`. On an integrated GPU, verify the active renderer in browser diagnostics. Compare the same browser version, viewport, camera, simulation date/rate, and quality.

Allow at least 300 warmup frames, then capture a fresh 300-frame window. Check all presets, a black-hole close-up, both loaded model areas, and repeated travel. Inspect resource plateaus and p50/p95 timings. Track unfinished device runs in [TASKS.md](TASKS.md).

## Production Build

```bash
npm run build
npm run preview
```

Vite writes the static site to `cosmos-app/dist`. Use the preview server to inspect that build locally.

## Maintenance

- Use strict TypeScript, shared configuration, and required entity categories.
- Keep shaders in `src/shaders`; keep simulation work out of React's render cycle.
- For a new astronomical body, supply physical data, an ephemeris or explicit approximation, registration in `World.ts`, and relevant regression coverage. Keep mesh radius and navigation metadata consistent.
- Run checks relevant to changed behavior. Use browser regressions for scene, input, or interface changes.
- Keep version history in [CHANGELOG.md](CHANGELOG.md), model assumptions in [COSMOS.md](COSMOS.md), and only unfinished work in [TASKS.md](TASKS.md).
- Review [LICENSE.md](LICENSE.md) and third-party attribution requirements before contributing or redistributing assets.

## Troubleshooting

| Issue | Check |
|---|---|
| Blank view | Browser console, hardware acceleration, and failed asset requests; try `?renderer=webgl` |
| Missing models | Asset status/retry, `public/models`, and whether Fictional extras is enabled |
| Low frame rate | Select Low quality and inspect performance measurements |
| Camera remains locked | Press Escape to unlock or Home to reset |
| Browser tests cannot launch | Install Playwright Chromium or set the executable-path variable |
