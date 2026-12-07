# STEP files for Shap3D.ai

Opens STEP files (`.step`, `.stp`) from CAD programs and saves the model as STEP – SolidWorks, Fusion, FreeCAD, Onshape, Inventor and others: assemblies come in as nested groups, parts as groups of faces with their names, and their colours as model materials. It reads with [OpenCascade](https://dev.opencascade.org) compiled to WebAssembly ([occt-import-js](https://github.com/kovacsv/occt-import-js)), which is loaded only while a file is read, in a worker that is gone afterwards.

![STEP: a small assembly – base plate, two bearing blocks and a shaft – read from a STEP file](docs/step.png)

## Use

_File › Import…_ (or drop the file on the model) and pick a `.step` or `.stp` file. The model stands on the ground at the origin, selected, one undo step; a message says how many parts and triangles it has.

- Curved faces come as many small triangles, their edges drawn soft – the body looks round, the outline stays.
- Units: whatever the file uses, the model gets metres.
- A part used several times in an assembly comes in as several groups, not as copies of one component.
- STEP holds exact surfaces (B-rep); Shap3D.ai keeps faces, so the import is a mesh of the surfaces – fine for placing, measuring, rendering and printing, not for further CAD work on the exact surfaces.

## Save as STEP

_File › Export › STEP_ writes the model as a STEP file (AP214, millimetres): every group or component with faces becomes a part with its name, a closed one a faceted solid, an open one surfaces, coloured by its materials. Hidden things stay out. The faces are flat polygons – round shapes come as their facets, as they are in the model. The package writes the file itself; OpenCascade is not loaded for it.

## Scripts

```js
s3d.step(text, { at: [0, 0, 0], name: 'Bracket' }); // text: the content of a STEP file
const saved = s3d.stepText(); // the model as STEP text – s3d.stepText(group) for one group
```

The first run reads the text in the background and runs the script again (as `s3d.scad()` does). See `docs/demo.js`.

## Build

```sh
npm install
npm run build   # dist/: plugin.js, occt-import-js (script and WebAssembly), README, notices and package.json
npm test        # STEP files read with OpenCascade – a fixture and what the package writes: names, metres, colours, holes
```

## Licence

The plugin is Apache-2.0; occt-import-js and OpenCascade are LGPL-2.1 and ship unmodified as separate files – see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
