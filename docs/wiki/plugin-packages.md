# Plugin packages

These stand-alone packages live in [`plugins/`](../../plugins). Each is built in its own folder and installed with _Plugins › Load plugin folder…_ – how packages work in general is described under [Writing plugins](plugins.md#plugin-packages).

## Installing and releasing

A package is installed in _Plugins_ from its folder (_Load plugin folder…_, the `dist/` of a build), from the zip of a plugin release (_Load plugin zip…_) or by URL (_From URL…_): a folder on a web server with the package's `package.json` – e.g. `https://<owner>.github.io/<repo>/plugins/level/latest/` – or a `.zip`. A plugin installed from a folder URL shows _Update to …_ when a newer version is at that URL. Zips from GitHub release pages cannot be loaded by URL in the browser (GitHub sends no CORS header for them) – download them, then use _Load plugin zip…_.

**Discover** (in _Plugins_) lists the plugins of the plugin catalog – the plugins of this repository and the community plugins – with _Install_, _Installed_ or _Update to …_; _Add catalog…_ adds a catalog of your own (a company's plugins, say: any `index.json` in the same form). Plugins from outside this repository ask before they install, since every plugin runs with full access to the app. The same catalog is shown on the [**plugin portal**](https://chris2011.github.io/shap3d.ai/) (the project's GitHub Pages), whose _Install_ buttons open the app with `?install=<plugin folder>` – the app asks, installs and shows the plugin manager.

**Listing a community plugin**: host your built plugin folder (its `dist/`, with `package.json` and `plugin.js`) where browsers may load it from other sites – GitHub Pages does – and add an entry to [`plugins/community.json`](../../plugins/community.json) in a pull request:

```json
{
  "id": "my-plugin",
  "name": "My plugin",
  "author": "Jane Doe",
  "url": "https://jane.github.io/my-plugin/",
  "homepage": "https://github.com/jane/my-plugin",
  "license": "MIT",
  "thumbnail": "thumbnail.png",
  "icon": "icon.svg"
}
```

The CI checks the entry (fields, a unique id that is not one of this repository's, the `package.json` at `url` naming that id and a version, its main script there); a maintainer reads the code before merging. The catalog then lists the version found at `url` – publishing a new version there updates it, so the review covers the host as much as the code.

`shap3d` in a package's `package.json` may also carry `name` (the name catalogs and the portal show) and `minAppVersion` (the oldest app version it works with; older apps refuse to install it) – the build copies every `shap3d` field into `dist/package.json`. `portal.thumbnail` (a picture in the package's folder, e.g. `docs/level.png`) is the picture the portal and _Discover_ show for a plugin of this repository – it stays out of the package; a community entry names its `thumbnail` itself (relative to its `url`). Without one the portal shows the plugin's initials. `portal.icon` (an SVG for a 24×24 view box drawn in `currentColor`, e.g. `docs/icon.svg`) is its icon in the portal and in _Discover_ – both show it as a mask in their own colour; a community entry names its `icon` itself. The plugin itself imports the same file (`import icon from '../docs/icon.svg?raw'`) for `icon` in its object, so the plugin manager shows it once it is installed. Each plugin has a page on the portal (`#/<id>`) with its README – relative links and pictures in it point into the plugin's folder in the repository (or next to a community plugin's `url`). How plugins are released on their own: [Development › Plugin releases](development.md#plugin-releases).

## The OpenSCAD plugin

<img src="../../plugins/openscad/docs/openscad-logo.png" alt="OpenSCAD logo" width="96" align="right">

The example package in [`plugins/openscad/`](../../plugins/openscad) runs the official [OpenSCAD](https://openscad.org) as WebAssembly: it opens `.scad` files (with `color()` turned into materials), adds _OpenSCAD_ as a language to the script editor (with examples), keeps a file library in the browser so `include`, `use`, `import()` and `text()` fonts work, provides `s3d.scad(code)` for JavaScript scripts, exports the model as an OpenSCAD `polyhedron()` and registers _OpenSCAD_ as a code format (_Open as code ▸ OpenSCAD_, _Convert to…_). It is written in TypeScript, split into modules, built with a plain `vite build` (library mode) and brings its texts in five languages as `messages` – a good template for plugin packages of your own. Because OpenSCAD is GPL-licensed, it is a package of its own (GPL-2.0-or-later) and never bundled with the app:

```bash
cd plugins/openscad
npm ci
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/openscad/dist`. Details in [its README](../../plugins/openscad/README.md).

![OpenSCAD code in the script editor – the OpenSCAD logo modelled with difference() and hull(), colours turned into materials](../../plugins/openscad/docs/openscad.png)

With the plugin switched on, _OpenSCAD_ also shows up when you right-click an object and choose _Als Code öffnen ▸_ – next to the built-in formats JavaScript, JSON and OBJ:

![Right-click › Als Code öffnen ▸ JavaScript (s3d), JSON, OBJ-Mesh and OpenSCAD](../screenshots/convert.png)

## The IFC plugin

The package in [`plugins/ifc/`](../../plugins/ifc) opens **IFC** files (BIM: Revit, ArchiCAD, Allplan, SketchUp …) and exports the model as **IFC4** or **IFC 2x3**. It reads them with [web-ifc](https://github.com/ThatOpen/engine_web-ifc) as WebAssembly – no server or converter, so it also works in the desktop app and a static deployment. web-ifc (MPL-2.0, about 7.5 MB) ships in the package, not in the app, and is only loaded on the first IFC import.

```bash
cd plugins/ifc
npm ci
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/ifc/dist`.

- **Import** of IFC 2x3, IFC 4 and IFC 4.3: project › site › building › storey and aggregated elements become nested groups, each IFC class becomes a tag (spaces, zones and openings start hidden), and the IFC class, GlobalId, attributes, property sets and quantities (in metres) are kept on the group. Elements that place the same geometry become copies of one component.
- **Export as IFC4 or IFC 2x3** (_Export › IFC4_ / _IFC 2x3_): spatial structure from classified groups (or a default storey), elements in their IFC class, triangulated geometry with materials and colours, property sets and quantities; GlobalIds and coordinates of imported elements are written back.
- **IFC properties** panel (right-click › _IFC properties…_): shows the IFC data of a group, sets its class and edits its properties; `s3d.ifc(group, { class, properties })` does so in scripts.
- **Limits:** triangles only (no parametric walls), types are read-only, 200,000 triangles per import.

Details in [its README](../../plugins/ifc/README.md).

## The SketchUp files plugin

The package in [`plugins/sketchup/`](../../plugins/sketchup) opens **SketchUp files** (`.skp`) and saves the model as `.skp` – in the browser, without SketchUp, its SDK or a converter. It reads and writes them with [OpenSKP](https://github.com/iamahsanmehmood/openskp) (MIT, built in, about 290 kB). Unlike STL or OBJ, which only carry triangles, a SketchUp file keeps every edge – also the lines that divide a flat face –, groups, components, materials, tags and dimensions.

```bash
cd plugins/sketchup
npm ci
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/sketchup/dist`.

- **Import** of SketchUp 4 to 2026: faces with holes, edges (soft, smooth, hidden), groups, components sharing their definition, materials with textures, tags and dimensions – as one group at SketchUp's own position.
- **Export as .skp** (_Export as SketchUp (SKP)_ in the command palette): SketchUp 2017 format, opens in SketchUp 2017 and later.
- **Limits:** no texts, section planes, scenes or guides; soft edges between faces and procedural textures are not written.

Details in [its README](../../plugins/sketchup/README.md).

## The LayOut plugin

The package in [`plugins/layout/`](../../plugins/layout) adds sheets for plans **next to the 3D model** – a workspace _Sheets_ that the switch _Model | Sheets_ in the top bar opens. It needs no dependencies of its own and is built like the others:

```bash
cd plugins/layout
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/layout/dist`.

![LayOut: a sheet with a perspective, two elevations and a top view at 1:100, title block in the bottom right](../../plugins/layout/docs/layout.png)

- **Sheets** in A4 to A1, Letter and Tabloid with frame and title block.
- **Viewports** show scenes of the model **live** – change the model and the sheet follows – at a drawing scale (1:1 … 1:1000) and as hybrid, raster or vector drawing. _From scenes_ puts up to four scenes on a new sheet with fitting scales.
- **The tools of a layout program**: text, labels, dimensions and angle dimensions (on a scaled viewport they measure the model), lines, freehand, arcs, pies, rectangles (rounded, lozenge, bulged), circles, ellipses, polygons, images, offset, fillet, chamfer, trim, extend, split, join, groups, style transfer – with line styles, fills and patterns.
- **Floor plan symbols** in real size – doors, windows, stairs, furniture, kitchen and bath, people, trees, cars – that take the scale of the viewport they are dropped on.
- **Sections per viewport** with filled cut surfaces, own face style and tags per viewport, titles with the live scale, layers, sheet templates and a document setup (grid, snapping, dimension units).
- **Presentation** of the sheets full screen, **SVG export** of a sheet and **printing** all sheets in their paper sizes (to PDF through the print dialog). The sheets are saved in the `.shap3d.json`.

![LayOut: a floor plan at 1:50 with door, window and furniture symbols, dimensions, room names and labels](../../plugins/layout/docs/layout-plan.png)

It builds on three parts of the plugin API made for it: workspaces, views rendered on demand (image and vector lines) and data on the model. Its `.vue` components use the app's Vue – see [its README](../../plugins/layout/README.md).

## The room planner plugin

The package in [`plugins/roomplanner/`](../../plugins/roomplanner) furnishes a room like a furniture store's planner – a panel _Room planner_ and a tool in the 3D view. No dependencies of its own; built like the others:

```bash
cd plugins/roomplanner
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/roomplanner/dist`.

![Room planner: a furnished living room with kitchen run, dining table, sofa corner and shelves; the panel with room figures, catalog and shopping list](../../plugins/roomplanner/docs/roomplanner.png)

- **Rooms** side by side – rectangles, L-shapes or free floor plans with **slanted and round walls** – with doors and windows, **sloped ceilings** (shed, gable, hip roof) with **roof windows** and **maisonettes** (an upper floor with a square or round stairwell); floor and living area, perimeter, wall area and volume; the walls between the camera and the room open up (doll's house view).
- **Catalog** of parametric furniture with thumbnails: living room, bedroom, a modular **wardrobe system** (sections, heights, depths, hinged or sliding doors, interior), **kitchen** (a whole kitchen run, base, wall and tall cabinets, island), dining, office, shelves (bookcase, cube shelf …), bathroom, kids, **stairs** (straight, quarter-turn, spiral – floor to floor) and extras.
- **Placing and moving with snapping**: back to the nearest wall and flush against it, sides snapping to walls and neighbours, R turns by 90°, collisions shown in red.
- **Measures** on the floor: room size, openings and the distances of a piece to walls and neighbours.
- A **shopping list** with CSV, and the script functions `s3d.room(…)` and `s3d.furniture(…)` for rooms from code.

![Room planner: an L-shaped maisonette with a sloped ceiling upstairs and a spiral stair through the stairwell](../../plugins/roomplanner/docs/roomplanner-maisonette.png)

![Room planner: a living room with a slanted and a round wall next to an attic room under a gable roof](../../plugins/roomplanner/docs/roomplanner-house.png)

The pieces are ordinary components of the model, built with the script API (`s3d.box`, `s3d.cylinder` …) – the app's own tools work on them too. Details in [its README](../../plugins/roomplanner/README.md).

## The basic shapes plugin

The package in [`plugins/primitives/`](../../plugins/primitives) is a catalog of basic shapes – cylinder, sphere, half sphere, cone, pyramid, wedge, torus, tube, barrel roof and gear – with their sizes in mm, placed with a click where the inference points. Each shape is built by an s3d script that the script editor can open. No dependencies of its own; built like the others:

```sh
cd plugins/primitives
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/primitives/dist`.

![Basic shapes: all ten shapes of the catalog in two rows; the panel with the tiles and the sizes of the chosen shape](../../plugins/primitives/docs/primitives.png)

`s3d.shape(kind, { at, …sizes })` builds one from a script. Details in [its README](../../plugins/primitives/README.md).

## The sections for fabrication plugin

The package in [`plugins/fabrication/`](../../plugins/fabrication) cuts the selected body into numbered plates at a fixed spacing – a stack of layers for a laser cutter, or two stacks slotted to plug together – lays them out on the laser's bed and saves them as SVG in mm (red lines to cut, blue numbers to engrave). The cuts are drawn over the model while its panel is open. No dependencies of its own; built like the others:

```sh
cd plugins/fabrication
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/fabrication/dist`.

![Sections for fabrication: a ring cut into 6 mm layers, the cuts drawn red over the model; the panel with axis, spacing and bed size](../../plugins/fabrication/docs/fabrication.png)

`s3d.slices({ axis, cross, spacing, thickness, width, height, gap })` sets them from a script. Details in [its README](../../plugins/fabrication/README.md).

## The parametric components plugin

The package in [`plugins/parametric/`](../../plugins/parametric) makes components that keep how they are built and their values – width, height, count, material – and build themselves again when one changes, every copy with them (like SketchUp's dynamic components; the build is an `s3d` script). A shelf, a table, a fence and stairs come ready to place; own ones are made with `s3d.parametric()`. The code runs only when a value changes, never on opening a model. No dependencies of its own; built like the others:

```sh
cd plugins/parametric
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/parametric/dist`.

![Parametric components: two copies of a shelf with six boards and a plinth; the panel with the shelf's values](../../plugins/parametric/docs/parametric.png)

Details in [its README](../../plugins/parametric/README.md).

## The humans plugin

The package in [`plugins/humans/`](../../plugins/humans) makes a whole person in one click – a rebuild of MPFB (MakeHuman for Blender), step 1. MakeHuman's base mesh and its 348 macro targets (CC0) come packed with it (`assets/makehuman.s3dh`, about 14 MB); gender, age, muscle, weight, height, proportions and the shares of three origins sit on sliders, and a slider let go shapes the person again as one undo step. Below them all 313 of MakeHuman's detail sliders – face, body, limbs, measures, body shapes, asymmetry – with symmetry, and MakeHuman's `.mhm` files open and save. Every human has MakeHuman's eyes fitted into its head; skin, eye colour and make-up come from the library or a few presets, and clothes, hair and body parts from the library are put on with a click – fitted to the body, the skin under them left out. A proxy from the library gives the body another topology, e.g. a low-poly one for crowds. Its library searches MakeHuman's community assets online (through the app's local service) and keeps downloaded ones, asset packs and a MakeHuman installation's files in the browser. A random grown-up is one click too, `s3d.human()` and `s3d.humanRebuild()` do it from scripts. No MakeHuman code, only its data formats. No dependencies of its own; built like the others:

```sh
cd plugins/humans
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/humans/dist`.

![Humans: four people of different gender, age, build and origin; the panel with the sliders of the selected woman](../../plugins/humans/docs/humans.png)

Details in [its README](../../plugins/humans/README.md).

## The freeform plugin

The package in [`plugins/freeform/`](../../plugins/freeform) makes subdivision bodies: a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark (written for the package) to a level from 0 (the cage) to 4. The cage stays with the group, so the level can change later; _To mesh_ lets it go. `s3d.freeform()`, `s3d.freeformLevel()` and `s3d.freeformToMesh()` for scripts.

```sh
cd plugins/freeform
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/freeform/dist`.

![Freeform: a box at the levels 0 to 3, a cylinder and a sphere; the panel with the sphere's levels](../../plugins/freeform/docs/freeform.png)

Details in [its README](../../plugins/freeform/README.md).

## The STEP files plugin

The package in [`plugins/step/`](../../plugins/step) opens STEP files (`.step`, `.stp`) from CAD programs: assemblies as nested groups, parts as groups of faces with their names, colours as model materials – and saves the model as STEP (each group a part, closed ones faceted solids). It reads with OpenCascade compiled to WebAssembly ([occt-import-js](https://github.com/kovacsv/occt-import-js), LGPL-2.1, shipped as separate files), loaded only while a file is read; it writes STEP itself. `s3d.step(text)` and `s3d.stepText(group?)` for scripts.

```sh
cd plugins/step
npm install
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/step/dist`.

![STEP: a small assembly – base plate, two bearing blocks and a shaft – read from a STEP file](../../plugins/step/docs/step.png)

Details in [its README](../../plugins/step/README.md).

## The analysis plugin

The package in [`plugins/analysis/`](../../plugins/analysis) lays three views over every visible face and follows the model as you work: **draft** against a pull direction (for moulds and 3D printing), **zebra** stripes (how smoothly faces join) and **curvature**. The views never change the model. No dependencies of its own; built like the others:

```sh
cd plugins/analysis
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/analysis/dist`.

![Draft analysis: a cup with sloped sides green, a block with straight walls red, a dome green above and blue below](../../plugins/analysis/docs/analysis.png)

`s3d.analysis(mode, options)` for scripts. Details in [its README](../../plugins/analysis/README.md).

## The decals plugin

The package in [`plugins/decals/`](../../plugins/decals) puts a picture – a label, a logo, a sign – onto a surface, also a curved one: projected straight along the surface's facing at the point clicked, laid over the faces' colours or pictures, saved with the model. No dependencies of its own; built like the others:

```sh
cd plugins/decals
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/decals/dist`.

![Decals: a bottle with a red label round its curve and a box with a blue print on its front](../../plugins/decals/docs/decals.png)

`s3d.decal(image, at, towards, options)` and `s3d.decalCanvas(width, height)` for scripts. Details in [its README](../../plugins/decals/README.md).

## The sun study plugin

The package in [`plugins/sunstudy/`](../../plugins/sunstudy) shows the shadows on the key days of the year (equinox, midsummer, midwinter) and the hours of sun every face gets on a day as colours from blue to red – for gardens, terraces, solar panels and the neighbours. It takes the latitude and north from _Model Info › Location_. No dependencies of its own; built like the others:

```sh
cd plugins/sunstudy
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/sunstudy/dist`.

![Sun study: a garden with a house, a shed and a tree-like block at the equinox – hours of sun as colours, blue on the north walls and in the house's shadow](../../plugins/sunstudy/docs/sunstudy.png)

`s3d.sunHours(month)` for scripts. Details in [its README](../../plugins/sunstudy/README.md).

## The photogrammetry plugin

The package in [`plugins/photogrammetry/`](../../plugins/photogrammetry) is for models from photos and scans. It matches a photo (like SketchUp's _Match Photo_: two lines per axis, the camera follows, trace over the photo, its colours onto faces) and reads in scans from RealityScan, Polycam, Meshroom or COLMAP (imported as OBJ, PLY or glTF): level a scan on three points of its floor and take its floor plan at a height as edges to trace over. Building from photos is planned. No dependencies of its own; built like the others:

```sh
cd plugins/photogrammetry
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/photogrammetry/dist`.

![Photogrammetry: a scanned room levelled on its floor, its floor plan at 1 m as edges; the panel with the steps](../../plugins/photogrammetry/docs/photogrammetry.png)

`s3d.levelScan(group, a, b, c)` and `s3d.floorPlan(group, height)` for scripts. Details in [its README](../../plugins/photogrammetry/README.md).

## The comments plugin

The package in [`plugins/comments/`](../../plugins/comments) puts numbered comment pins into the model, each with a text and the view it was written in – reply, mark as done, fly back to its view. The comments are saved with the model; the list goes out as Markdown. No dependencies of its own; built like the others:

```sh
cd plugins/comments
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/comments/dist`.

![Comments: a small house with two open comments pinned to the wall and the roof; the panel lists them, one with a reply](../../plugins/comments/docs/comments.png)

`s3d.comment(text, { at, view, resolved, replies })` adds one from a script. Details in [its README](../../plugins/comments/README.md).

## The windows and doors plugin

The package in [`plugins/openings/`](../../plugins/openings) sets parametric windows (sashes, glazing bars, sills) and doors (frame, leaf, handle) into any wall with a click – the hole is cut through the wall, as with push/pull onto its back. A schedule counts them and goes out as CSV. No dependencies of its own; built like the others:

```sh
cd plugins/openings
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/openings/dist`.

![Windows and doors: the walls of a small house with a front door and windows with one, two and three sashes and glazing bars; the panel with the settings and the schedule](../../plugins/openings/docs/openings.png)

![Arched windows, an arched glazed double door and a round window](../../plugins/openings/docs/openings-arch.png)

`s3d.opening(wall, { at, kind, width, height, sill, sashes, barsAcross, barsUpright, hinge, arch, round })` sets one from a script. Details in [its README](../../plugins/openings/README.md).

## The woodshop plugin

The package in [`plugins/woodshop/`](../../plugins/woodshop) is for woodworking: groups and components become boards with grain and edge banding, and the cut list of the whole model counts equal boards, adds up the edge banding and goes out as CSV; nesting lays the boards out on sheets and saves them as SVG or DXF. No dependencies of its own; built like the others:

```sh
cd plugins/woodshop
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/woodshop/dist`.

![Woodshop: a bookcase from oak boards, the left side selected; the panel with its board settings and the cut list](../../plugins/woodshop/docs/woodshop.png)

`s3d.board(group, { grain, bandLong, bandShort })` marks a board from a script. Details in [its README](../../plugins/woodshop/README.md).

## The shader materials plugin

The package in [`plugins/shaders/`](../../plugins/shaders) draws materials with GLSL shaders instead of pictures – wood, marble, granite, terrazzo, rust and patina, brick walls, checker and exposed concrete. No dependencies of its own; built like the others:

```bash
cd plugins/shaders
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/shaders/dist`.

![Shader materials: a table in oak, marble blocks, a terrazzo floor, a clinker wall, rusty steel and exposed concrete; the panel with the ready-made materials](../../plugins/shaders/docs/shaders.png)

- The patterns are **solid** – computed from the point in the object's own coordinates – so they run round every edge without seams and move with the object.
- The shaders appear with the textures in the **Materials panel** (_Texture › Shaders (plugins)_); their parameters (colours, ring count, vein sharpness, brick size …) are sliders and colour pickers there.
- A panel with **ready-made materials** (oak, walnut, Carrara, Nero Marquina, terrazzo, rusty steel, copper patina, clinker, exposed concrete …), and `s3d.shaderMaterial('oak')` or `s3d.material(name, colour, { shader: 'shaders.wood', params })` in scripts.
- **Relief and gloss** from every pattern (mortar joints, formwork, polished marble …), and **own materials mixed from layers**: a base pattern and up to three more on top, each with strength and size, with a live preview.

It uses `context.materials.registerShader` – the way to add shaders of your own is in [its README](../../plugins/shaders/README.md). Without the plugin, materials with a shader show their colour; export formats keep the colour too.

## The model marketplace plugin

The package in [`plugins/marketplace/`](../../plugins/marketplace) searches public 3D sources from a panel in the right-hand bar and loads a model into the current one. It needs no dependencies of its own.

```bash
cd plugins/marketplace
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/marketplace/dist`.

- **Sources**: Poly Haven, Wikimedia Commons and OpenStreetMap buildings without a key; Sketchfab (loading), Thingiverse and MyMiniFactory with your own key, marked in the panel as not tested.
- **Loading** in a worker with progress, _Cancel_ and a limit of 256 MB. A glTF with its parts or a zip becomes one `.glb`; the app's import then makes the faces. A textured material becomes the mean colour of its picture.
- **Credits**: author, licence and source stay on the imported group, and _In this model_ copies them as text. Exports to other formats do not carry them.

Details in [its README](../../plugins/marketplace/README.md).

## The brick designer plugin

The package in [`plugins/bricks/`](../../plugins/bricks) builds with clamp bricks in a mode of its own: pick a brick and a colour, click to place it on the stud grid. It needs no dependencies of its own.

```bash
cd plugins/bricks
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/bricks/dist`.

![Brick designer: a small house on a baseplate, the panel with colours and catalog](../../plugins/bricks/docs/bricks.png)

- **Catalog**: bricks, plates, tiles, slopes, round parts, arches, frames and baseplates made by the plugin in the measures of the 8 mm grid; they work without a network.
- **Placing**: a brick snaps to the studs and comes to rest on what is below; turn, move, copy, paint and delete; a parts list with CSV.
- **Finished models**: six of its own without a network, 38 whole sets from LDraw's collection with every part in its place, or your own `.ldr` or `.mpd` file; placed as one piece, counted brick by brick.
- **More parts**: any part of the LDraw library by its number, through a current copy (the library itself sends no CORS header), with author and licence in the parts list; searching by name through Rebrickable with your own key, marked in the panel as not tested.

Details in [its README](../../plugins/bricks/README.md).

## The noise plugin

The package in [`plugins/noise/`](../../plugins/noise) brings procedural generation from seeded noise – simplex noise (fBm, ridged, billow) and cellular (Voronoi) noise – to the app. No dependencies of its own; built like the others:

```bash
cd plugins/noise
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/noise/dist`.

![Noise terrain: an island with water, snow, woods and rocks; the panel with the terrain settings](../../plugins/noise/docs/noise.png)

- **Noise terrains** with a live preview: seed, scale, height, octaves, persistence, lacunarity, warp, island falloff, terraces, water and snow, five presets. They store their height grid in the terrain plugin's format, so the **Terrain tool sculpts them further**.
- **Trees** grown from seeds (oak, birch, pine, palm) and **erosion** for terrains (raindrops dig gullies and fill valleys), **rivers** dug through the valleys and **roads** that find the gentlest way, with bridges.
- **Scattering** trees, bushes, rocks or the model's own components – on a terrain, on selected faces or **along selected edges** (an avenue) – gathered by a noise mask.
- **Stones** from cellular noise: flagstones, cobbles, slabs and dry walls as real stones with joints and chamfers, on selected faces or an area.
- **Facades** with windows, shutters, balconies and shops on walls or whole groups, and **cities** of streets, blocks and buildings whose heights follow a density map – with pitched roofs, perimeter blocks round courtyards, parks, street trees and road markings – on flat ground or on a terrain, where the blocks become terraces on retaining walls – and **villages** on the gentle slopes, connected by roads.
- **Deforming** groups: twist, taper, bend and roughen with 3D noise – boxes become towers, columns or boulders; three material shaders (_Noise_, _Cells_, _Facade_).
- `s3d.noise`, `s3d.fbm`, `s3d.cellNoise`, `s3d.noiseTerrain`, `s3d.scatter`, `s3d.tree`, `s3d.erode`, `s3d.river`, `s3d.road`, `s3d.villages`, `s3d.paving`, `s3d.facade`, `s3d.city` and `s3d.noiseDeform` for scripts.

![Stones: flagstones, cobbles, slabs and a dry stone wall from cellular noise](../../plugins/noise/docs/noise-stones.png)

![City: towers in the centre, perimeter blocks and pitched roofs at the edges, parks, street trees and road markings](../../plugins/noise/docs/noise-city.png)

![City on a terrain: block terraces on retaining walls, streets following the ground](../../plugins/noise/docs/noise-hillcity.png)

![Villages on the slopes of a valley, connected by gravel roads](../../plugins/noise/docs/noise-villages.png)

![Trees: oaks, birches, pines and palms grown from seeds](../../plugins/noise/docs/noise-trees.png)

![Rivers and roads: a river through the valleys, a road crossing it on bridges and a gravel path](../../plugins/noise/docs/noise-routes.png)

More pictures (erosion, scattering, facades, deforming) and all options in [its README](../../plugins/noise/README.md).

## The level editor plugin

The package in [`plugins/level/`](../../plugins/level) puts game objects into the model and exports them for game engines. It needs no other plugin – a terrain from the noise plugin is just geometry the objects stand on. Built like the others:

```bash
cd plugins/level
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/level/dist`.

![Level editor: an arena with spawn points, pickups, a jump pad and linked teleporters; the level mode and the Level panel](../../plugins/level/docs/level.png)

![Level editor: a mansion blocked out on the grid with stairs to a gallery and a doorway cut by a level door](../../plugins/level/docs/level-blockout.png)

![Test run through a fixed camera in the blocked-out mansion](../../plugins/level/docs/level-play.png)

![Test run in the mansion at night with the torch](../../plugins/level/docs/level-night-play.png)

![Level editor: a house with a locked door, a trigger that switches the camera and lets zombies come, the cameras' views](../../plugins/level/docs/level-house.png)

- **Blockout**: rooms, corridors and stairs drawn on a grid (key K) and built with floors, walls and ceilings – corridors open into rooms, level doors cut doorways.
- **Level objects** for an arena shooter or a survival horror house: spawn points, enemies, waypoints, triggers, hazards, sound zones, pickups, doors with lock and key, save points, fixed cameras, jump pads and teleporters – components of the model, each placed object with its own id and properties (plugin data on the instance).
- **Actions** of triggers and pickups: open or unlock a door, let enemies come, switch the fixed camera, teleport, play a sound, show a message – drawn as dashed links, the cameras' views too.
- **Placing** with the _Place level object_ tool (J) on any surface, R turns; the **Level panel** edits name, id, properties and actions and lists all objects with **checks** (a locked door whose key nothing gives, links to nothing, no first camera …).
- **Generated floor plans** from a seed – rooms, corridors with loops and, when wanted, start, lights, enemies, health, save point and goal.
- **Engine templates** for Godot 4, Unity and Unreal: a script that builds the level's game objects in the engine next to the model's GLB.
- **Light and atmosphere**: lamps and spots that triggers switch, daylight down to a dark night, fog – shown while editing and in the test run, where the player has a torch.
- A **test run** (P): walk through the level with collision – first person, from behind or through the fixed cameras – while triggers, doors and keys, pickups, teleporters, jump pads and hazards work.
- A **level mode** (_Model | Level_ in the top bar) with only the level tools and panels.
- **Export**: the model as glTF and a **level file** (JSON) with id, kind, glTF node, position, rotation, scale, properties and actions of every object in glTF's space.
- The data format `level.object` and `s3d.levelObject`, `s3d.levelObjects` and `s3d.levelFile` for scripts.

More in [its README](../../plugins/level/README.md).

## The physics plugin

The package in [`plugins/physics/`](../../plugins/physics) simulates the model's groups and components as rigid bodies with [Rapier](https://rapier.rs) (WebAssembly, shipped next to `plugin.js` and loaded on the first start). It needs no other plugin and does not change the model while it runs – `display.place` shows the bodies where they are. Built like the others:

```bash
cd plugins/physics
npm install
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/physics/dist`.

![Physics: a pyramid of crates hit by balls, an ice block sliding down a ramp, dominoes and a pendulum, with the Physics panel](../../plugins/physics/docs/physics.png)

![A robot arm on four hinges with motors following a program, sweeping crates off a table](../../plugins/physics/docs/physics-robot.png)

![A wind tunnel: smoke lines show the air flowing around a car, a pillar and a wall](../../plugins/physics/docs/physics-tunnel.png)

- **Simple and advanced**: the panel opens in a simple view – _Falls_ / _Stays put_ / _Ignore_, the material as tiles, a push at the start, and hinge, rope, spring or glue with a one-click motor; _Advanced_ has every value. A **physics mode** (_Model | Physics_) and an eight-step **guide** with a practice scene get beginners going.
- **Timeline and video**: drag back to any moment of what was simulated, go on from there; record the view as MP4/WebM.
- **Bodies**: dynamic, static, moving (kinematic) or ignored – with material, mass, shape (convex hulls per part, box, sphere, cylinder, exact faces), start speed and turn; loose faces and plain groups are the still world, a ground at height 0 catches what falls.
- **Joints**: hinges and sliders with limits and motors driven by a position, a speed or a program over time (a robot arm), ball joints, fixed joints, ropes and springs – set up with the _Joint_ tool or in the panel, driven by hand while it runs.
- **Forces**: a constant force, thrust that turns with the body, lift of a wing, air drag and wind.
- **Regions**: water that floats bodies by their density, a liquid of drops, and a wind tunnel with smoke lines coloured by speed.
- **Start, pause, step, reset and keep** (the places into the model as one undo step), the _Pull_ tool to drag bodies while it runs, trails of moving bodies.
- The data format `physics.body` and `s3d.physicsBody`, `s3d.physicsJoint`, `s3d.physicsSettings` and `s3d.physicsStart` for scripts, with eight demos as examples.

More in [its README](../../plugins/physics/README.md).

## The animation plugin

The package in [`plugins/animation/`](../../plugins/animation) makes films of the model with keyframes, the way Blender does – on groups and components, materials, cameras, lights and the sun. It needs no other plugin and no library, and does not change the model: the 3D view shows the animation on top of it (`display.place`, `lighting`). Built like the others:

```bash
cd plugins/animation
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/animation/dist`.

![A little film: a car on a road with its motion path, a bouncing ball, a windmill and two cameras – the timeline under the 3D view and the Animation panel](../../plugins/animation/docs/animation.png)

![A camera flight around a house at dusk, seen through the camera: a lamp and glowing windows](../../plugins/animation/docs/animation-camera.png)

- **Simple and advanced**: the panel opens in a simple view – Play, three steps to a first movement, ready-made movements (spin, bounce, swing, pulse, fades, appear, follow a path), a camera from the view or one that flies around the model, and the film; _Advanced_ has every value with a key diamond. An **animation mode** (_Model | Animation_) and an eight-step **guide** with a practice scene get beginners going.
- **Keys**: the I key (the selected groups, or the camera), auto-keying of every move, turn or scale with the app's tools.
- **Timeline**: play, scrub, frame rate, start and end, shots on the ruler; a **dope sheet** to pick, move and delete keys and a **graph editor** with keys and Bézier handles to drag – constant, linear, Bézier, easings, back, bounce, elastic, repeating channels.
- **Paths, look-at and parents**: a group or a camera follows another group's edges, turns towards a group; groups inside groups move with them, each about its own pivot.
- **Cameras and shots**: cameras keyed by position, target and lens, shots that cut between them, looking through the shot's camera.
- **Sun, lights and colours**: the sun's hour and daylight, lamps and spots, a group's colour, opacity and visibility, a material's colour.
- **Rendering**: frame by frame at a fixed frame rate through the shot's camera – a video (MP4 or WebM via `MediaRecorder`) or PNG images in a ZIP, at HD, Full HD, square, upright or the view's size.
- The data formats `animation.object` and `animation.scene` and `s3d.animate`, `s3d.animateKeys`, `s3d.animatePath`, `s3d.animateLookAt`, `s3d.animateCamera`, `s3d.animateShot`, `s3d.animateSun`, `s3d.animateLight`, `s3d.animateMaterial`, `s3d.animateScene`, `s3d.animatePlay`, `s3d.animateRender` and `s3d.animateClear` for scripts, with four demos as examples.

More in [its README](../../plugins/animation/README.md).
