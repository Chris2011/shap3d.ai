# SketchUp files plugin for Shap3D.ai

Opens **SketchUp files** (`.skp`) and saves the model as `.skp`. It needs no SketchUp, no SketchUp SDK and no converter: the files are read and written in the browser with [OpenSKP](https://github.com/iamahsanmehmood/openskp) (MIT). OpenSKP is built by reverse engineering the file format and is not affiliated with Trimble or SketchUp.

Unlike STL or OBJ, a SketchUp file keeps the model as SketchUp draws it: **every edge and face**, including the lines that divide a flat face, and groups, components, materials, tags and dimensions.

## Features

- **Open .skp files** – _File › Import…_ or drag & drop. SketchUp 4 to 2026: the classic format up to 2020 and the newer one from 2021.
  - Faces with their holes, as SketchUp has them, and loose edges. Soft and smooth edges stay soft, hidden ones hidden.
  - Groups stay groups and components stay components; copies of a component share one definition.
  - Materials with colour, opacity and texture. A texture keeps its tile size.
  - Tags with their colour and visibility. The model's dimensions become dimensions.
  - Everything comes in as one group at SketchUp's own position, so the axes match.
- **Save as .skp** – _File › Export › SketchUp (SKP)_. Written in the SketchUp 2017 format, which SketchUp 2017 and later open.
  - Faces with holes, loose edges, groups, components with their copies, materials (a picture as texture), tags with visibility, dimensions.
- **Languages** – English, German, French, Spanish and Arabic.

## Limits

- Not read: texts, section planes, scenes, guides and per-face texture positions. A texture lies on the faces at its tile size.
- Not written: soft edges between faces (only loose edges keep soft and hidden), procedural textures and shaders (only their colour), texts, guides, scenes.
- Files are read in the browser tab; files of more than about 150 MB may need more memory than a tab has.
- Without this plugin the app reads `.skp` only through the local converter with the SketchUp SDK (development server).

What changed in which version: [CHANGELOG.md](CHANGELOG.md).

## Building and installing

```bash
cd plugins/sketchup
npm ci
npm run build
```

`npm run build` is a plain `vite build` (library mode, [`vite.config.ts`](vite.config.ts)); Vite and TypeScript come from the repository root, so run `npm ci` there as well. `npm test` checks the unit and placement conversion against OpenSKP's own reader. `npm run typecheck`, `npm run lint`, `npm run format` and `npm run i18n` check the rest.

Then in Shap3D.ai: _Plugins › Load plugin folder…_ and pick the folder `plugins/sketchup/dist`.

## Structure

```
plugins/sketchup/
  package.json      a package of its own – depends on openskp
  vite.config.ts    builds dist/: plugin.js (src/ and openskp), README, notices and package.json
  src/
    index.ts        the plugin (id, name, messages, activate)
    runtime.ts      what comes from the app: three.js and t()
    importSkp.ts    reads .skp and builds faces, edges, groups, components, materials, tags, dimensions
    exportSkp.ts    writes the model as .skp
    units.ts        inches ↔ metres, placements, colours
    i18n/*.json     the texts: en (source), de, fr, es, ar
  test/             node --test
  dist/             the installable plugin folder (not checked in)
```
