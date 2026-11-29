# Shapes from the user's own files

A shape is a `.pts` file: points sampled from an image or from the surface of a 3D model. Two routes make one. Offer the first unless the user is comfortable with a terminal or wants it automated.

## What works as a source

- **Images:** PNG, JPG or SVG, up to 10 MB. A logo or silhouette on a transparent or plain background works best. A photograph does not: it has no single outline to follow.
- **3D models:** GLB or OBJ, up to 25 MB. A GLB must be self-contained (one `.glb` file, not a `.gltf` with separate `.bin` and texture files) and must not use Draco or meshopt compression. Only the geometry is used.

A good source has one clear silhouette. Thin, hollow or very detailed objects (bicycles, trees with leaves, small text) turn into noise at 20,000 points.

## Route 1: the studio, no install

1. Open https://particles.shirlaw.app.
2. Under Subject, use "Upload first shape" and "Upload second shape" (or pick a library shape for one side).
3. Set glyphs, colours and direction, then press Export and download `particle-sculpture.zip`.
4. The zip holds `particle-sculpture.js`, `sculpture.json`, `subject-a.pts`, `subject-b.pts`, `poster.png` and `LICENSES.txt`. Unzip it into a folder the site serves and add the two-line snippet the export dialog shows.

Uploads are read in the browser; the files are not sent to a server.

## Route 2: bake from the command line

Needs Node 20 or newer and git.

```sh
git clone https://github.com/0sen/particle-studio
cd particle-studio
npm install
npx playwright install chromium   # used to sample images and models
npm run bake -- path/to/logo.svg logo.pts
npm run bake -- path/to/rocket.glb rocket.pts --rotate 0,90,0
```

`--rotate x,y,z` turns the shape by degrees about x, then y, then z; use it when a model arrives lying down or facing away. `--count N` changes the number of points (default 20,000). Copy the `.pts` files next to `sculpture.json` and name them in `subjects`.

## Models from Sketchfab

1. Search on https://sketchfab.com, then turn on the **Downloadable** filter.
2. Open a model and read its licence in the details under the viewer. Use **CC0** (no conditions) or **CC BY** (credit required). Avoid **NC** licences on any commercial site, and **ND** licences altogether, because turning a model into particles is an adaptation. Models sold under Sketchfab's Standard or Editorial store licences are a different arrangement; read those terms before using one.
3. Press **Download 3D Model** (a free Sketchfab account is needed) and choose the **GLB** format. The "glTF" option is a zip of several files and will not load.
4. Bake it by either route above.
5. For a CC BY model, copy the title, author, the model's URL and the licence, and show a credit on the site, for example: `"Rocket" by Jane Doe (https://sketchfab.com/...), CC BY 4.0. Changes: sampled to points.` Put the same text in the `credits` field of `sculpture.json` so it stays with the files.

Ask the user for the licence and author if they hand over a model without saying where it came from; do not publish a model whose licence is unknown.
