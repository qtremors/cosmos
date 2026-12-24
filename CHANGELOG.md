# Cosmos Changelog

> **Project:** Cosmos
>
> **Version:** 0.1.6
>
> **Last Updated:** 2026-12-24

---

## [0.1.6] - 2026-12-24

- Travel smoothly between worlds: shaders and pictures of the destination are ready before the camera sets off, and a late frame no longer makes it jump.
- Turn towards a destination first, then speed up and slow down gently, with lines of light in the empty middle of long trips. A banner names the destination and can skip the trip.
- Visit a world by clicking or tapping it or its name, and pinch to zoom.
- Replace the panels with a toolbar for Explore, Moments, the jet, Settings and Help, a time bar, and one card that shows where you are.
- Search every world and Moment from one field, by keyboard too.
- Show distance, orbit, light travel time and moons on the card of a world, with buttons to visit them.
- Run time backwards, and at a week, month or year a second.
- Hide names that would overlap a more important one.
- Add keys for search, Moments, help, pause and the speed of time.
- Place the card of a world at the foot of the view on phones, within reach of a thumb.

## [0.1.5] - 2026-12-23

- Grow heads, dust tails and blue ion tails on comets as they near the Sun, and give their nuclei irregular shapes. Encke, 67P, Hale-Bopp and NEOWISE join Halley.
- Follow comets with a separate orbit for every return, so that they pass the Sun on the recorded dates.
- Add Moments to the object list: thirteen dates to jump to, from the first Moon landing to Halley's return in 2061.
- Switch between a close-up and a wide view of comets and of planets with their moons.
- Move the clouds of the giant planets, faster than in reality so that it shows. Jupiter's Great Red Spot turns, Saturn has its polar hexagon, and Neptune its true pale blue with a dark spot and white clouds.
- Light auroras on Earth, Jupiter and Saturn, and lightning on Earth's night side.
- Turn the Moon copper red in a total eclipse.
- Come down close to the ground of solid worlds, which show ever smaller craters, dunes and ice grain on the way. Zoom and drag slow down near the surface.
- Prepare the shaders of worlds while the view rests, which shortens the pause on arrival.
- Smooth the edges of ring shadows, and keep thin ring dust from darkening what lies behind it.

## [0.1.4] - 2026-12-23

- Give Io, Europa, Ganymede, Callisto, Triton and 18 other moons and dwarf planets surfaces of their own, painted after spacecraft pictures.
- Show planets and moons that are too far away to have a shape as points of light, as bright as they would really be.
- Replace the crowded asteroid markers with four times as many faint bodies, add Jupiter's Trojans, and show nearby asteroids as solid rocks. The belts now orbit the same way as the planets.
- Lower the drawing resolution while motion is not smooth, and restore it when there is time to spare. Settings has a switch for it.
- Load pictures of worlds on approach, and release them after leaving.
- Shrink the 3D models from 53 MB to 9 MB and Alien X's star map from 4.9 MB to 0.15 MB.
- Draw distant worlds with fewer triangles and close ones with more, and move the asteroids on the GPU.
- Build Alien X in the background on the way there.
- Draw less often while another window has the focus.

## [0.1.3] - 2026-12-23

- Draw with WebGPU where the browser has it, and with WebGL 2 elsewhere, from one set of shaders. Add `?renderer=webgl` to the address to choose the latter.
- Show the graphics interface in use in the performance panel.
- Resculpt Alien X as one smooth, athletic figure with three horns, green eyes, five-fingered white hands and the Omnitrix on the chest, and keep the black hole behind it.

## [0.1.2] - 2026-12-22

- Rebuild the black hole as a volume that bends light from the actual camera position, with a lensed disk and sky, photon ring, shadow, Doppler beaming, and redshift. It can be orbited and approached from any side.
- Render Medium and High quality in high dynamic range with bloom, and keep guides, rings and markers steady under automatic exposure.
- Replace the random star background with 24,000 catalogued stars and the Milky Way, which the black hole bends.
- Rebuild the Sun with granulation, sunspots, prominences and a corona, without the old texture seam.
- Keep a flight key pressed right after entering the jet, and steady the camera speed readout.
- Rebuild Earth with sharper maps, terrain relief, cloud shadows, ocean glint and city lights.
- Add scattering atmospheres to Earth, Mars, Venus, Titan and Pluto; light and shadow planetary rings, with Saturn’s taken from observations; add craters to unmapped moons.
- Arrive at worlds over their sunlit side, and stop overexposing Mercury and Venus.
- Open on a sunrise over Earth instead of an empty overview; Home still shows the whole system.
- Fly between destinations instead of cutting to them. Drag to steer the arrival, or press a movement key to take over; reduced-motion settings skip the flight.
- Soften orbit lines seen from within their own plane, and keep the black hole's lensed sky as bright as the sky around it.
- Reduce shading work, most of all on Low quality.
- Draw ring gaps and ringlets as clean lines from any angle.
- Hide labels behind worlds, let more of the view through the panels, and start with telemetry collapsed on phones.
- Size the black hole as Sagittarius A* and arrive at a low angle that keeps the whole disk in view.
- Update Three.js to 0.188.

## [0.1.1] - 2026-10-20

- Collapse and expand telemetry, jet controls, object lists, settings, information, and performance panels individually.
- Pilot a 20-metre jet with thrust, momentum, braking, smooth banked turns, engine plumes, and a separate chase camera.
- Start camera and jet travel at 100 km/s, with slower flight near surfaces.
- Keep flight shortcuts responsive after clicking panels.
- Tap or hold Shift to accumulate travel speed, keep it on release, and use S to return to normal cruise.
- Show live nearest-object distances in all telemetry views, measured from the ship while piloting.

## [0.1.0] - 2026-01-06

- Remember graphics, lighting, visibility, time, and information-panel preferences in the browser.
- Restore the black-hole disk at Low quality and keep scene labels behind interface panels.
- Exclude hidden fictional destinations from keyboard navigation and clean up failed scene startup.
- Fix the local performance-preview launcher on Windows.
- Consolidate setup guidance, physical-model limits, and the remaining device-validation backlog.

## [0.0.9] - 2025-12-31

- Add astronomical reference checks, runtime and input regressions, browser test scenarios, and local profiling tools.

## [0.0.8] - 2025-12-28

- Add searchable object navigation, keyboard and touch controls, responsive panels, date and quality settings, and performance readouts.

## [0.0.7] - 2025-12-27

- Integrate the scene controller, adaptive flight and tracking, independent lighting, automatic exposure, and analytic solar eclipses.

## [0.0.6] - 2025-12-26

- Add Arishem and his interior models with dedicated lighting, Explorer, The Kyln, and a steady distant Sun marker.

## [0.0.5] - 2025-12-25

- Add Quantumania terrain, structures, ships, and inhabitants with deferred loading, retries, and model eviction.

## [0.0.4] - 2025-12-20

- Add Alien X and the black hole beyond the Solar region, preserve their relative placement, and introduce system navigation boundaries.

## [0.0.3] - 2025-12-17

- Add the remaining planets, major moons, rings, dwarf planets, Halley, orbit guides, and visible asteroid and Kuiper belts.

## [0.0.2] - 2025-12-13

- Render the Sun, Earth, and Moon with surface textures, atmospheric glow, dated orientation, and selectable close-ups.

## [0.0.1] - 2025-12-10

- Establish the React and Three.js viewer, common physical scale, dated orbital calculations, and owned scene resources.
