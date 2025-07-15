# Hover Highway

![Hover Highway: a hovercraft on a sky road as sunset turns to night](docs/banner.svg)

A small 3D game for a computer graphics course. You race a hovercraft along an endless road in the sky while the sun sets and night falls.

It uses plain WebGL2, HTML, CSS and JavaScript. The game needs no libraries or build steps, and loads no model, image or audio files.

## Gameplay

![Gameplay: the hovercraft dodges traffic, collects orbs and boosts as night falls](docs/gameplay.webp)

Recorded from the game with the test robot driving. The sunset is sped up to fit the clip; in the game it takes two minutes.

## Run it

Open `index.html` in a current version of Chrome, Edge or Firefox.

If you prefer a local server, run this in the folder and open http://localhost:8000:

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
| Matrices: translate, rotate, scale | `js/math.js` | `M4` |
| Perspective projection and view matrix | `js/math.js` | `perspective`, `view`, `cameraBasis` |
| Combining transforms (lean, slope, heading) | `js/render.js` | `onRoad`, `pose` |
| Building 3D models and vertex normals | `js/meshes.js` | `rounded`, `loft` |
| Procedural geometry (the road) | `js/render.js` | `buildRoad` |
| Ambient, diffuse and specular light | `js/shaders.js` | `blinnPhong` |
| Spotlights (headlights) | `js/shaders.js` | `cone`, `falloff` |
| Flat and smooth shading | `js/shaders.js` | `faceNormal` |
| Fog | `js/shaders.js` | `uFogRange` |
| Sky, sun, stars and clouds | `js/shaders.js` | `sky` |
| Additive blending and billboards | `js/render.js` | `drawGlows` |
| Depth testing and draw order | `js/render.js` | `draw`, `drawGlows` |

## Sound

`js/sound.js` makes every sound in code with the Web Audio API: an engine and wind that follow your speed, an orb chime, a crash and a fall. Your sound choice is remembered. The gameplay clip above has no sound.

## How the game works

- **Position:** everything on the road has a distance along it (`s`) and a distance from the centre line (`x`). Drawing and collision both use these.
- **Always passable:** one lane is always safe, and it moves by at most one lane between obstacles.
- **Bends matter:** a bend pushes the craft outward, and more so at high speed.
- **Fixed time step:** the rules run 120 times a second, so the game plays the same on any monitor.

## Demo tip

Full night takes two minutes to arrive. To show it straight away, start a run, open the browser console and enter `HoverHighway.setTime(1)`. The game pauses when you click into the console, so press Resume afterwards. Use `0` for sunset and `0.5` for dusk. A new run goes back to normal.

## Put it online

See [DEPLOY.md](DEPLOY.md) for how to publish the game on Vercel.

## Test

```
node tests/playtest.js
```

A robot driver plays 80 runs of 12 km to check that the road is always passable, then checks collisions, boost, the saved best distance and restarting.
