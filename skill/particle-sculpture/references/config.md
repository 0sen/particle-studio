# Settings and behaviour

## Contents

- sculpture.json fields
- How the element behaves
- Properties you can use from JavaScript
- Several shapes in a row

## sculpture.json fields

Every field is optional except `subjects`. A missing or invalid value falls back to its default; numbers outside their range are clamped.

| Field | Default | Allowed values |
| --- | --- | --- |
| `subjects` | none | Two paths to `.pts` files, relative to `sculpture.json`. Exactly two are needed. |
| `count` | `20000` | Number of particles, 1000 to 60000. Library shapes hold 20,000 points; higher counts repeat points with a little jitter. |
| `glyphs` | `["triangle"]` | One or more of `triangle`, `dot`, `ring`, `square`, `plus`, `cross`, `hexagon`, `star`, `diamond`, `dash`. |
| `glyphSize` | `0.014` | 0.004 to 0.05. Glyphs draw larger when there are fewer particles. |
| `palette` | `["#f4f1ea", "#ff7a59", "#f4f1ea", "#3ddbd9"]` | Up to four `#rrggbb` colours. Each colour gets an equal share of the particles. |
| `background` | `"#0b0b0c"` | A `#rrggbb` colour for the canvas. |
| `useSubjectColors` | `false` | `true` uses colours stored in the point files (only files made from an uploaded image or model have them) instead of the palette. |
| `colorGrouping` | `0.7` | 0 to 1. How strongly neighbouring particles share a palette colour. 0 is random per particle. |
| `colorScale` | `1.6` | 0.4 to 6. How fine the colour bands are. Higher is finer. |
| `fieldCount` | `0` | 0 to 2000 background glyphs drifting at several depths. Phones show at most 300. |
| `direction` | `"down"` | `"down"` (scroll-driven) or `"side"` (buttons, swipe and arrow keys). |
| `transitionSeconds` | `5` | 2 to 10. How long a full morph takes when it plays by itself: the arrow buttons and arrow keys of a side sculpture. Scroll-driven sculptures follow the scroll and ignore it. |
| `hover.mode` | `"repel"` | `repel`, `magnet`, `swirl`, `ripple` (a colour ripple) or `spin` (spin and grow). |
| `hover.radius` | `0.35` | 0.05 to 1. The shape fits a sphere of radius 1. |
| `idleRotation` | `true` | `false` stops the slow turn. |
| `poster` | `null` | Path to an image, relative to `sculpture.json`, shown when the sculpture cannot be drawn. |
| `posterAlt` | `""` | Alt text for the poster. |
| `credits` | absent | Free-form. The element ignores it; use it to keep attribution with the files. |

## How the element behaves

- It is `display: block` with `height: 100%` and a `min-height` of 320px. Give it a size.
- **Down mode.** With the element taller than the viewport, its inner stage is `position: sticky`, and progress runs from 0 when the element's top reaches the top of the viewport to 1 when its bottom reaches the bottom of the viewport. An element no taller than the viewport instead morphs as its centre moves from 75% to 25% of the viewport height.
- **Side mode.** Two arrow buttons, horizontal drag, and the left and right arrow keys when focused. The element gets `tabindex="0"` unless it already has one.
- **Tap or click** scatters the particles briefly.
- **Small screens.** A touch device or a viewport narrower than 768px draws at most 8,000 particles.
- **Reduced motion.** The shapes crossfade instead of flying, and nothing animates over time or reacts to hover.

## Properties you can use from JavaScript

```js
const el = document.querySelector('particle-sculpture');
if (await el.ready) {        // false: files missing, no WebGL 2, or the config lacks two subjects
  el.progress = 0.5;         // 0 to 1; in down mode it holds until the next scroll or resize
  el.sculpture.update({ palette: ['#ffffff', '#ff7a59'], hover: { mode: 'swirl' } });
}
```

`el.sculpture` is the engine object while loaded, or `null`. Its `update(patch)` takes any of the look settings above (not `subjects`). Changing the `config` attribute loads a new sculpture and replaces `ready` with a new promise.

## Several shapes in a row

The element holds two shapes. For a sequence (A → B → C), stack one element per step, each with its own config (`A,B` then `B,C`), or use the engine directly as the project's five-shape page does: see `demo/evolution.js` in https://github.com/0sen/particle-studio.
