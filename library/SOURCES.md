# Library sources

Seventeen of the 20 library subjects are generated in code by `src/samplers/procedural.js` and baked with `npm run library`. The other three are baked from third-party 3D models kept in `library/sources/`. `library/models.json` is the single source for these models: it holds the rotation each is baked at and every attribution field (title, author, author URL, source, licence, licence URL and the changes made). `npm run library` copies those fields into the `credits` of `library/manifest.json`, which the studio shows and the export writes into `CREDITS.txt` and `sculpture.json`.

For all three models only the geometry was used: the surfaces were sampled to 20,000 points. Textures and colours were not used.

The committed `brain.pts`, `lightbulb.pts` and `car.pts` are adaptations of these models (their surfaces sampled to points) and are distributed under the same CC BY 4.0 licence and attribution as the models they come from.

| Subject | Title | Author | Source | Licence | Baked |
| --- | --- | --- | --- | --- | --- |
| `brain` | Human brain, Cerebrum & Brainstem | [FrankJohansson](https://sketchfab.com/pranktoy) | https://sketchfab.com/3d-models/human-brain-cerebrum-brainstem-0aa0e33c5c854d1bab7bac9e1c7acaec | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 2026-11-29 |
| `lightbulb` | Incandescent Light Bulb | [lascoyt](https://sketchfab.com/lascoyt) | https://sketchfab.com/3d-models/incandescent-light-bulb-36898e66c1d941efa24d7d6aea915a0b | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 2026-11-28 |
| `car` | ( FREE ) Formula One LP-830 SDC | [SDC PERFORMANCE](https://sketchfab.com/3Duae) | https://sketchfab.com/3d-models/free-formula-one-lp-830-sdc-aeebdfa53e294e0390f3c2e8bbfe31b6 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 2026-11-28 |

Credit lines (the same text the export writes into `CREDITS.txt`):

- "Human brain, Cerebrum & Brainstem" by FrankJohansson (https://sketchfab.com/pranktoy), https://sketchfab.com/3d-models/human-brain-cerebrum-brainstem-0aa0e33c5c854d1bab7bac9e1c7acaec, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: Sampled to points; textures and colours not used.
- "Incandescent Light Bulb" by lascoyt (https://sketchfab.com/lascoyt), https://sketchfab.com/3d-models/incandescent-light-bulb-36898e66c1d941efa24d7d6aea915a0b, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: Sampled to points; textures and colours not used.
- "( FREE ) Formula One LP-830 SDC" by SDC PERFORMANCE (https://sketchfab.com/3Duae), https://sketchfab.com/3d-models/free-formula-one-lp-830-sdc-aeebdfa53e294e0390f3c2e8bbfe31b6, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: Sampled to points; textures and colours not used.

If a subject is later replaced by a baked third-party model, record it here and in `library/models.json`: subject name, source URL, author, licence (CC0, public domain or CC-BY only; no NC or ND licences), the credit line for CC-BY models, and the date it was baked.

## Globe land mask

The globe's continents come from `src/samplers/landmask.js`, a one-degree land mask rasterised by `tools/build-landmask.mjs` from Natural Earth 1:110m land (public domain, https://www.naturalearthdata.com/; file `ne_110m_land.geojson` from https://github.com/nvkelso/natural-earth-vector). Built 2026-11-29.
