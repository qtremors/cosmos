<p align="center">
  <img src="cosmos-app/public/cosmos.png" alt="Cosmos Logo" width="120"/>
</p>

<h1 align="center"><a href="https://cosmox.vercel.app/">Cosmos</a></h1>

<p align="center">
  <b>Experience the infinite.</b> A 3D space exploration simulator featuring the Solar System, the Quantumania realm, and cosmic easter eggs.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19.2-61dafb?logo=react" alt="React">
  <img src="https://img.shields.io/badge/Three.js-0.188-black?logo=three.js" alt="Three.js">
  <img src="https://img.shields.io/badge/TypeScript-5.9-blue?logo=typescript" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-7-646cff?logo=vite" alt="Vite">
  <img src="https://img.shields.io/badge/License-TSL-red" alt="License">
</p>

> [!NOTE]
> **Personal project:** I've always been fascinated by space and the vastness of the cosmos. That passion inspired me to build this project. Feel free to explore and learn from it!

## Explore Cosmos

Open [cosmox.vercel.app](https://cosmox.vercel.app/) in a current browser. It uses WebGPU where available and WebGL 2 elsewhere.

Click a world or its name to travel there, or press `/` and type where to go. The bar at the bottom holds the date and the speed of time. Settings has graphics quality and viewing aids; start with Low quality on slower devices.

## Features

- **Solar System:** Explore eight planets, five recognised dwarf planets, 21 moons, five comets that grow tails near the Sun, and representative asteroid and Kuiper belts at a consistent physical scale.
- **Moments:** Jump to eclipses, comet returns and spacecraft visits from 1969 to 2061.
- **Dated simulation:** Start at the current UTC date, choose another date, run time up to four years a second in either direction, or pause. Object information includes astronomical facts and source links.
- **Space flight:** Navigate with keyboard, mouse, gamepad, or touch controls. Select an object to fly there and orbit it, skip the trip, or return to the Solar System overview.
- **Fictional destinations:** Visit Quantumania, Arishem, Alien X, the black hole, and other easter eggs. Turn off Fictional extras for an astronomy-only view.
- **Real sky:** 24,000 catalogued stars and the measured shape of the Milky Way.
- **Visuals:** Custom shaders provide the Sun's surface and corona, Earth's day/night cycle, atmospheric glow, and a black hole that bends light around a volumetric disk.
- **Viewing options:** Adjust quality, orbit guides, labels, automatic exposure, and dark-side fill light.

The physical model combines planetary ephemerides with approximate moon and small-body orbits. Read [COSMOS.md](COSMOS.md) for its sources and accuracy limits.

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Visit a world | Click it or its name | |
| Find a world / Moments | / or M | |
| Move | W/A/S/D, R/F | Left stick |
| Look / orbit selected object | Arrow keys or drag the view | Right stick |
| Roll | Q/E | L1/R1 |
| Boost | Hold Shift | RT |
| Zoom | Scroll wheel | D-pad up/down |
| Next object | N | |
| Top view | T | |
| Leave object / close panel | Escape | |
| Fly or leave the jet | J | |
| Pause / slower / faster | Space / , / . | |
| Toggle labels / HUD | L / H | |
| Return to overview | Home or Help → See the whole Solar System | |
| Help | ? | |
| Navigate interface | Tab | |

On touch devices, tap a world to visit it, drag to look, and pinch to zoom. In free flight, hold the flight, boost, roll, and zoom buttons.

## Run locally

Use Node.js 24, or Node.js 22.13+ on the 22.x line.

```bash
git clone https://github.com/qtremors/cosmos.git
cd cosmos/cosmos-app
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173).

## For developers

| Document | Purpose |
|---|---|
| [DEVELOPMENT.md](DEVELOPMENT.md) | Setup, architecture, configuration, testing, and performance profiling |
| [COSMOS.md](COSMOS.md) | Reference frames, physical model, sources, and accuracy limits |
| [TASKS.md](TASKS.md) | Unfinished work and acceptance criteria |
| [CHANGELOG.md](CHANGELOG.md) | Version history |

Report bugs or request features through [GitHub Issues](https://github.com/qtremors/cosmos/issues).

## License

Cosmos is source-available under the **Tremors Source License (TSL)**. Viewing, forking, and derivative works require attribution; commercial use requires written permission.

Read [LICENSE.md](LICENSE.md). Third-party libraries and assets remain subject to their respective licenses and attribution requirements.

---

<p align="center">
  Made by <a href="https://github.com/qtremors">Tremors</a>
</p>
