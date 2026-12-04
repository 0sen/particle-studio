# Particle Studio

Particle Studio is a single web page where you build a 3D sculpture out of thousands of small outlined glyphs (triangles, rings, squares and so on). The sculpture morphs from one subject to a second one. You choose the two subjects from a library of 20 (10 ready-made pairs) or upload your own image or 3D model, set the glyphs, colours, density, transition direction and hover effect, preview it, and export an embed bundle for your own site.

It is plain JavaScript and [three.js](https://threejs.org) with no build step for the studio itself. Only the embed file `dist/particle-sculpture.js` is bundled (with esbuild).

Try it at https://particles.shirlaw.app (studio), with a [demo page](https://particles.shirlaw.app/demo), a [five-shape page](https://particles.shirlaw.app/evolution) and a [guide](https://particles.shirlaw.app/guide) with questions, Sketchfab steps and prompts to copy.

The project is MIT licensed (`LICENSE`). Third-party parts carry their own licences: three.js is MIT (`vendor/three/LICENSE`), the colour data in `demo/wada.js` is MIT, the silhouettes in `demo/evolution/` are CC0, and three library models are CC BY 4.0 (see `library/SOURCES.md`); the point files baked from those three models keep that licence and need the credit.

## Claude skill

`skill/particle-sculpture/` is a [Claude skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview): the embed element, the 20 library shapes and instructions that let Claude add a sculpture to any website.

- **Claude Code:** copy the folder to `~/.claude/skills/particle-sculpture` (or `.claude/skills/particle-sculpture` in one project).
- **Claude apps:** download [particle-sculpture-skill.zip](https://particles.shirlaw.app/dist/particle-sculpture-skill.zip) and upload it in Settings, under Capabilities, in the Skills list.

Then ask, for example: "Use the particle-sculpture skill to add a hero to my homepage that morphs from a seed into a tree as the visitor scrolls, in my site's colours." More prompts are on the [guide](https://particles.shirlaw.app/guide).

The skill's `assets/` are copies of `dist/particle-sculpture.js` and `library/`. After changing either, run `npm run skill`; it refreshes the copies and writes `dist/particle-sculpture-skill.zip` (not committed). `npm test` fails when the copies are stale.

## Run it

```sh
npm install
npm run serve
```

Then open http://127.0.0.1:4173/ for the studio. The port can be changed with the `PORT` environment variable. The server listens on 127.0.0.1 only, and it never serves files or folders whose name starts with a dot (such as `.git`).

The studio opens on globe → brain, with a short introduction over the preview that fades on the first click or key press, and plays the morph there and back once by itself; Play then loops it until you pause it, drag the Preview slider or pick a shape. The panel opens on "Start here" (presets, each with a thumbnail of its two shapes from `library/thumbs.json`, rebuilt by `npm run thumbs`, and your own shapes); the "Fine-tune" sections below it are folded until opened. With reduced motion, Play cross-fades to the other shape once and the slow rotation holds still. The play button and the two shape buttons sit over the preview: beside it on wide screens, along its bottom edge on phones. It does not start by itself for visitors who ask for reduced motion, or in an automated browser; `?autoplay=1` and `?autoplay=0` in the address force it on or off. The demo page behaves the same way.

The three.js files the page loads are committed in `vendor/three/`. If they are missing, run `npm run vendor` to copy them from `node_modules/three`.

## npm scripts

| Script | What it does |
| --- | --- |
| `npm test` | Runs the Node unit tests in `tests/` (`node --test`). |
| `npm run e2e` | Rebuilds `dist/particle-sculpture.js`, then runs the Playwright browser tests in `e2e/`. Pass a spec file name to run one file, for example `npm run e2e -- engine.spec.js`. |
| `npm run serve` | Starts the local static server (`tools/serve.mjs`) on 127.0.0.1, port 4173. |
| `npm run bake -- <input> <output.pts> [--count N] [--rotate x,y,z]` | Samples a subject to a `.pts` file. `<input>` is `procedural:<name>` (a subject from `src/samplers/procedural.js`) or a PNG, JPG, SVG, GLB or OBJ file. `--count` is the number of points (default 20000). `--rotate` turns the points by x, y and z degrees, about x, then y, then z, before they are normalised again. |
| `npm run library` | Rebakes every subject used by a pair in `src/library/pairs.js` into `library/<name>.pts` at 20,000 points, and writes `library/manifest.json` (the pairs and the model credits). |
| `npm run embed` | Builds `dist/particle-sculpture.js`, the embed element, with esbuild. |
| `npm run skill` | Copies the embed and the library into `skill/particle-sculpture/assets/` and writes `dist/particle-sculpture-skill.zip`. |
| `npm run vendor` | Copies the three.js files the page needs, and its licence, from `node_modules/three` into `vendor/three/`. |

Run the browser tests only through `npm run e2e`. Running `npx playwright test` directly hangs on Node 24 with this project's Playwright version (1.49); `tools/e2e.mjs` works around that, and it also rebuilds the embed so the tests never run against a stale bundle. The tests use Chromium with software WebGL (SwiftShader).

Baking an image or a 3D model file (with `npm run bake` or `npm run library`) opens Playwright's headless Chromium, so the subject is sampled by the studio's own browser code. Install it with `npx playwright install chromium` if it is not there yet. Procedural subjects bake in Node alone.

## Embed an exported sculpture

The studio's Export button downloads `particle-sculpture.zip`. Put all of its files in one folder on your site and add these two lines where the sculpture should appear:

```html
<script type="module" src="particle-sculpture.js"></script>
<particle-sculpture config="sculpture.json"></particle-sculpture>
```

The zip holds:

- `particle-sculpture.js`: the element, with three.js built in.
- `sculpture.json`: the settings (see below).
- `subject-a.pts` and `subject-b.pts`: the two subjects as point files.
- `poster.png`: the preview as it was when you exported, over the background colour. `sculpture.json` names it as the `poster`, with `posterAlt` set to "Particle sculpture: <first subject> to <second subject>".
- `LICENSES.txt`: the MIT licence of three.js. Keep it with the files.
- `CREDITS.txt`: only when a subject comes from a credited library model (see "Attribution").

How the element behaves:

- The element is `display: block` with `height: 100%` and a `min-height` of 320px. Give it a size in your page.
- **Down (scroll) sculptures** follow the page scroll. Make the element taller than the viewport, for example `style="height: 300vh"`. Its inner stage is `position: sticky`, so the canvas stays pinned while the page scrolls through the element, and progress runs from 0 when the element's top reaches the top of the viewport to 1 when its bottom reaches the bottom of the viewport. An element no taller than the viewport instead morphs as its centre moves from 75% to 25% of the viewport height.
- **Content Security Policy:** the element needs no inline styles. Where the browser supports constructed stylesheets (`adoptedStyleSheets`) it styles its shadow root with one, so it works under a `style-src` without `'unsafe-inline'`; elsewhere it falls back to a `<style>` element in its shadow root. It fetches `sculpture.json` and the point files, so `connect-src` must allow them, and `img-src` must allow the poster.
- **Sticky caveat:** `position: sticky` does not pin if an ancestor of the element has `overflow` set to `hidden`, `auto` or `scroll`; the stage then scrolls away with the element. Keep such ancestors out of the element's path, or drive `progress` yourself.
- **Side (swipe) sculptures** show two arrow buttons, follow a horizontal drag, and respond to the left and right arrow keys when focused. The element is given `tabindex="0"` unless it already has one.
- **`progress`** (number from 0 to 1) can be read and set. Setting it before the sculpture has loaded applies it once it loads. In down mode a value you set holds until the next scroll or resize event.
- **`ready`** is a promise. It resolves `true` once the sculpture is drawing, and `false` when it falls back: the config or a point file could not be loaded, the config does not name two subjects, or WebGL is not available. On fallback the canvas is hidden and, if the config names a `poster`, that image is shown with `posterAlt` as its alt text. Changing the `config` attribute starts a new load and a new `ready` promise.
- **`sculpture`** is the engine object (see "Engine API") while the sculpture is loaded, or `null`.
- On a touch device or a viewport narrower than 768px the element draws at most 8,000 particles. With `prefers-reduced-motion: reduce` it crossfades between the subjects instead of flying the particles, and it does not animate over time, react to hover or scatter on tap.

## sculpture.json

Every field is optional except `subjects`. A missing or invalid value falls back to its default (from `src/core/config.js`); numbers outside their range are clamped to it.

| Field | Default | Allowed values |
| --- | --- | --- |
| `subjects` | `[]` | Two paths to `.pts` files, relative to `sculpture.json`. Only the first two are used, and the element needs exactly two. |
| `count` | `20000` | Number of particles, 1000 to 60000 (rounded). |
| `glyphs` | `["triangle"]` | One or more of `triangle`, `dot`, `ring`, `square`, `plus`, `cross`, `hexagon`, `star`, `diamond`, `dash`. Unknown names are dropped. |
| `glyphSize` | `0.014` | 0.004 to 0.05. Glyphs draw larger when there are fewer particles (by the square root of 20000 / count) and never smaller than 8 CSS pixels across their quad. |
| `palette` | `["#f4f1ea", "#ff7a59", "#f4f1ea", "#3ddbd9"]` | Up to four `#rrggbb` colours; each particle takes one. |
| `background` | `"#0b0b0c"` | A `#rrggbb` colour for the canvas background. |
| `useSubjectColors` | `false` | `true` uses the colours stored in the point files (from an uploaded image or model) instead of the palette. |
| `colorGrouping` | `0.7` | 0 to 1. How strongly neighbouring particles share a palette colour (0 is random per particle). |
| `colorScale` | `1.6` | 0.4 to 6. How fine the colour bands are. |
| `fieldCount` | `0` | 0 to 2000 background glyphs drifting at several depths (at most 300 on phones). |
| `direction` | `"down"` | `"down"` (scroll-driven) or `"side"` (buttons, swipe and arrow keys). |
| `transitionSeconds` | `5` | 2 to 10. How long a full morph takes when it plays by itself: the arrow buttons and arrow keys of a side sculpture. Scroll-driven sculptures follow the scroll and ignore it. |
| `hover.mode` | `"repel"` | `repel`, `magnet`, `swirl`, `ripple` (colour ripple) or `spin` (spin and grow). |
| `hover.radius` | `0.35` | 0.05 to 1, in the sculpture's units (the subject fits a sphere of radius 1). |
| `idleRotation` | `true` | `false` stops the slow turn. |
| `poster` | `null` | Path to an image, relative to `sculpture.json`, shown when the sculpture cannot be drawn. |
| `posterAlt` | `""` | Alt text for the poster. |
| `credits` | absent | Written by the export when a subject comes from a credited model. The element ignores it; it carries the attribution with the files. |

## Engine API

`src/engine/sculpture.js` exports two functions.

`isWebGLAvailable()` returns `true` when the browser can create a WebGL 2 context.

`createSculpture(canvas, config, options)` draws a sculpture into `canvas` and returns an object. `options.still` (`true` or `false`) forces still mode on or off; left out, it follows whether the browser has a GPU (see "Browsers without a GPU"). `config` takes the same fields as `sculpture.json` (`subjects`, `poster`, `posterAlt` and `credits` are not used by the engine). It throws `Error('WebGL unavailable')` when there is no WebGL 2. The returned object has:

| Member | Description |
| --- | --- |
| `setSubjects(a, b)` | Sets the two point sets (`{ positions: Float32Array, colors: Uint8Array or null, count }`, as returned by `decodePts`) and builds the particles. Nothing draws until this is called. |
| `setProgress(p)` | Sets the morph position, clamped to 0 to 1. |
| `progress` | The current morph position (read-only). |
| `count` | The number of particles drawn (read-only; capped at 8,000 on touch devices and narrow viewports). |
| `update(patch)` | Applies a partial config. `hover` is merged with the current hover settings. |
| `snapshot()` | Renders a frame and returns it as a PNG data URL. |
| `coverage()` | Renders a frame and returns the fraction of canvas pixels that are not transparent. |
| `load` | Read-only: `still` (true when the browser has no GPU and the engine draws only on change) and `frames`, the number of frames drawn. |
| `dispose()` | Stops drawing, removes the listeners and releases the WebGL context. |

The canvas is sized from its CSS size and follows it. The engine draws at the device pixel ratio, up to 2.

### Browsers without a GPU

A browser with no GPU (a headless or remote one, or one with hardware acceleration turned off) draws every pixel on the processor, and a sculpture that animates all the time would keep every core busy. The engine recognises this from the renderer's name (SwiftShader, llvmpipe and the like) and runs in still mode: pixel ratio 1, and it draws only while something is changing (the morph, a setting, the pointer over the canvas) at about six frames a second. Left alone it stops drawing, so its slow drift and rotation pause. With a GPU none of this applies.

## The .pts format

A `.pts` file is a point set, little-endian:

| Offset | Size | Content |
| --- | --- | --- |
| 0 | 4 bytes | The magic `PTS1` (`0x50 0x54 0x53 0x31`). |
| 4 | uint32 | `n`, the number of points. |
| 8 | uint8 | Flags. Bit 0 set means colours follow the positions. |
| 9 | `n` × 3 × int16 | x, y, z of each point, each in -1 to 1, stored as `round(v × 32767)`. |
| 9 + 6`n` | `n` × 3 × uint8 | Optional: r, g, b of each point (sRGB), present when flag bit 0 is set. |

`src/core/pts.js` has `encodePts` and `decodePts`. The samplers normalise every subject so its bounding box is centred on the origin and it fits a sphere of radius 1.

## Add a library subject from a model

1. Check the licence. Only CC0, public domain or CC BY models may be used. No NC (non-commercial) or ND (no derivatives) licences.
2. Put the GLB or OBJ file in `library/sources/`. Draco and meshopt compression are not supported.
3. Add an entry to `library/models.json` with `subject` (the library name), `file` (relative to `library/`), `rotate` ([x, y, z] degrees), and the attribution: `title`, `author`, `authorUrl`, `source`, `licence`, `licenceUrl` and `changes`. `library/models.json` is the single source of the credits.
4. Use the subject in a pair in `src/library/pairs.js`. `npm run library` bakes only subjects that a pair uses, and the tests require every model to be used by a pair.
5. Run `npm run library`. It bakes `library/<subject>.pts` (geometry only, colours dropped) and copies the credit into `library/manifest.json`.
6. Record the model in `library/SOURCES.md`: subject, source URL, author, licence, the credit line, and the date it was baked.
7. Run `npm test` and `npm run e2e`.

## Attribution when you publish

Three library subjects, `brain`, `lightbulb` and `car`, are adapted from CC BY 4.0 models. When an exported sculpture uses one of them, the export panel shows the credit line and the bundle holds it in `CREDITS.txt` and in the `credits` field of `sculpture.json`. CC BY 4.0 requires you to show that credit (title, author, source, licence with a link, and the changes made) wherever you publish the sculpture, for example in a caption or on a credits page. The embed element does not display it for you.

## What has not been verified

- Frame-rate targets have not been measured on real hardware. The browser tests run on software WebGL and check what is drawn, not how fast.
- Touch behaviour (swipe, tap scatter, the 8,000-particle cap) has not been tested on real touch devices.
- Only Chromium has been tested. Safari and Firefox have not been tested.

## Demo page

`demo.html` is a single page for showing the sculpture: sliders for morph, particle count, glyph size and hover reach, glyph and hover choices, and all 348 colour combinations from Sanzo Wada, A Dictionary of Color Combinations (1933). Any colour of a combination can be the background; the rest colour the particles. Run `npm run serve` and open http://localhost:4173/demo.html.

The colour data in `demo/wada.js` comes from https://github.com/mattdesl/dictionary-of-colour-combinations (MIT, licence text in the file).

## Look: spacing, colour grouping and the background field

- **Even spacing.** Every sampler (code-built shapes, 3D files, images) draws four times the points it needs and keeps an evenly spaced set (`src/core/spacing.js`), ordered so that fewer particles are still evenly spread. This is why glyphs read one by one instead of clumping.
- **Colour grouping** (`colorGrouping`, 0 to 1, default 0.7; `colorScale`, 0.4 to 6, default 1.6). At 0 each particle picks a palette colour at random. Above 0, neighbours lean towards the same colour, so the palette falls in bands; `colorScale` sets how fine the bands are. Each colour keeps an equal share of the particles.
- **Background field** (`fieldCount`, 0 to 2,000, default 0; phones show at most 300). Extra glyphs drift at several depths behind and in front of the sculpture. Near ones draw large, soft and faint, far ones small and dim. They ignore the morph, the hover and the rotation, and stand still with reduced motion.

`evolution.html` shows five silhouettes in a row and walks one set of glyphs along it. Two sculptures share the stage: the one behind draws all five figures as faint dots, and the one in front (3,200 glyphs, 1,400 on a phone) morphs from each figure to the next by chaining pairs. It has four colour themes and plays by itself like the studio. The silhouettes are CC0 files from PhyloPic, listed in `demo/evolution/SOURCES.md`.
