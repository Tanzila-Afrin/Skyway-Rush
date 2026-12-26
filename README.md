# Skyway Rush

![Skyway Rush: a hovercraft on a sky road as sunset turns to night](skyway-rush/docs/banner.svg)

A small 3D game for a computer graphics course. You race a hovercraft along an endless road in the sky while the sun sets and night falls.

It uses plain WebGL2, HTML, CSS and JavaScript. The game needs no libraries or build steps, and loads no model, image or audio files.

## Gameplay

![Gameplay: the hovercraft dodges traffic, collects orbs and boosts as night falls](skyway-rush/docs/gameplay.webp)

Recorded from the game with the test robot driving. The sunset is sped up to fit the clip; in the game it takes two minutes.

## Run it

Open `skyway-rush/index.html` in a current version of Chrome, Edge or Firefox.

If you prefer a local server, run this from the repository root and open http://localhost:8000/skyway-rush/:

```
python -m http.server 8000
```

## Controls

| Key | Action |
|---|---|
| A / D or left / right arrows | Steer |
| Space | Boost (refilled by yellow orbs) |
| C | Change camera: chase, hood, top-down |
| V | Wireframe |
| F | Flat or smooth shading |
| M | Sound on or off (or use the button at the top right) |
| P | Pause |
| Enter or R | Start, or race again |

The game is made for a keyboard. There are no touch controls.

## Where each graphics topic is

| Topic | File | Look for |
|---|---|---|
| Matrices: translate, rotate, scale | [skyway-rush/js/math.js](skyway-rush/js/math.js) | `M4` |
| Perspective projection and view matrix | [skyway-rush/js/math.js](skyway-rush/js/math.js) | `perspective`, `view`, `cameraBasis` |
| Combining transforms (lean, slope, heading) | [skyway-rush/js/render.js](skyway-rush/js/render.js) | `onRoad`, `pose` |
| Building 3D models and vertex normals | [skyway-rush/js/meshes.js](skyway-rush/js/meshes.js) | `rounded`, `loft` |
| Procedural geometry (the road) | [skyway-rush/js/render.js](skyway-rush/js/render.js) | `buildRoad` |
| Ambient, diffuse and specular light | [skyway-rush/js/shaders.js](skyway-rush/js/shaders.js) | `blinnPhong` |
| Spotlights (headlights) | [skyway-rush/js/shaders.js](skyway-rush/js/shaders.js) | `cone`, `falloff` |
| Flat and smooth shading | [skyway-rush/js/shaders.js](skyway-rush/js/shaders.js) | `faceNormal` |
| Fog | [skyway-rush/js/shaders.js](skyway-rush/js/shaders.js) | `uFogRange` |
| Sky, sun, stars and clouds | [skyway-rush/js/shaders.js](skyway-rush/js/shaders.js) | `sky` |
| Additive blending and billboards | [skyway-rush/js/render.js](skyway-rush/js/render.js) | `drawGlows` |
| Depth testing and draw order | [skyway-rush/js/render.js](skyway-rush/js/render.js) | `draw`, `drawGlows` |

## Sound

[`skyway-rush/js/sound.js`](skyway-rush/js/sound.js) makes every sound in code with the Web Audio API: an engine and wind that follow your speed, an orb chime, a crash and a fall. Your sound choice is remembered. The gameplay clip above has no sound.

## How the game works

- **Position:** everything on the road has a distance along it (`s`) and a distance from the centre line (`x`). Drawing and collision both use these.
- **Always passable:** one lane is always safe, and it moves by at most one lane between obstacles.
- **Bends matter:** a bend pushes the craft outward, and more so at high speed.
- **Fixed time step:** the rules run 120 times a second, so the game plays the same on any monitor.

## Demo tip

Full night takes two minutes to arrive. To show it straight away, start a run, open the browser console and enter `SkywayRush.setTime(1)`. The game pauses when you click into the console, so press Resume afterwards. Use `0` for sunset and `0.5` for dusk. A new run goes back to normal.

## Put it online

See [the deployment guide](skyway-rush/DEPLOY.md) for how to publish the game on Vercel.

## Test

```
node skyway-rush/tests/playtest.js
```

A robot driver plays 80 runs of 12 km to check that the road is always passable, then checks collisions, boost, the saved best distance and restarting.
