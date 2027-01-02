# Changelog

All notable changes to Shap3D.ai are listed here – newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). Until 1.0 every minor version may bring larger changes.

Versions before 0.7.0 were not tagged at the time; they are reconstructed from the Git history and grouped by development phase.

The built-in plugins and the plugin packages ([OpenSCAD](plugins/openscad), [IFC](plugins/ifc), [LayOut](plugins/layout), [Room planner](plugins/roomplanner), [Shader materials](plugins/shaders)) have their own version numbers. A plugin's version only goes up when the plugin itself changes – new features (including whole new languages) raise the minor version, fixes and translations of a few new texts the patch version. The new version is given in brackets at the entry, e.g. _(AI assistant 1.2.0)_; every plugin has its own changelog with the details (linked in the table below).

| Version                     | Date       | In one sentence                                                                                                                                                                            |
| --------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [0.41.0](#0410--2027-01-02) | 2027-01-02 | Scripts make scenes, scenes keep the exploded view, the view comes out as a PDF in a drawing scale, and scripts leave no hidden copies behind                                              |
| [0.40.0](#0400--2027-01-01) | 2027-01-01 | The 3D printing check finds thin walls, sections show each material's own pattern, and lines, soft edges and big files come in better and faster                                           |
| [0.39.0](#0390--2026-12-27) | 2026-12-27 | Materials of imported and exported files are complete: gloss, holes, tints, glowing materials and colours that run within a face; the sun of a file comes in                               |
| [0.38.0](#0380--2026-12-26) | 2026-12-26 | Lights, camera flights and material colours of imported files come in with their motion, and exported files hold all of it, the sun too                                                    |
| [0.37.1](#0371--unreleased) | –          | Moving parts beside a figure keep their motion on import                                                                                                                                   |
| [0.37.0](#0370--unreleased) | –          | All animations of an imported file come in                                                                                                                                                 |
| [0.36.0](#0360--unreleased) | –          | Figures from glTF files bring their skeleton along                                                                                                                                         |
| [0.35.0](#0350--unreleased) | –          | Copies in an imported file come in as one component; exported files hold each component once, keep soft edges smooth and carry attributes                                                  |
| [0.34.0](#0340--unreleased) | –          | The FBX writer writes cameras                                                                                                                                                              |
| [0.33.0](#0330--unreleased) | –          | Parts turned in an imported file keep their turn – a slanted beam has slanted axes                                                                                                         |
| [0.32.0](#0320--unreleased) | –          | The cameras of an imported file become scenes                                                                                                                                              |
| [0.31.0](#0310--unreleased) | –          | Imported models keep their tree of groups and the values of their nodes; scripts find groups and read their attributes                                                                     |
| [0.30.0](#0300--unreleased) | –          | A wet layer for materials – eyes, varnish and car paint mirror the light                                                                                                                   |
| [0.29.1](#0291--unreleased) | –          | Fine and coarsened imported models no longer show short lines scattered over their curves                                                                                                  |
| [0.29.0](#0290--unreleased) | –          | Colours per point of scans, PLY and OBJ files come in as the faces' colours                                                                                                                |
| [0.28.0](#0280--unreleased) | –          | A 3D file picked or dropped together with its .mtl, .bin and pictures brings them all along                                                                                                |
| [0.27.0](#0270--unreleased) | –          | Imported models bring their normal, roughness, metalness and ao pictures along                                                                                                             |
| [0.26.0](#0260--unreleased) | –          | Imported models show their pictures as the file lays them on – also after drawing on them, pushing and joining                                                                             |
| [0.25.0](#0250--unreleased) | –          | Hair that shines like hair, denser on the finer quality levels, and pictures with holes that do not thin out from afar                                                                     |
| [0.24.0](#0240--unreleased) | –          | Materials light goes into – skin with pores on the finer quality levels                                                                                                                    |
| [0.23.0](#0230--unreleased) | –          | Quality levels for the view – studio light and fine shadows on strong graphics cards – and a benchmark that finds the right one                                                            |
| [0.22.1](#0221--unreleased) | –          | Big models with pictures of their own build many times faster                                                                                                                              |
| [0.22.0](#0220--unreleased) | –          | Skins swell as they bend – plugins add shapes that follow the bones, like a biceps                                                                                                         |
| [0.21.1](#0211--unreleased) | –          | Bent skins ten times faster – a whole person keeps up while animating                                                                                                                      |
| [0.21.0](#0210--unreleased) | –          | Plugins bend a group with bones – a skin over a skeleton, only in the view                                                                                                                 |
| [0.20.0](#0200--unreleased) | –          | See-through parts of pictures are cut out – hair, leaves, lace                                                                                                                             |
| [0.19.0](#0190--unreleased) | –          | Faces carry texture coordinates – a picture lies on as a file or plugin says                                                                                                               |
| [0.18.0](#0180--unreleased) | –          | Plugins reach files on servers without CORS through the app's local service                                                                                                                |
| [0.17.1](#0171--unreleased) | –          | Big models seen from afar no longer show what lies behind their faces                                                                                                                      |
| [0.17.0](#0170--unreleased) | –          | Materials laid on from above, like an aerial photo on a terrain                                                                                                                            |
| [0.16.1](#0161--unreleased) | –          | The context menu stays inside the window                                                                                                                                                   |
| [0.16.0](#0160--2026-12-08) | 2026-12-08 | Dimensioned sketches, hatch patterns on section cuts, PDF pages as pictures, and scripts and plugins reach booleans, holes, mirror, pattern, shells, rounded edges, sketches and variables |
| [0.15.0](#0150--2026-12-02) | 2026-12-02 | Huge GLB files come in whole and coarser, and plugins can follow the undo steps                                                                                                            |
| [0.14.0](#0140--2026-12-01) | 2026-12-01 | Ted M., a companion who explains the tool in hand and answers questions                                                                                                                    |
| [0.13.0](#0130--2026-11-28) | 2026-11-28 | Versions, a history of the procedures, shells, holes and a 3D printing check, and snapping that holds at the rim for edges, axes and lines too                                             |
| [0.12.0](#0120--2026-11-27) | 2026-11-27 | Variables: named values as #name in every typed length, followed by editable groups                                                                                                        |
| [0.11.0](#0110--2026-11-26) | 2026-11-26 | Exact solids with manifold-3d, holes, drawing axes, gumball, sections by tag and textures on import                                                                                        |
| [0.10.0](#0100--2026-11-01) | 2026-11-01 | A bigger plugin API – workspaces, modes, lights, display, data – and scripts in a worker                                                                                                   |
| [0.9.0](#090--2026-10-25)   | 2026-10-25 | Scene tabs, outliner by tags, guide points – and IFC as a plugin package                                                                                                                   |
| [0.8.0](#080--2026-10-22)   | 2026-10-22 | Native desktop app with Tauri – executable and installers                                                                                                                                  |
| [0.7.0](#070--2026-10-22)   | 2026-10-22 | Remote control: REST API, Swagger UI and MCP server, plus Docker                                                                                                                           |
| [0.6.0](#060--2026-10-20)   | 2026-10-20 | Code completion and five languages                                                                                                                                                         |
| [0.5.0](#050--2026-10-19)   | 2026-10-19 | Plugin system – terrain, imports, AI and 3D text become plugins                                                                                                                            |
| [0.4.0](#040--2026-10-18)   | 2026-10-18 | Welcome tour, command palette, rulers, Tailwind and VueUse                                                                                                                                 |
| [0.3.0](#030--2026-10-16)   | 2026-10-16 | First version in this repository                                                                                                                                                           |

Plugin versions per app version (**bold** = new version, plain = unchanged, – = not there yet):

| Plugin                                                                 | 0.5.0     | 0.6.0     | 0.7.0     | 0.8.0     | 0.9.0     | 0.10.0    |
| ---------------------------------------------------------------------- | --------- | --------- | --------- | --------- | --------- | --------- |
| [AI assistant](src/plugins/builtin/ai/CHANGELOG.md) (`ai`)             | **1.0.0** | **1.1.0** | **1.2.0** |
| [Terrain](src/plugins/builtin/terrain/CHANGELOG.md) (`terrain`)        | **1.0.0** | **1.1.0** |
| [Import formats](src/plugins/builtin/imports/CHANGELOG.md) (`imports`) | **1.0.0** | **1.1.0** |
| [3D text](src/plugins/builtin/text3d/CHANGELOG.md) (`text3d`)          | **1.0.0** | **1.1.0** |
| [Languages](src/plugins/builtin/i18n/CHANGELOG.md) (`i18n`)            | –         | **1.0.0** | **1.0.1** | **1.0.2** | 1.0.2     | **1.0.3** |
| [Remote API](src/plugins/builtin/remote/CHANGELOG.md) (`remote`)       | –         | –         | **1.0.0** |
| [OpenSCAD](plugins/openscad/CHANGELOG.md) (package)                    | **1.2.0** | **1.4.0** | **1.4.1** |
| [IFC](plugins/ifc/CHANGELOG.md) (package)                              | –         | –         | –         | –         | **1.0.0** | 1.0.0     |

## [0.41.0] – 2027-01-02

### Added

- **Scenes from scripts**: `s3d.scene(name, { view, position, target, fov, ortho, hidden })` adds a scene or changes the one of that name, `s3d.scenes()` lists them, `s3d.removeScene(name)` takes one away.
- **Plugins keep what they show with a scene** (`display.scenes` for plugins): the exploded view of the _Animation_ plugin is part of a scene now.

### Fixed

- **What a script deletes leaves the model**, in the file and in memory too, and `s3d.clear()` takes the old components along unless the script places them again. Until now a script run again and again with `s3d.clear()` left a hidden copy of everything each time.

## [0.40.0] – 2027-01-01

### Added

- **The 3D printing check finds walls that are too thin**: faces with less than 0.8 mm (or what you enter) behind them, and how thin the thinnest wall is. All findings show in colour on the body. In scripts `group.printCheck({ overhang, wall })` gives all findings.
- **Section cuts show each material's own pattern**: _Materials › In sections_, e.g. concrete next to insulation in one wall; without one the pattern from _Styles_ stays. A body takes the pattern of the material most of its faces show. In scripts `s3d.material(name, color, { hatch })`.
- **Plugins can show work in the background in the status bar**: `ui.addStatusBarItem({ text, share? })`, a text with a small progress bar.
- **Lines of imported files come in** as edges without faces – outlines, axes and drawings in glTF, OBJ and Collada files, in the groups they lie in. A line along the edge of a face is that edge. A file of lines alone opens too.
- **Edges without faces go into GLB, glTF and OBJ files** as lines; they were left out. The objects of an OBJ file are named after their groups.
- **Soft and hard edges come in as the file shades them**: a gentle bevel keeps its lines, a coarse cylinder loses those of its facets. Folds over 50° stay lines. Until now every fold under 25° became soft, and still does where a file shades all faces flat or says nothing (STL).

### Changed

- **Round models show sooner**: shading soft edges smoothly takes about half the time, in the view and in exports.
- **Scripts that call a plugin's function start at once** instead of trying in the background first, where such functions never work.
- **Coarse curves look round**: soft edges up to 50° (was 30°) are shaded smoothly, so a tube of eight sides shows no flat strips any more, in the view and in exported files. A click takes such a curve as one surface.
- **Big files come in faster**: about twice as fast with 200,000 triangles, three times for small, fine parts such as 3D prints. Files of many parts use several processor cores at once. One big mesh is built in about half the computing time again.

### Fixed

- **Emptying the workspace frees the memory of big imports**: what was deleted stayed in the model unseen, in the autosave and in saved files too. Components are gone from the panel then as well; undo brings everything back. Deleted groups leave the model at once, deleted components can still be placed again.
- **Undo steps take less memory** after a reload or a change of tabs, where each one kept the whole model again, and their limit of 256 MB holds.
- **Pasted components are complete** when they were purged meanwhile or come from another model tab.
- **Big STL files come in coarser again, not cut off**: meshes that keep three points of their own for every triangle stayed as fine as they were, however many triangles they had.
- **Hard edges stay when a big file is made coarser**: the body lines of a car or a gentle bevel keep their place and stay lines, as the file shades them. Until now they were smoothed away.
- **STL files without directions for their faces** (`0 0 0`, as many programs write them) no longer show every edge as a line.
- **Big files whose meshes have several materials come in whole**: such meshes (usual in FBX files) are now made coarser too when a file has more than 200,000 triangles. Until now they kept their detail, and parts of the model were missing.
- **OBJ files whose objects have lines keep their faces:** they came in without them.
- **Levels of detail no longer lie on top of each other** when a file keeps them under names like `Tree_LOD0`, `Tree_LOD1`: only the finest comes in, and the import message says how many were left out. Levels laid out side by side all stay.
- **Collision bodies of game files no longer cover the model:** parts named after a mesh of the file as Unreal does (`UCX_Crate_01`, also `UBX_`, `USP_`, `UCP_`, and beside `Crate_LOD0`), or as Godot does (`Crate-colonly`), stay out, and the import message says how many. A file that holds nothing else still comes in.

## [0.39.0] – 2026-12-27

### Added

- **The sun of a file comes in** (glTF, GLB, FBX, Collada) when it is imported into an empty model: hour, month, latitude and north are set so that shadows fall as in the file. A sun that wanders or changes its strength over time comes in as keys of the hour and the daylight (Animation plugin). A model that already holds something keeps its sun.
- **Colours run from corner to corner within a face**: scans, PLY, glTF, GLB and OBJ files with colours per point look as in the file, no longer one flat colour per face. The gradient stays in place when faces are cut, joined, pushed and copied, and is saved with the model; painting a face replaces it. `v x y z r g b` lines in `s3d.mesh` do the same.
- **glTF, GLB and OBJ files hold these colours** as vertex colours, in one mesh instead of one material per colour. USDZ files get the mean colour of each face.
- **Materials can glow**: lamps, screens and embers shine by themselves, in their own colour or picture, in a colour of their own (_Materials › Physical › Glow_) or as a picture says. They do not light other things in the view, but do in the render preview. `s3d.material(name, colour, { glow, glowColor, maps: { glow } })` sets it. Glowing materials come in from glTF, GLB and OBJ files, and glTF, GLB and USDZ files hold them.
- **Exported materials are complete**: the normal, roughness, metalness and ao pictures go into glTF, GLB and USDZ files, the wet layer into glTF and GLB, and pictures with holes (hair, leaves) are cut out there as in the view. Until now a file held the colour picture and plain values only.
- **The wet layer and the holes of pictures come in** from glTF and GLB files.
- **A separate picture for the holes counts**: where a file keeps the see-through parts of a material in a picture of its own (`map_d` in OBJ), they are cut out.
- **Colours per corner tint a picture** as the glTF format wants it: shading and dirt baked into the points of a glTF or GLB file show over its pictures, in the view, in the render preview and in exported glTF and GLB files. Until now the picture hid them. FBX and OBJ files keep the picture alone, as other programs show them.
- **Pictures that lie otherwise than the colour picture lie right**: files that spread their ao picture over the whole object, or repeat a fine relief more often than the colour, look as meant. Faces keep a second set of texture coordinates for them, also when they are cut, joined and copied, and glTF, GLB and USDZ files hold it. Until now such a picture lay like the colour picture, with dark spots in the wrong places.
- **Equal pictures stay one material** when several meshes of a file show different parts of them. Until now there could be one per mesh.
- **Tinted pictures come in tinted**: a material's colour multiplies its picture as in other viewers. Until now the picture came in without it.
- **TGA pictures come in**, inside a file or picked together with it.
- **Metal and gloss come in without pictures too**: a chrome or varnished material of a file looks like it, with a colour picture or plain, and its normal, roughness, metalness and ao pictures come along even when it has no colour picture.

### Fixed

- **`s3d.mesh` colours its faces** after `v x y z r g b` lines – until now it dropped the colours.
- **Shapes are lit as they stand**: light and shadow on a surface follow a shape (a smile, a bulging muscle) – until now it was shaded as at rest and looked flat. Hard edges stay hard, soft ones soft. glTF files carry these normals too, so other programs show the same.
- **Points no bone holds stay in place in glTF and GLB files** too, as they do in the view. Until now they went along with the first bone of the figure. A resting bone called _neutral_bone_ holds them there. Shapes move such points too.

## [0.38.0] – 2026-12-26

### Added

- **The lights of a glTF, GLB or Collada file come in**: point lights and spots with their place, direction, colour, strength and cone stand on the timeline, where the Animation plugin shows them. The 16 strongest are taken; lights far too bright for the view get darker together. A light that moves in the file keeps its motion as keys: that of the clip the timeline gets, or else of the first one it moves in. Suns are left out, and so are lights when the file is placed by hand.
- **A camera that moves in an imported file keeps its flight**: it becomes a camera of the timeline with keys for its place, target and lens, besides the scene it makes as before. The film is seen through the first one, unless there are shots already. A camera that tilts sideways is held level, and one without perspective stays a scene only.
- **glTF and GLB files hold everything the timeline changes**: colour and opacity of materials and groups, colour, strength, range and cone of lights and the lens of the camera are written over time and read again (extension `KHR_animation_pointer`). Programs that do not know the extension show them unchanging, as before.
- **Materials of an FBX file that change over time keep their colour and opacity as keys** on the timeline. Such a material is always a new one in the model, so nothing that has a material of the same name changes with it.
- **An animated sun goes into glTF and GLB files** as a directional light that wanders over the sky and dims with the daylight. On import the suns of a file are left out as before, the model has its own.

## [0.37.1] – Unreleased

### Fixed

- **Parts that move beside a figure keep their motion** when a glTF, GLB or FBX file comes in – a door next to a walking person, in every clip of the file. Until now only the figure moved and the parts stood still.

## [0.37.0] – Unreleased

### Added

- **All animations of a glTF or GLB file come in**, on figures and on moving parts. The first one is on the timeline, the others are clips the Animation plugin (1.8.0) switches to. Until now all but the first were lost.
- **The glTF and GLB export writes every clip** as an animation of its own under its name: first what the timeline plays, then the others. Plugins offer them with `display.motion({ clips })`.

### Changed

- Motions of many bones export faster – about three times with 60 bones in a chain.

## [0.36.0] – Unreleased

### Added

- **Figures from glTF and GLB files bring their skeleton along**: the bones become groups inside each other, the meshes bend with the weights of the file. The Animation plugin (1.7.0) poses, keys and mirrors them. What only hangs on a bone, like a sword in a hand, moves with it.
- **Figures from glTF and GLB files bring their animation along**: the bones get keys on the timeline of the Animation plugin, only where the motion needs them. The timeline grows to the length of the motion. A file with several animations brings its first one.
- **Moving parts of glTF and GLB files keep moving**: a door that opens or a wheel that turns comes in as a group with keys, turning about its own hinge or hub.
- **Shapes of glTF and GLB files** (morph targets, blend shapes) come in with their names, strengths and keys, on figures and on plain meshes; the Animation plugin (1.7.0) has a slider for each.
- **The glTF and GLB export writes what bends and moves** when the Animation plugin (1.7.0) is on: bones, weights, shapes and the animation with a key per frame, as the view plays it. What the animation hides goes away there too (scaled to nothing, glTF has no other way), and the camera of its shots comes along with its flight. So do its lights, as bright as they get.
- **Plugins can offer their motion to exports**: `display.motion({ range, show, restore, joints, camera?, lights? })` – the FBX, glTF and GLB exports ask for each frame and write what the view shows.

### Fixed

- Imported animations no longer show at full size what the file scales to nothing, and a jump between two keys comes at its frame, not one later.
- Figures from glTF files stand as their bones hold them. Until now their points were taken as stored, so some came in lying down, far too big or in pieces.

## [0.35.0] – Unreleased

### Added

- **Exported glTF and GLB files carry the attributes of groups and components** (as `extras`), and FBX files as user properties. Blender shows them as custom properties, and importing the file again brings them back.
- The scene built for exporters knows its faces whole (`polygonsOf`), not only as triangles – the FBX export (Import formats 1.11.0) writes them so.
- **Copies in an imported file come in as one component.** Four equal chairs in a glTF, FBX or other file with a tree of parts are one component standing in four places – also turned, scaled or mirrored – so changing one changes all. Files that write the mesh again for each copy are recognised too.

### Changed

- The limit of 200 000 triangles counts a component once: a hall with hundreds of equal chairs comes in with all its detail. With the copies up to 2 million triangles come in before the model is made coarser.
- Files with up to 2 000 parts keep their tree when no more than 400 of them are different (until now 400 in all).
- **Exported files hold a component placed many times only once.** A hundred chairs are one chair and a hundred places, so glTF, GLB, FBX and USDZ files get much smaller and other programs load them as instances. Copies painted differently keep a mesh of their own.

### Fixed

- Groups from glTF files keep their names as the file has them, with spaces and without added numbers; parts whose mesh has no name are called like their node instead of "mesh_0".
- **Exports show soft edges smooth** (glTF, FBX, USDZ and what plugins export from the same scene): every face was written flat, so a sphere or a rounded corner came out faceted in Blender, Unity or a viewer. The corners along a soft edge now get the mean normal of the faces there, as the view does; hard edges stay sharp.

## [0.34.0] – Unreleased

### Added

- The FBX writer (`src/engine/fbxFile.ts`, used by _Import formats_ and the Humans package) writes cameras: place, turn and field of view (_Import formats_ 1.10.0).

## [0.33.0] – Unreleased

### Changed

- **Groups of an imported file keep the turn of their node**: a part turned in the file (a slanted beam, a door standing open) lies in its group as it was modelled, and the group's axes and origin are the node's – moving and scaling it along its own axes works as in the program it came from. A y-up file's turn about its up axis becomes one about the model's. Groups without a turn stand on their own origin at the centre of their geometry, as before; a mirrored node is only moved.

## [0.32.0] – Unreleased

### Added

- **Cameras of an imported file become scenes** (glTF, FBX, Collada and the other formats of _Import formats_): named as in the file, from where the camera stands, with its field of view, looking at the middle of the model. The import message counts them. A model placed by hand after the import brings none, as the cameras would look past it.

## [0.31.0] – Unreleased

### Added

- **Imported models keep their tree**: groups lie in groups as the file nests them (glTF, FBX, Collada and the other formats of _Import formats_), instead of all side by side. A node that only wraps a single other one is left out. Every face stays where it was.
- **The values of a file's nodes become the group's attributes** (Entity Info): glTF `extras`, FBX user properties (3ds Max, Blender custom properties).
- `s3d.groups(name?)` finds the groups and components already in the model, in every depth; `g.attributes()` and `g.attribute(key, value?)` read and set their attributes.

## [0.30.0] – Unreleased

### Added

- **Wet layer** (_Materials › Physical_, 0 to 1): a clear layer over the material that mirrors the light and, on the quality levels with studio light or an environment, the room around it – the tear film of eyes, varnish, car paint. Only materials that have it use the costlier shading.
- `s3d.material(name, colour, { wet })` sets it.

## [0.29.1] – Unreleased

### Fixed

- **Short lines scattered over imported curved models are gone.** Three causes: very small triangles of fine meshes (below about 0.05 mm²) were dropped, and the holes they left showed their rims; seams whose points were a rounding apart came open as cracks when a model too fine to import was made coarser; and coarsening left thin slivers that lean away from the surface, so their edges counted as hard. Now only triangles with their corners in a line are dropped, seams are welded within a millionth of the model's size, and coarsening keeps the triangles even.

## [0.29.0] – Unreleased

### Added

- **Vertex colours come in**: models that colour their points instead of using a picture (scans, PLY, glTF with `COLOR_0`, OBJ with `v x y z r g b`) show their colours. Each face gets the mean of its corners as a plain colour – no material per colour in the _Materials_ panel – and flat parts of one colour still join into one face. Making a model too fine to import coarser keeps them.
- `s3d.mesh` reads colours per point (`v x y z r g b`).

## [0.28.0] – Unreleased

### Added

- **Import several files at once**: pick them together in _File › Import…_ or drop them together – the 3D file among them comes in with what lies beside it. An OBJ gets its materials and pictures from its `.mtl`, a `.gltf` its `.bin` and pictures; pictures are found by their file name, whatever folder the file names (also in FBX, Collada, 3DS and VRML through _Import formats_ 1.5.0).
- For plugins: `loadScene(file, companions)` of `files.registerImporter` also gets the files picked or dropped with it.

## [0.27.0] – Unreleased

### Added

- **Imported models bring their surface pictures along**: normal, roughness, metalness and ambient occlusion pictures of a textured material come in with it and lie on like its colour picture – bumps, gloss and metal look as in the file. They show in _Materials › Physical_ like pictures loaded there.
- `s3d.material(name, colour, { maps: { normal, roughness, metalness, ao } })` sets these pictures (data URLs); `null` removes one.

## [0.26.0] – Unreleased

### Added

- **Imported models show their pictures exactly as the file lays them on** (glTF/GLB, SketchUp through the converter, and all formats of _Import formats_): every face keeps its texture coordinates, so atlases, scans and generated models no longer look scrambled. Flat parts still become one face to push and pull where the picture runs on.
- `s3d.mesh` reads texture coordinates (`vt` lines of the OBJ text).

### Changed

- A picture a face brought along stays in place when you draw on the face, push it, erase a line between two faces, explode its group or weld corners. Painting another material onto it lays that one on as usual.
- Models too fine to import are made coarser along the seams of their picture instead of across them, and small parts (up to 200 triangles) next to fine ones stay as they are.

### Fixed

- A new corner on the edge of a face with texture coordinates shifted its picture.

## [0.25.0] – Unreleased

### Added

- **Hair** (_Materials › Physical_ for materials with a picture; `s3d.material(name, colour, { hair: true })`): strips with a picture of hairs, roots at its top, shine the way hair does on the quality levels _High_ and _Ultra_ – a band of light across the strands and a second one in their own colour –, let light through from behind and have soft edges. Every strip is drawn two or four times beside itself, only in the view: the model does not get heavier _(Humans 1.24.0)_.

### Fixed

- **Pictures with holes** – hair, leaves, lace – no longer thin out or vanish from afar, and their edges no longer turn dark.

### Changed

- The benchmark's test scene has skin and hair too; its figures do not compare with those of 0.23.

## [0.24.0] – Unreleased

### Added

- **Materials light goes into** (_Materials › Physical_: _Light goes in_ and _Skin pores_; `s3d.material(name, colour, { subsurface, pores })`): on the quality levels _High_ and _Ultra_ the edge between light and shadow turns soft and reddish, thin parts glow with the light behind them – how thick a body is gets measured when the view is built –, and pores, fine creases and changing gloss are worked out at every point without a picture. They lie on the shape at rest, so they go along when a skin bends _(Humans 1.23.0)_.
- `s3d.material` also takes `roughness` and `metalness`.

### Changed

- On _High_ and _Ultra_ corners darken only half as much as with ambient occlusion set in the style.

## [0.23.0] – Unreleased

### Added

- **Quality of the view** (_Display_ panel, `s3d.quality('standard' | 'high' | 'ultra')`): _Standard_ is the plain look for drawing as before. _High_ and _Ultra_ light the model like a photo studio with reflections and physically based faces, hold back bright spots, darken corners, draw soft shadows from a map of 4096 or 8192 pixels that keeps closely to the model, and draw 1.5 × or 2 × the pixels each way, which smooths hair and edges. Hidden line stays plain white paper. The choice belongs to the computer, not to the model: files are the same everywhere.
- **Benchmark** (_Display_ panel, command palette): draws each level for a moment at 1920 × 1080, in a fixed test scene to compare computers or with your own model, and shows pictures per second, the slow frames, the graphics card and a picture of each level side by side. It names the finest level that runs smoothly, sets it with a click and copies the figures as text.

### Changed

- On computers with two graphics cards the app asks the browser for the strong one; which one is used is up to the browser and the system – the benchmark shows it.

### Fixed

- **Ambient occlusion** no longer lays grain over flat ground and a dark band along the horizon.

## [0.22.1] – Unreleased

### Fixed

- **Big models with pictures of their own** no longer stall: for every single face the app put together a key as long as the whole picture to find its texture. A person with hair of 16,000 faces took 30 seconds to appear after each change, now as long as one without hair _(Humans 1.20.0)_.

## [0.22.0] – Unreleased

### Added

- **Shapes on skins for plugins** (`shapes` of `context.display.skin`): offsets per point, added at rest before the skin is bent, times an amount the plugin works out from how the bones have moved – a biceps that swells as the elbow bends. Costs next to nothing: the offsets go into the one matrix each point already has _(Humans 1.14.0)_.

## [0.21.1] – Unreleased

### Fixed

- **Skins bend about ten times faster**: the bones' matrices are mixed once per point instead of once per triangle corner, and the paths to the bones are found in one walk – a person of 14,000 points with 163 bones bends in about 9 ms instead of 100 ms per frame _(Humans 1.6.0)_.

## [0.21.0] – Unreleased

### Added

- **Skins for plugins** (`context.display.skin`): a plugin hands over a group, its bones (other groups) and per point which bones it follows how strongly; the 3D view bends the group's points as the bones are shown against where the model has them – a sleeve over an arm bends at the elbow instead of breaking. Only the view: the model keeps its rest shape, nothing goes into undo, and the plugin's skins go back when it is switched off. Copies of a component without a skin keep their shape. Edges of a bent group are not drawn _(Animation 1.2.0)_.

## [0.20.0] – Unreleased

### Added

- **See-through pictures**: where a material's picture is see-through (a PNG with transparency), the face is cut out there – hair cards, leaves, lace and fences look as they should instead of filling their whole rectangle. Pictures without transparency look as before _(Humans 1.4.0)_.

## [0.19.0] – Unreleased

### Added

- **Texture coordinates on faces**: a face can carry its own texture coordinates per corner (`uv`), and a picture then lies on as they say instead of flat – one picture wrapped once round a body, seams where they belong. They are saved with the model, kept when faces are copied, moved or mirrored, turned with a face that is reversed, and written to glTF and GLB. Plugins give them with `faceUvs` in `meshes.build` and `meshes.add`; faces that carry them are not merged with their neighbours. Where an edit cuts a face's corners, it is laid on flat again. Reading them from glTF, OBJ and FBX files follows.

## [0.18.0] – Unreleased

### Added

- **Plugins fetch from servers without CORS**: `context.net.fetch(url)` asks the server directly first, then through the app's local service (dev and preview server, `/__asset_proxy`), which lets only listed servers through – for now MakeHuman's community assets _(Humans 1.2.0)_. Only from the app itself, redirects only within the list, files up to 200 MB.

## [0.17.1] – Unreleased

### Fixed

- **Big models from afar**: seen from a few hundred metres or more, faces lying behind others shone through in dark patches – on a large terrain its earth base showed through the ground. The depth of the view now grows with the distance to what is looked at; close up nothing changes.

## [0.17.0] – Unreleased

### Added

- **Materials laid on from above**: a material can lie on from straight above (`projection: 'top'`), its picture following the model's x and y whatever a face leans – one picture runs on over a hilly ground without a seam, like an aerial photo. Used by the terrain's aerial photo _(Terrain 1.19.0)_.

## [0.16.1] – Unreleased

### Fixed

- **A context menu taller than the window** reached beyond its upper edge, where its first entries could not be clicked: it now stays inside the window and scrolls.

## [0.16.0] – 2026-12-08

### Added

- **Plugins can open a group their own way** (`context.events.onOpenInstance`): asked when a group is double-clicked open with the Select tool – Freeform starts _Edit cage_ instead of entering the group of faces.
- **Dimensioned sketches**, first step (_Dimension the face_ in the context menu of a face): a flat face standing alone – with holes too – becomes a procedure that keeps its lengths. Its sides that are horizontal or vertical stay so, its square corners stay square, and it gets as many lengths as it needs and no more – a rectangle two, an L-shape four. _Entity Info_ lists them: a length changed, the other points move as little as they must; one that cannot fit the other sides is refused. _Pulled up by_ makes it a body that stays editable – change a length and the body follows. With the sketch selected its lengths stand beside its sides in the view, as dimensions – a click on one asks for the new length –, and each side its number. The conditions can be set by hand too: _Entity Info_ lists every one (Side 1 horizontal, Sides 1 and 2 at right angles …), each to take away with ✕, and adds new ones – a length, horizontal, vertical, parallel, at right angles, equally long – on the sides chosen; one that already follows from the others or cannot hold with them is refused with a word. In the view too: a click on a side's number picks it (two at most, a second click lets it go), and the context menu offers what fits – on one side a length, horizontal, vertical; between two parallel, at right angles, equally long. A hole keeps its shape and its place when the outline changes: its sides are dimensioned like the outline's, and how far it lies from corner 1 across and up shows as two more dimensions – change one and the hole moves (_Hole 1 across from corner 1_ in Entity Info). A round hole (a circle, or a round face) becomes a circle about a centre of its own: its diameter is one dimension through the middle, its place the centre's distance from corner 1 – change either and it stays round (_Hole 1 diameter_). A place or a diameter taken away comes back from the same list – _Hole across_, _Hole up_, _Diameter_ on the hole chosen – at what it is now; a place can be measured from any corner of the outline (_From corner_, the corners numbered in the view while the sketch has holes), so a hole can follow the right edge instead of the left. An arc in the outline or a hole – a rounded corner, a slot's end: three or more equally long sides turning alike – is held the same way, as part of a circle with its radius (_Arc 1 radius_, shown from its centre, a click changes it), and the straight sides that ran into it at a tangent stay tangent (_Arc 1 tangent to side 7_); taken away, _Tangent to an arc_ in Entity Info sets it again on the side and arc chosen, and a side picked in the view offers the arcs it ends on in the context menu. _Edit the sketch_ (Entity Info, context menu) opens its group with the face flat: draw lines into it, take sides away; closed, it is dimensioned anew – the conditions on what stayed where it was stay, the new sides get theirs, and what was left free stays free; not one face, it stays as it was. Pulled up, the holes go right through. A solver of its own (Gauss–Newton with the smallest change) in `core/sketch.ts`.
- **PDF pages as reference pictures** (_File › Import_ or dropped): a page of a PDF – a floor plan, a sketch, a data sheet – comes in like a picture, at the size of its paper (an A4 page 210 × 297 mm), to trace and scale. A PDF of several pages asks which one. pdf.js (new dependency `pdfjs-dist`) is loaded only when a PDF is opened.
- **Hatch patterns on section cuts** (_Styles › Fill section cuts › Pattern_): plain, diagonal lines, cross-hatch, concrete, insulation and earth, with the size of one tile as a length. The pattern holds still on the cut while the view turns and runs on from one body to the next; saved with the model.
- **Booleans in scripts**: `g.subtract(...others)`, `g.union(...)`, `g.intersect(...)` and `g.outerShell(...)` on groups – as the solid tools do, the result stays a procedure whose inputs can be changed in Entity Info; it returns the new group. In the API reference under _Groups & components_ with an example.
- **Holes in scripts**: `g.hole(at, '8 20')` drills into a closed group at a point on its face, typed as in the hole tool (`'M6 through'`, `'8 t s12'`, `'5 30 b10x6'`) or as sizes (`{ diameter, depth: 'through', countersink, counterbore: [d, depth], thread }`), straight in or along `axis`. The group becomes a subtract procedure with its holes changeable in Entity Info; it is returned, so holes chain.
- **Variables in scripts**: `s3d.variable(name, value)` sets a model variable and builds again what uses it, `s3d.variable(name)` reads it, `s3d.variables()` and `s3d.removeVariable(name)` list and remove. A procedure's size, thickness, spacing, mirror place or a sketch's height given as `'#name …'` follows the variable, as when typed in Entity Info.
- **Dimensioned sketches in scripts**: `face.dimension({ height })` turns a face into a sketch; `length(side, value)`, `set(index, value)`, `constrain(kind, side, side)`, `remove(index)`, `height(value)` and `reshape(outline, holes)` change it as Entity Info and the view do, `sides` and `constraints` read it.
- **Shell, round and chamfer in scripts**: `g.shell(thickness, { open: 'z' })` makes a group hollow with the faces facing `open` left open; `g.roundEdges(radius)` and `g.chamferEdges(size)` treat all outer edges, or those running `along` an axis or bordering the face facing `on`. Same procedures as the menu, their size changeable in Entity Info.
- **Mirror and pattern in scripts**: `g.mirror({ axis, at })` and `g.pattern({ count, axis, spacing })` – or round an axis with `angle` and `center` – make the same procedures as the menu, following the group and changeable in Entity Info; they return the new group, so a table's four legs are `leg.mirror({ axis: 'x', at }).mirror({ axis: 'y', at })`.
- **Plugins can drill holes at any angle**: `context.solids.drill(group, [{ origin, axis, spec }])` drills holes into a closed group of the open context in one undo step, as the app's own drill does – the group becomes a subtract procedure (its plugin data goes with it) and the holes stay changeable in Entity Info. The Woodshop's pocket holes use it.

## [0.15.0] – 2026-12-02

### Added

- **Plugins can follow the undo steps**: `editor.historyListeners` is told of every step taken, undone or redone, with its label.

### Fixed

- **GLB and glTF files compressed with meshoptimizer** (`EXT_meshopt_compression` – from Tripo, gltfpack and others) open; before they failed. A mesh over the import limit of 200,000 triangles – a generated model of 4.7 million, a scan – comes in whole and made coarser (meshoptimizer, in a worker), no longer cut off at the limit; the message says how many triangles the file had.

## [0.14.0] – 2026-12-01

### Added

- **Ted M.** (new built-in plugin) _(Ted M. 1.0.0)_: a companion in the bottom left corner of the 3D view – a cube with sunglasses. He speaks only when clicked; a small dot on his figure says that he can explain a tool not seen with him yet, nothing ever pops up. His bubble explains the tool in hand (what it does, its key, its steps), answers questions about using the app from what he knows – the tools and a dozen common questions, found by their words, umlauts and accents folded – and takes you to a tool or hands over to the AI assistant. When the app reports a problem – a body that is not closed, a length it did not understand, a locked group – a red dot appears on him, and clicked he says what happened and what helps. _Take a break_ sends him away until tomorrow; _View › Ask Ted_ brings him back, and the plugin manager switches him off for good.
- **The session comes back after a reload**: the model – saved or not –, its undo and redo steps, the other model tabs with theirs, the view, the open group, the selection, the panel shown, the polygon view and a plugin's mode (physics, animation …). Written a moment after each change and when the page is hidden, no longer only every 15 seconds; kept in the browser's IndexedDB, as undo steps do not fit into its other storage. _File › Autosave (in the browser)_ off keeps nothing. The autosave of earlier versions is taken over once.
- **Opening a model asks too** (_File › Open_ / Ctrl+O, a dropped `.shap3d.json`, a click in _Projects_): one already open in a tab is shown there; otherwise, with work in the model shown, it opens **in this tab** instead of it or in a **new tab**, which keeps the model shown as it is.
- **Importing asks where the file goes** (dropped or _File › Import_) once there is work in the model: a **new model** in a tab of its own, named after the file – or **added to this model** as a component. Nothing is overwritten either way; scripts and plugins import without asking.

### Changed

- **Plugin manager** like VS Code's extensions: installing and the search stay on top and only the lists scroll – installed, discover, examples – under headings that stay in view and fold. Each plugin is a row with its icon, name, version, one line of description and its switch; a click shows the details, its panels, source and remove. Every plugin of the app and of this repository has an icon of its own, the example plugins too; a plugin brings its own with `icon` (SVG or the name of an app icon). A package keeps it in `docs/icon.svg` (`portal.icon`): the catalog carries it, so _Discover_ shows it before the plugin is installed, and the **plugin portal** shows it next to the name and, without a picture, as the plugin's logo – drawn as a mask in the page's colour, so nothing in the file runs.
- Panels, dialogs and the built-in plugins (mesh, tags, outliner, holes, pattern, mirror, 3D text, print check, script editor, terrain, remote, translations, AI wizard) use the shared buttons, text fields, drop-downs, checkboxes and sliders throughout instead of hand-written ones – same look and behaviour, one place to change them.

### Fixed

- **“Editing: …”** of an open group or component sits below the model tabs when several models are open – it covered them.
- **Copy and remove on a project card** sit on a background of their own with a border, so they show on any preview.
- **STL** files come in at their real size: STL has no unit, and 3D printing and SketchUp write millimetres – they were read as metres, a 4 m model came in 4 km big. A part under a millimetre is still read as metres.
- **Imported meshes** whose flat parts touch themselves at a corner (the cut-out scale figure in a SketchUp STL, letters, a window frame on a wall) become faces again instead of thousands of loose triangles: such an outline is cut at the corner into simple loops.
- **Outlines** (profiles) are half as thick (1.2 instead of 2.4 pixels) and no longer flicker black in the night scene while the view turns: rebuilt for the new view, they took the day colour for a frame.
- **Lines on faces in the night scene** stand out again: the faces are a darker grey at night and the lines nearly white – before, both were about equally light.
- **Edges flickered** and went partly missing while the view turned, most where a face was seen at a slant next to them: faces are now pushed back far enough for the width of their edges (up to 15 % of the edge pixels were covered before).
- **Plugin panels** all have their tile in the right-hand bar – the exploded view, analysis, decals, sun study, parametric components, windows and doors, the woodshop, photogrammetry, fabrication sections, linework, remote API and the translation editor could only be opened from the menu or the palette before. The menu entry stays.
- **Polygon view** shows the model's polygons – its edges and corner points – and no longer the lines of the triangles inside each face: a square had a diagonal, a face with a hole long lines out to its corners. The triangles are still there for looking under the hood (_Polygons & points › Triangles of the faces_, off by default).
- **Command palette**: a switch that only works under another one (_Polygon view: corner points_, the rulers under the axes, the grid's axes and labels) switches that one on too and shows on only while both are on; in the panels they stay greyed out as before.
- **Command palette**: a click on a switch (polygon view, X-ray, a tag's visibility …) flips it and leaves the palette open, to flip the next one – as Shift+Enter does. Enter and a click on anything else still close it.
- **Triangles of faces**: a face is shown with the fewest triangles – its real corners only, points on a straight side left out, so a long rectangle with a point in the middle of a side is two triangles like a square – and they are Delaunay: no long splinters across large or concave faces, no long bridges from a hole to the outer corners. Booleans and exports keep using every corner, so their meshes stay closed; a point exactly on a straight side is no longer left out there (it left a hairline crack).

## [0.13.0] – 2026-11-28

### Added

- **Versions** (_Model info › Versions_, or _File › Save version…_): named states of a model, kept in this browser with a small preview. Each one says how the model differs from it now (e.g. _Faces +12 · Materials −1_). _Bring back_ puts a version into the model as one undo step, _Open as copy_ opens it as a model of its own; deleting asks first. Local only – no branches, no merging.
- **History of the procedures** (panel _History_): every editable step of the model – solid tools, Follow Me, rounded edges, mirror, pattern, Copy Along – in the order it was made, with its kind and a warning when it could not be built. A click selects it (opening the groups it lies in). _Up to here_ rolls back to a step: the later ones show their inputs instead of their results, as while they are open; _Before the first step_ and _Roll forward_ – each one undo step, saved with the model. Exports still write the results of rolled-back steps.
- **Shell** (_Edit › Shell…_, like Onshape's): a closed group made hollow with walls of the thickness typed – select the group for a body closed all round, or open it and select the faces that stay open (the walls keep their full height there). It stays editable as a procedure: the wall thickness in Entity Info, the step in the History panel. Every face is moved in by the thickness and the corners go where the moved planes meet, so concave corners work too; manifold-3d takes the inside away. Walls too thick for the body say so.
- **Hole tool** (expanded toolset, like Onshape's Hole): a click on a face of a closed group drills a hole straight into it – the group becomes a subtract procedure (a group with holes already is one and takes the next hole), so each hole can still be moved by opening it. Typed in the measurements box: a diameter or a metric thread (M3 … M20 drills its tap drill), a depth or _through_, a 90° countersink `s12` or a counterbore `b11x6` – e.g. `8;20`, `M6;15`, `5;through;s10`. A new diameter or thread starts without a head. Each hole is one undo step and named after its size ("Thread M6 × 15 mm"). Its sizes stay editable in _Entity Info_ of the group: pick a hole, then thread or diameter, depth or through, countersink or counterbore with their sizes – a through hole goes as deep as the body is thick where it sits.
- **3D printing check** (_Entity Info_ of a selected group or component, _Check for 3D printing_): open edges (holes in the skin), edges with three or more faces, faces turned round (against their neighbours, or a whole body inside out) and overhangs – faces facing down steeper than the angle set (45° from the vertical by default) that do not lie on the build plate, with their area. _Show_ opens the group with those edges or faces selected; _Turn round_ turns the faces that face inwards back out (front and back colours with them, one undo step) and checks again. It checks the group's own faces where they lie in the model; groups inside it are left out.
- **Pictures as references** (_File › Import_ or drag and drop: PNG, JPEG, WebP, GIF, BMP): a picture comes in as a component – one flat face on the ground, 1 m wide in the picture's proportions, the picture its material on both sides – to trace a floor plan or a photo. Scale it to its real size with the Scale tool; the picture grows with it
- **Plugins open the app's panels**: `panels.open(id)` takes an app panel's id too (`"mesh"`, `"materials"`) when the plugin has no panel of that id.

### Fixed

- **Edges, axes and lines no longer flicker at the snap rim** – like points since 0.12.0: an edge snaps within 7 px and lets go only beyond 12 px, the axes from the last point within 9 / beyond 14 px, parallel and perpendicular lines likewise; another one takes over only when it is clearly closer (3 px). Measured with a shaky hand at the rim (200 cursor positions): an axis 97 → 0 changes, an edge 78 → 1.

## [0.12.0] – 2026-11-27

### Added

- **Variables**: named values of the model in _Model info › Variables_ (like Onshape's Variable Studio), e.g. `wall` = `240 mm` or `#wall * 2`. Type `#wall`, `#wall * 2 + 10 cm` or `(#wall + 1 m) / 2` wherever a length is typed – the measurements box, Entity Info, procedure parameters. A procedure parameter typed with a variable keeps the expression and is built again when the variable changes; renaming a variable updates its uses. Saved with the model, one undo step each; a small parser of its own, nothing typed is run as code.
- **Back edges, dashed**: edges hidden behind faces show dashed, so you see where the back wall is (Styles panel › Faces, or <kbd>K</kbd>). The faces stay solid, unlike X-ray. Saved with the style.
- **Components panel**: search by name or description; for the component of the selection its name, a description, the number of copies, _Select all copies_ and _Replace with_ another component (the selected copies keep their place, tag and material); _Remove unused_ clears components no copy uses any more.

### Fixed

- <kbd>K</kbd> and the command palette switched _Back edges_ on, but nothing was drawn.
- **Snapping no longer flickers at the rim**: a point snaps within 10 px as before, but lets go only beyond 15 px – a slightly shaky hand at an endpoint no longer jumps between _Endpoint_ and _On edge_ (measured: 57 changes in 200 cursor positions before, 1 now).

### Changed

- **The editor in parts** (for developers): `src/engine/editor.ts` (1 050 lines) is now a chain of classes in `src/engine/editor/`, one job each and none over 200 lines – state and selection, the open group, tools and dialogs, undo history, texts/dimensions/guides, input, drawing over the view. `editor.ts` keeps the `Editor` class and all its exports, so nothing that imports it changes; it behaves as before.

## [0.11.0] – 2026-11-26

### Added

- **Deleting text and dimensions**: a click selects a placed text or dimension (also on its lines), Del removes it; the eraser removes it with one click. One undo step.
- **Text with a live value**: text placed on an edge or a face starts with `<>` – it shows the length or area and follows the model, also when a group above it is scaled. Saved with the model; if the edge or face is gone, the last value stays.
- **Autosave can be switched off**: _File › Autosave_ (on by default, remembered in the browser). Off, the saved copy is deleted and nothing comes back after a reload.
- **Import**: a textured material in a glTF, FBX or other file now takes the mean colour of its picture instead of a neutral grey. The picture itself is not imported.
- **Plugin API: relief and roughness from shaders**: a surface shader may define `float s3dHeight(vec3 p, vec3 n)` (relief, lit like a bump map, in every face style) and `float s3dRoughness(vec3 p, vec3 n)` (the material is then drawn physically based); `materials.resolveShaders(prefix, resolve)` makes shaders when a material first names them. _(Shader materials 1.0.0: relief, gloss and mixing layers)_
- **Plugin API**: `files.importFile(file, { onCreated?, place? })` opens a file from a plugin like _Import…_; `onCreated` runs inside the undo step with the new component, `place` lets the user place it with the mouse. _(Model marketplace 1.0.0: search public 3D sources and load models)_
- **Plugin API**: `script.completeArgument(method, index, values)` completes a string argument of a plugin's `s3d` function, e.g. the part in `s3d.brick('…')`.
- **Plugin API**: `display.edges(shown)` leaves the lines along the edges of faces out of the view without changing the model's saved style. _(Brick designer 1.0.0: build with clamp bricks, lines hidden in its mode)_
- **Plugin API**: `panels.register({ inMaterials: true })` opens a plugin's panel from a button in the Materials panel instead of a tile. _(Remote API 1.0.1: no tile)_
- **Search in the plugin manager**: a field filters installed plugins, the catalog and the examples by name, description, author and id.
- **Several models in tabs**: _File › New tab_ opens another model next to the one shown, each with its own undo steps and view. Tabs show once there is more than one; closing one with unsaved changes asks first. Autosave only covers the tab shown.
- **Snap points**: the _Snap point_ tool sets points on a group or component. Move docks to them, from one snap point to another; they show while moving. Copies of a component share them.
- **Attributes**: Entity Info keeps your own names and values on a group or component (a part number, a price), saved with the model.
- **Physically based materials**: roughness and metal for a material, with pictures for normal, roughness, metal and ambient occlusion, laid out like its texture (Materials panel, in the _textured_ style). glTF export takes the values, not the pictures.
- **Environments**: an HDR or EXR picture (up to 32 MB) as light, reflections and sky, with its brightness, saved with the model (Styles panel).
- **Section cuts are filled**: closed things cut by a section plane show a surface instead of a hole; can be switched off in the Styles panel. Open surfaces can give wrong fills; views rendered for plugins are not filled.
- **The place of the sun**: latitude and north direction in the Shadows panel, saved with the model.
- **Materials as a cube**: the swatches in the Materials panel can be shown flat or as a small cube.
- **Plugin API**: `render.pass(draw)` draws over each frame of the 3D view; exporters can ask first (`options`: choices and checkboxes, handed to `export`). _(Import formats 1.2.0: USDZ export, view as SVG)_
- **Drawing axes on a face**: _Align axes to face_ (context menu of one face) turns red, green and blue onto that face – drawing in empty space, the arrow-key locks, rectangles and protractors then follow its plane, like SketchUp's axes or Rhino's construction plane. _Reset axes_ brings back the model axes. Saved with the model, one undo step each; the grid and rulers stay on the model axes.
- **Textures on import**: textured materials in glTF, FBX, DAE, OBJ and the other mesh formats keep their picture, saved with the model, at the size the file's texture coordinates give. Faces show pictures flat like SketchUp, so where each face shows which part of the picture is not taken over – texture atlases and scanned models look scrambled. Pictures that cannot be read keep the mean colour as before.
- **Guides one by one**: a Tape Measure guide line or guide point can be clicked with the Select tool (it turns blue) and deleted with <kbd>Del</kbd>, or erased with the Eraser – by clicking or dragging over it, together with edges, texts and dimensions in one undo step. _Delete guides_ still removes them all.
- **The Tape Measure shows its length** at the measuring line while you measure, point to point or away from an edge.
- **Sizes while drawing and changing**: lines show their length, rectangles their width and depth at the edges, circles radius and diameter, polygons radius and side; Push/Pull and Move show the distance at their line. Every other tool in the middle of something measurable – Rotate, Scale, Offset, arcs, plugin tools – shows its current value beside the cursor, in the model's unit. _View › Sizes while drawing_ (also in the Display panel) switches them off; typing into the measurements box works as before.
- **Pattern that stays editable**: _Pattern (stays editable)_ in the context menu of groups and components makes a row (count, axis, spacing) or a circle (count, axis, angle, centre) of them as one procedure, like Onshape's patterns. Everything stays editable in Entity Info and the copies follow the originals. Copies with _\*5_ after Move or Rotate work as before.
- **Mirror that stays editable**: _Mirror (stays editable)_ in the context menu of groups and components puts them and their mirror image into one procedure, like Onshape's Mirror. The image follows when the originals change (open the group); axis and plane position can be changed in Entity Info, and _Explode to inputs_ gives the originals back. _Flip along_ is unchanged.
- **Mass and centre of mass**: a material can have a density (kg/m³, Materials panel). Entity Info then shows the mass of a solid group or component, and always its centre of mass, measured with manifold-3d. With several materials the mass is shared out by the parts' volume.
- **Exact volume and surface**: Entity Info measures a solid group or component with manifold-3d – parts that overlap count once, and its outer surface is shown too. While the library loads, the sum of the faces is shown as before.
- **Gumball**: _View › Gumball_ (also in the Display panel, off by default) puts handles on the selection in the Select tool, like Rhino's: arrows move along an axis, squares scale along it, arcs rotate (with Rotate's protractor and typed angles, then back to Select), and an orange dot pulls a single selected face. One undo step each, Esc cancels.
- **Sections by tag, with a view depth**: in the Display panel the active section plane can cut only groups and components on chosen tags (none ticked cuts everything, as before) and show only a slice behind the cut. Groups it does not cut stay whole and can be picked. Saved with the model, one undo step each, like Rhino's selective clipping.
- **Holes**: _Hole (on/off)_ in the context menu or the _Hole_ checkbox in Entity Info marks a group or component as a hole – it shows see-through grey. _Make group_ on closed bodies and holes takes the holes away from the bodies and stays editable: open it to move a hole, _Explode to inputs_ gives the parts back. Copies of a hole stay holes; the mark is saved with the model.
- **Round and chamfer edges**: open a group, select outer edges and choose _Round edges…_ or _Chamfer edges…_ (context menu, command palette). The group stays editable: round or chamfer and the radius or width can be changed in Entity Info, and _Explode to inputs_ gives the plain body back. Where three rounded edges meet, the corner is not blended into a sphere yet.
- **Exact solid tools with manifold-3d**: union, subtract, intersect, outer shell, trim, split and rounded edges are computed with [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0) when every input is a closed body – the result is always closed again, also where cuts meet at a corner. It loads in the background at the start; open geometry and the first moments use three-bvh-csg as before.
- **Project overview**: _File › Projects…_ lists the models you saved, saved in the browser or opened (up to 40, kept in the browser), with a preview, search, open, duplicate and remove. A model saved as a file remembers its entry.
- **Style preset "Monochrome"**: a white study-model look in the Styles panel – the _Mono_ face style, light grey back faces, grey edges, no sky or ground. Add shadows and ambient occlusion for a presentation.
- **Reflected ceiling plan**: _Camera › Reflected ceiling plan_ shows the model from below in parallel projection, mirrored so it lines up with the plan from above. Picking, snapping and panning follow the mirrored picture; texts stay readable; scenes remember it. Scene thumbnails, PNG export and LayOut viewports are not mirrored yet.
- **Offset on several faces**: select several faces and click one of them with _Offset_ – all of them get the same border inside (or outside), in one undo step. A double-click repeats the last distance on all of them. Clicking a face outside the selection offsets only that one, as before.
- **Gaps while moving**: Move shows the free space to the nearest group or component on each side along red and green as dimensions. Tab picks one of them (marked blue), and a typed length is then that gap – e.g. Tab, `500`, Enter leaves 500 mm to the neighbour. Without Tab, a typed length is the distance moved, as before.
- **Align and distribute**: with two or more groups or components selected, the context menu lines them up along the red, green or blue direction – at the start, centre or end of the selection; with three or more, _Distribute_ gives them equal gaps, the outer two stay. Also in the command palette, one undo step; locked ones stay where they are.
- **Storybook for developers**: `npm run storybook` shows every Vue component – app, built-in plugins and plugin packages – with its variants, in light and dark, German and English, on a real editor with a demo model. Stories lie next to their components.

### Changed

- **Component library** in `src/components/ui/`: button, icon button, section title, form row, checkbox, radio, text field, select, slider, colour well and menu item, used by the panels instead of hand-written `s3d-…` classes. Fields that change the model commit on Enter or leaving the field, as before.
- **Big panels split by job**: the welcome tour (one component per illustration), Materials, Script editor, Plugin manager and Entity Info are now small parts with small composables (`src/composables/`) and pure functions (`src/utils/`, `src/engine/selectionInfo.ts`, `src/engine/selectionEdits.ts`, `src/engine/softenEdges.ts`, `src/core/materialRefs.ts`). They look and work as before. The script editor and plugin manager share their panel state with their parts through provide/inject.
- **Accessibility and right to left**: form fields and icon buttons of these panels have accessible names, section titles are headings, and the close button of the welcome tour sits on the correct side in Arabic.
- The values in the Materials panel (opacity, roughness, rotation …) now follow the slider while dragging instead of on the next change.
- **More of the UI split by job**: Styles (presets, faces, environment, ambient occlusion – presets as pure data in `src/core/stylePresets.ts`), the command palette (rows and search as pure functions in `src/engine/paletteRows.ts`), the top bar (model name, workspace switch, Export menu) and the menus, which now use `S3dMenuItem` and `S3dMenuSeparator` with menu roles. Status-bar and toolbar icon buttons use `S3dIconButton`. A floating window is `useFloatingWindow`. They look and work as before.
- Right to left: the shortcut column of menus and the arrow of drop-downs sit on the correct side.
- **Scripting API split by job**: `src/scripting/api.ts` (1 400 lines) only re-exports; points, face and group handles, running JavaScript (main thread and worker), JSON scenes, error texts and the round shapes that remember how they were made are modules of their own, and the `s3d` class is built in layers (base, groups, sketch, solids, round solids, view) in `src/scripting/scriptApi/`. Scripts, plugins and the import path stay the same.
- **VueUse instead of hand-written timers and listeners**: debounced saving and searching (`watchDebounced`, `useDebounceFn`), window size (`useWindowSize`), the AI settings in `useStorage`, the welcome-tour delay (`useTimeoutFn`) and the remote connection's listeners (`useEventListener`).

### Fixed

- **The Eraser misses nothing on a fast drag**: the way between two mouse positions is looked at every few pixels, so quick strokes no longer skip edges in between.
- **The first click after drawing works**: a click right after a change – a rectangle, then <kbd>P</kbd> and a click on the new face – sometimes missed it and only the second click took. The view now takes in pending changes before every click, for every tool.
- Entity Info follows a procedure's changed parameters at once (e.g. Copy Along switching between count and spacing showed the old fields).
- `npm run dev` no longer warns about Vite's native config loader: the dev-server imports carry their file extensions.
- **Scene previews** showed a model changed just before without the change: the picture was taken before the view was rebuilt.
- **Booleans could crash on corners**: healing collinear edges removed a corner a face still passed twice, so later steps failed (seen where two cuts meet at a corner).
- **The Shadows panel** shows the time, month, latitude and north while dragging the sliders, not only after the next change.
- **The main menu** showed `menu.newTab` instead of "New tab".
- **Curves look and act as one surface**: faces joined by soft edges up to 30° are shaded smoothly instead of as flat strips (cylinders, spheres, gear flanks, imports), and a click or the paint bucket takes the whole surface. The shape stays the same; exports are unchanged.
- **Hidden soft edges could be clicked**: selecting and erasing took edges that are not drawn. They now only react while hidden geometry is shown.
- **Stray lines on flat faces of meshes**: merging coplanar triangles left inner edges without a face behind, drawn as loose lines (a fan of them on OpenSCAD gears, also in imports). Merging now removes them, so such a mesh counts as a solid again.
- **Flat sides of meshes are one face**: a ring (a gear's side with its bore) stayed a C-shaped face plus a loose wedge, which could not be selected or painted with it. Meshes are now merged as a whole, also faster, and a ring becomes one face with a hole.
- **Round outlines of small parts lost points**: the check for straight lines used a fixed limit, so corners of parts under a few centimetres counted as straight. It is now relative to their size.
- **Patterns on small parts**: shader and texture materials showed only their colour on small objects, because their pattern is made for about a metre. Without a size of their own they now fit the object in the view. glTF export still bakes the usual size.
- **The sun was on the wrong side of the sky**: at noon in the north, in the morning in the west. It now rises in the east (red axis) and stands in the south at noon north of the equator, so shadows and the light on faces change in existing models.

### Security

- **The dev server's endpoints** (remote API, MCP, AI proxy, converter) check the Host header against DNS rebinding, accept connections from elsewhere only with the token `S3D_REMOTE_TOKEN` (before, `vite --host` opened them to the network, and any page on another port of this computer got past the origin check) and refuse batches of over 64 messages. _(Remote API 1.0.1)_
- **`export_model` could write anywhere**: text of the caller's choosing into any file of the computer. It now writes only below `exports/` (or `S3D_EXPORT_DIR`), with the format's file ending, and not through links.
- **Texts from language files** no longer run as markup in the welcome tour, the AI wizard and the terrain panel: only simple emphasis stays. _(AI assistant, Terrain)_
- **Scripts** run in a worker without network, storage or `navigator`. Only scripts that call a plugin's `s3d` function go to the main thread – before, any unknown name in a script sent it there, with access to everything.
- **Links in plugin catalogs** must be web addresses (`javascript:` ran in the app when clicked). The plugin portal too.
- **Generated code**: a line break in a name can no longer add lines to the code of _Open as code_.
- **Images in model files** must be stored in the file; an address elsewhere is not loaded.
- **The built app has a Content Security Policy** without inline scripts, also the desktop app (which had none) and the Docker image, which sends further security headers. The dev container drops its capabilities.
- **The screenshot mode of the dev server** only runs files below `/plugins/` – a link to it could run any script from anywhere.
- **Blender** converts `.blend` files with `--disable-autoexec`, two conversions at a time.
- New: [SECURITY.md](SECURITY.md) – what can be attacked, what counts as code, how to report a problem.

### Added

- **Procedures – modelling you can change later**: _Union_, _Subtract_, _Intersect_ and _Outer shell_, _Follow me_ and the new tool _Copy along_ make a procedural group that keeps what it was made from. Entity Info shows its settings – the operation, the number of copies or their spacing, turning along the path – and the result follows at once. Opening the group (double-click, or _Edit inputs_) shows its inputs instead of its result, to be edited with any tool; the result is built again in the same undo step. A procedure can be used as an input of another one. _Explode to inputs_ gives the inputs back as ordinary groups, _Explode_ keeps the result. If a build fails, the last result stays and Entity Info says why. Saved with the model.
- **Copy along**: select groups or components and click a path – a line of edges or a group of edges. Type the number of copies (`7x`) or a spacing afterwards.
- **Moving from an outline edge**: with _Move_, a group or component can be picked up at its outline as the camera sees it (orange, _On outline_) – also round things, whose outline is no real edge. While it moves it is see-through, so what lies behind it can be seen and snapped to; afterwards it looks as before.
- **Leaning against a face when rotating**: while _Rotate_ picks the angle over a face, the angle snaps where the start point's circle meets that face – a red cross and _From radius on face_ show it. So a ladder rotated about its foot leans exactly against the wall.
- **Rectangles along any edge**: a rectangle started on an edge follows that edge instead of the model axes (drawn in magenta); while drawing, the down arrow aligns it with the edge touched last, pressed again it goes back to the axes. Started on an edge or corner of a sloping face, it now lies in that face instead of on the ground.
- **Rounding corners with the 2-point arc**: start the arc on an edge – on the neighbouring edge the point as far from the corner snaps (_Same distance from the corner_), then the bulge snaps where the arc touches both edges (cyan, _Round corner_) and the corner piece is cut off. Double-click another corner to round it the same way; double-click an arc between two straight edges to get its corner back (the edges become whole again, the face keeps its material). Corners whose edges bound other faces too (e.g. on a box) keep their piece.
- **Snapping on/off**: <kbd>F3</kbd>, the magnet in the status bar or _Edit › Snapping_ switch it (remembered in the browser). Off, lines, rectangles, circles, arcs, moving and the other tools take the point under the cursor on the face, plane or ground – no snapping to points, edges, guides and axes, to 15° steps when rotating, to round scale factors, squares or half circles. Arrow-key and Shift locks still work.
- **Moving with the arrow keys**: with something selected (Select, or Move before the start point), the arrow keys move it one step of the ground grid as it shows there – left/right and up/down along the red or green axis that runs most that way on screen, <kbd>Shift</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> along the blue axis, <kbd>Alt</kbd> a tenth of the step. Each press is one undo step.
- **Rotation grips on the box of groups and components**: with _Move_, a selected (or hovered) group or component shows its bounding box in its own axes with red crosses on the faces that face you – click or drag one to rotate the object about that face's axis through its centre; letting go (or a second click, or a typed angle) ends it and _Move_ is back. Corners and edge midpoints of the box are start points for moving. With _Rotate_ the protractor snaps to the crosses: it lies on that face, centred on it.
- **Ambient occlusion** as a style setting: _Styles › Ambient occlusion_ darkens inner corners and the ground where objects stand on it – with distance, intensity and colour, saved in the model's style (and in scenes). It works in the viewport, in scene thumbnails, in exports and in views rendered for plugins (`context.render.image`, e.g. the animation plugin's films). Glass does not cast it; style presets leave it as it is. Own shaders in the core (no new library).

### Changed

- **No stray lines on imported meshes**: flat areas of OpenSCAD results, imported files and solid tool results no longer show leftover lines where faces in one plane could not be merged.
- **Undo takes far less memory**: undo steps are kept as text, groups that did not change share it, and the oldest steps go when the history passes 256 MB. Autosave no longer writes out a model again and again that does not fit into the browser's storage.
- **Importing and changing big meshes no longer stops the app**: the faces of imported files (STL, OBJ, glTF, Collada, FBX …) and _More polygons_ and _Fewer polygons_ in the Mesh panel run in a worker. Reading a file stays on the main thread.
- **Drawing takes less memory and time**: copies of a component with the same look share geometry and materials, instead of each having its own, and so do the front and back of faces (positions and normals). A copy that looks different for a while (`display.look`) gets its own colours only then.
- **Picking on big models is fast**: points and edges are only looked at in groups near the cursor, and their records are made when needed – not for the whole model with every change. Big meshes are picked through a tree.
- **Images no material uses any more** leave memory and the graphics card.
- **Plugin API**: `meshes.prepare(mesh, options)` and `meshes.prepareAll(list)` make the faces of big meshes in a worker, the result goes into `meshes.add` or `meshes.build`. A script extension can throw an error with `retryAfter: promise`: the script is undone without a message and runs again when the promise is done.
- **Mode switch centred**: the switch _Model | …_ (plugin modes and workspaces such as physics or layout) sits on its own at the top centre, apart from the bar with the model name, undo and redo; the active mode is filled in blue.
- **Solid tools keep their inputs**: _Union_, _Subtract_, _Intersect_ and _Outer shell_ now make a procedure instead of replacing the solids for good; it takes the target's place, name, tag and data. Several solids work at once: _Subtract_ takes all the others from the one selected last. _Trim_ and _Split_ still replace the solids, but their pieces keep the same details.
- **Solid tools keep the structure**: _Subtract_, _Intersect_, _Trim_ and _Split_ cut each group inside a solid on its own, so a wall made of parts stays made of parts, with their names, tags, materials and data; a component the tool does not reach stays that component. A group made only of solids now counts as a solid. _Union_ and _Outer shell_ melt the parts into one, as they must. Tags on single faces are not kept. _Follow me_ makes a procedure from a loose path and a profile on its own; on edges of a solid (rounding a box) it works on the geometry as before.
- **Undo and redo end a running action first**: in the middle of an action they cancel it (with a message, the status line follows) and leave the history as it is; the next press goes on as usual. This also works with an empty history – the buttons are enabled then and say _Cancel the current action_ – and for placing a component, erasing, the lasso and dragging a selection box.

- **Plainer words for beginners**: the status line, messages and Entity Info say things in everyday words ("keep to a direction" instead of inference, "closed body" with what makes one, "Made from" and "Take apart into its parts" for procedures). A message that a solid tool cannot be used now says why. The German texts address people the same way everywhere.
- The status line and the measurements box at the bottom are hidden while a workspace of a plugin is open: they belong to the 3D tools.

- **Opening files says what to do**: an unknown type, a SketchUp or Blender file without the converter and a damaged file each say so in a sentence and what to do instead, without internal error texts or commands for developers in the first place.
- **Script errors are short**: the mistake and its line instead of the app's stack, and a mistyped command names the one probably meant (`s3d.bx does not exist. Did you mean s3d.box?`).
- Greyed-out buttons in Tags and Soften say why, and the Tags panel says what tags are for.

### Fixed

- A new model starts with its name in the chosen language instead of English.
- Undo labels of the polygon tools and the error message of a failed step followed no language.
- Tool buttons have names for screen readers.
- <kbd>Ctrl</kbd>+<kbd>Z</kbd> and other shortcuts with <kbd>Ctrl</kbd> no longer switch what <kbd>Ctrl</kbd> alone switches in a tool: _Move_ stayed on copying after <kbd>Ctrl</kbd>+<kbd>Z</kbd>, and _Tape measure_ and _Push/Pull_ changed their mode.
- <kbd>Ctrl</kbd>+<kbd>Y</kbd> in the middle of a move no longer redoes a step under the running action.
- _Trim_ and _Split_ with more than two solids selected no longer delete the others: they use the first two and leave the rest alone.
- Pressing <kbd>Ctrl</kbd> twice during a move no longer crashes the tool: the selection comes back when copying is switched off again.

## [0.10.0] – 2026-11-01

### Added

- **Asynchronous script builds**: JavaScript scripts (`s3d.…`, from the script editor, the AI assistant or the remote API) run in a Web Worker. The finished model arrives as one undo step and the status bar shows _"Script is building the model …"_ while it builds – the browser stays responsive even with scripts of thousands of faces, where it froze before. Scripts that need a plugin's `s3d.` extension (e.g. `s3d.text3d`), that build inside an open group, or that have no worker (old webview, CSP) run as before on the main thread. The script editor shows the build indicator too and keeps its Run button disabled until the build is in.
- **Workspaces for plugins**: a plugin can add a workspace next to the 3D model (`context.workspaces`). The top bar then shows a switch _Model | …_; the active workspace fills the window below the top bar.
- **Views rendered on demand** for plugins (`context.render`): a camera, style, hidden tags, size and an optional drawing scale give an image or vector lines with hidden lines removed – without changing the viewport.
- **Plugin data on the model** (`context.data.getModel` / `setModel`), saved in the `.shap3d.json` – next to the data on groups and components.
- **Plugin data on instances**: `context.data.get/set` also take a single instance (e.g. the properties of one game object); the data is saved and copied with the instance.
- **Data change events** for plugins (`context.events.onDataChange`): a change of plugin data is announced at the end of the undo step it was made in, still inside it – what a listener changes is undone with it.
- **Data formats** (`context.data.formats.register`, `data.read`, `data.write`): a plugin describes data under a key with a version and a check, so other plugins read and write it without that plugin running. The terrain plugin declares its height grid as `terrain.grid`.
- **Plugin bundles**: a folder whose `package.json` lists packages in `shap3d.bundle` installs them together – each stays on its own (switched off, removed, updated separately), and a newer installed version is kept.
- **Modes for plugins** (`context.modes`): next to the workspaces in the top bar, a mode keeps the 3D view but shows only its own tools in the toolbar and its own panels on the right.
- `context.commands.run` runs the app's own commands too (e.g. `export-glb`) when the plugin has none of that name.
- `context.panels.close()` closes the open panel (with an id only that one).
- **Plugins from a zip or a URL**: _Plugins › Load plugin zip…_ installs the zip of a plugin release, _From URL…_ a plugin folder on a web server (or a zip) – and a plugin installed from a folder URL offers _Update to …_ when a newer version is there. A package's `shap3d.minAppVersion` names the oldest app it runs on.
- **Discover plugins** (_Plugins › Discover_): the plugins of the plugin catalog – this repository's and the community's – install with one click, show _Installed_ or _Update to …_; catalogs of your own can be added. A plugin from outside the repository asks first. `?install=<url>` in the app's address (what the plugin portal's buttons open) installs a plugin after asking.
- **Plugin portal**: a page on the project's GitHub Pages with the catalog, searchable, official and community plugins apart, each with a picture (or its initials), _Install_ and a page of its own with its README; community plugins are listed through `plugins/community.json`, checked by the CI.
- **Plugin releases on their own**: a workflow releases each plugin in `plugins/` as `<id>-v<version>` with its built zip once its changelog section is dated, and can put the newest of each on GitHub Pages with an index – a plugin without a release as a preview built from `main`.
- **Plugin examples in the script editor** (`context.script.addExample`): a plugin's demos are listed under its name; the example list shows only the examples of the chosen language (the app's, a plugin language's own, the plugins', the user's scripts).
- **Panels that belong to a mode** (`panels.register({ inMode: true })`): their tiles show only in a mode that lists them – no tile, palette entry or command outside it, and leaving the mode closes them.
- **Lights and atmosphere for plugins** (`context.lighting`): point lights and spots, fog, how much daylight is left and a background – while a plugin sets any, faces are drawn lit so the lights fall on them; they belong to the view, not to the model. With `shadow: true` a light casts shadows (the first four in the view), also when the model's sun shadows are off.
- **Moving instances in the view** for plugins (`context.display.place(instance, matrix | null)`): an instance is drawn at another place without changing the model or the undo history – e.g. enemies walking in a test run; `null` puts it back.
- **Looks in the view** for plugins: `context.display.look(instance, { color, opacity, hidden } | null)` shows an instance with everything in it in another colour, see-through or hidden, `context.display.material(name, { color, opacity } | null)` a material – without changing the model, put onto the built meshes so nothing is built again (a material's opacity builds the view once). `context.lighting.sun({ hour, month, daylight } | null)` moves the sun and dims it for the view (a sunset) without a new build.
- **The end of every undo step** for plugins (`context.events.onUndoStep`): called after a command, a script or a tool's move, still inside the step – what the listener changes (e.g. keys that follow what a tool did) is undone with it.
- Screenshot scenes: `&command=<id>` runs commands after the scene.
- **Shader materials** for plugins (`context.materials.registerShader`): a plugin brings a surface function in GLSL with parameters; a material that uses it is drawn with it in the 3D view, with and without shadows, in scene previews and in rendered views. In the Materials panel the shaders are listed with the textures and their parameters become sliders and colour pickers, the swatches show the pattern. Without the plugin the material shows its colour again – the shader and its parameters stay in the model. Scripts: `s3d.material(name, colour, { shader, params })`.
- **Own image textures**: _Own image…_ in the texture list of the Materials panel loads a picture (PNG, JPEG, WebP, GIF, BMP) into the material. It is saved in the model (larger than 2048 px it is scaled down first) and drawn as it is, not tinted. Width and height (the height follows the picture's proportions), offset along and across the face and rotation can be set – offset and rotation work for the built-in textures too.
- **Textures in glTF/GLB exports**: own images and the built-in textures are exported with texture coordinates instead of only the colour. Shader materials are **baked** into a picture: every face gets its own patch, drawn from its real position – so the pattern runs on around corners like in the 3D view.

### Fixed

- Instances inside an instance shown elsewhere (`display.place`) are drawn where their parent is shown, with their own place added – before, the innermost place won and its parents' places were left out. The selection outline, the hover box and the dashed box of the open group follow places shown; snapping to their corners and edges, picking and drawing inside an open group work where they are shown; hidden groups can no longer be picked.
- Smeared rulers, labels and measures at the right and bottom of the 3D view when the page is zoomed out (a pixel ratio below 1): the overlay is now cleared completely before every frame.
- The tiles on the right no longer run off low screens: they scroll between the top bar and the status bar and get a little smaller on low windows.
- _Update_ in the plugin manager only shows for a plugin from a folder when the folder holds a new build (or can't be read without asking) – and it goes away after the update. The folders are checked again when the window gets the focus back, e.g. after `npm run build`.
- A new build of an installed plugin package replaces it even when its version stays the same: loading the folder (or zip) again compares the code and files, not only the version, and says _updated_ – or _up to date_ when nothing changed. `?package=<folder>` in the screenshot mode always installs the current `dist` instead of keeping an installed copy.

_(Languages 1.0.3; LayOut package 1.0.0 – sheets for plans with 2D tools and floor plan symbols, built on these; Room planner package 1.0.0 – furnish a room with snapping, measures and a shopping list; Shader materials package 1.0.0 – wood, marble, granite, terrazzo, rust, brick, checker and concrete as shaders, built on these)_

## [0.9.0] – 2026-10-25

### Added

- **Guide points with the tape measure**: Ctrl now cycles _measure only › guide lines › guide point_. In guide point mode only a point is set at the end of the measurement, and a double-click places a single guide point right where you click, in every mode. A click on an edge without moving away no longer leaves a guide line on top of the edge.
- **Scene tabs** above the viewport: a click jumps to the scene, hovering shows a preview of it, **+** adds a scene from the current view. Scenes now keep a small preview image. _View › Scene tabs_ (or the command palette) hides them for the model.
- **Outliner sorted by tags**: _Hierarchy | Tags_ at the top of the outliner. By tags, every group and component (at any depth) is listed under its tag – in the order of the Tags panel, untagged ones last, each tag can be collapsed. The choice is kept in the browser.
- **Tags to scenes**: _To scenes…_ in the Tags panel writes the highlighted tag's current visibility into the scenes you tick, as one undo step.
- **Purge reminder**: _File › Remind to purge unused when saving_ – when it is on, saving asks whether unused groups and components should be purged first. Off by default, kept in the browser.

### Fixed

- Renaming or deleting a tag also updates the scenes – they kept hiding the tag under its old name.

_(Languages 1.0.2)_

## [0.8.0] – 2026-10-22

### Added

- **Native desktop app** with [Tauri 2](https://tauri.app): Shap3D.ai in its own window, as a stand-alone executable and with installers – MSI and NSIS setup on Windows, `.dmg` on macOS, `.deb`, `.rpm` and AppImage on Linux (`npm run desktop:dev`, `npm run desktop:build`). It uses the system's web view, so the Windows setup is only about 3 MB.
- App icons for all desktop platforms, generated from the favicon; dropping files on the window imports them as before.

### Changed

- The app version lives in one place only, `package.json` – the executable and the installers take it from there.
- The dev server keeps its port (5173) and ignores the Rust side in `src-tauri/`.

### Known limitations

- The remote API (REST, Swagger UI, MCP), the AI proxy and the converters for `.blend` and `.skp` files need the dev server and are not part of the desktop build yet. A local AI server has to allow the app's origin (`http://tauri.localhost` on Windows, `tauri://localhost` on macOS and Linux).

## [0.7.0] – 2026-10-22

### Added

- **Remote API** (built-in plugin _Remote-API_, dev server only) _(Remote API 1.0.0)_ – other programs and AI agents can control the editor that is open in the browser:
  - **REST API** under `/api` for the most common actions: scene and objects, creating solids (box, cylinder, sphere, cone, pyramid, prism, tube, torus, wedge, dome), moving/rotating/scaling, materials, running `s3d` scripts, undo/redo, camera and standard views, menu commands, export (GLB, glTF, OBJ, STL, JSON) and screenshots.
  - **OpenAPI 3.1** definition at `/api/openapi.json` and **Swagger UI** at `/api/docs` to read and try every endpoint.
  - **MCP server** at `/mcp` (Streamable HTTP) with 21 tools – e.g. for Claude Code via the project's `.mcp.json` – and a stdio bridge for clients without HTTP.
  - **Remote-API panel**: connection status (which tab receives the requests, _Use this tab_), an activity log of every REST and MCP call, links to the documentation and the MCP set-up to copy.
- **Docker**: `docker compose up --build` runs the app with the remote API; a second target serves the production build with nginx.
- **Ground grid**: the axes in the grid and the labels along the axes and grid can be switched on and off (panel _Display_, menu _View_, command palette) – translated in all languages _(Languages 1.0.1)_.
- **Camera**: animated change between standard views; the camera menu marks the active view separately from the projection.
- **AI assistant** _(1.2.0)_: a window with the running model downloads, the model's thought process (folded), a warning when an answer was cut off at the token limit, a hint when a web filter (e.g. Sophos) holds back Ollama's progress, explanations of GGUF and mixture-of-experts models, and models that are no language model are marked as _not for Ollama_.

### Changed

- The README recommends `npm ci` instead of `npm install` – it installs exactly the versions in `package-lock.json`.
- Built-in plugins have their own version numbers instead of a fixed `1.0.0`, reconstructed from the history (see the table above); the MCP server reports the version of the Remote API plugin.

### Fixed

- Several layout details in the AI assistant (chat, setup wizard, model search) _(AI assistant 1.2.0)_ and in the ground grid.

### Security

- The remote API only accepts requests from this computer: programs without a browser origin and pages on `localhost`; cross-site requests from other websites are refused.
- The Docker setup publishes the port on `127.0.0.1` only.

## [0.6.0] – 2026-10-20

### Added

- **Code completion** in the script editor for the `s3d` API, option names and values; plugins can add completions for their own languages and values – the 3D-text plugin completes its font names _(3D text 1.1.0)_.
- **Languages** (new built-in plugin) _(Languages 1.0.0)_: English is the default, with German, French, Spanish and Arabic (right-to-left) – a language switch in the top bar, a translation editor with search, progress and live preview, language files to import and export, and a template for new languages. Plugins bring their own texts; the AI assistant, terrain, import formats and 3D text are translated into all five languages _(AI assistant, Terrain, Import formats 1.1.0)_.
- `scripts/i18n.mjs` to check translations, find hard-coded text and write the template.
- Linting and formatting with **oxlint** and **oxfmt**.
- OpenSCAD plugin: code completion for OpenSCAD _(OpenSCAD 1.3.0)_.

### Changed

- Reactive state uses `shallowRef` where deep reactivity is not needed (faster with large models).
- OpenSCAD plugin rewritten in TypeScript, split into modules and built with Vite in library mode, with texts in five languages _(OpenSCAD 1.4.0)_.

## [0.5.0] – 2026-10-19

### Added

- **Plugin system**: plugins add commands, tools, panels, icons, script functions (`s3d.<name>()`), script languages, importers and exporters, overlays, context-menu entries and top-bar buttons; they keep settings and files in the browser and data on groups. Plugin packages are loaded from a folder and can be updated in place. Three example plugins: cursor coordinates, grid generator and parts list.
- **OpenSCAD plugin package** – runs the official OpenSCAD as WebAssembly: opens `.scad` files, adds OpenSCAD to the script editor and provides `s3d.scad()` _(OpenSCAD 1.1.0)_.
- **Open as code**: any object can be opened as code (JavaScript, JSON, OpenSCAD …) and converted between the formats _(OpenSCAD 1.2.0)_.
- **3D text** (built-in plugin) _(3D text 1.0.0)_: letters and numbers in 15 fonts or your own TTF/OTF/WOFF files, flat or upright, filled, extruded or as an outline, and `s3d.text3d()`.
- **Infinite ground grid** that gets finer while zooming in (mm · cm · m).

### Changed

- Terrain editor, import formats (FBX, Collada, KMZ, 3DS, PLY, 3MF, AMF, VRML, USD/USDZ, Blender) and the AI assistant became built-in plugins that can be switched off _(Terrain, Import formats, AI assistant 1.0.0)_.

### Fixed

- Push/pull in edge cases and snapping (locking) to edges and axes.

## [0.4.0] – 2026-10-18

### Added

- **Welcome tour** on the first start.
- A help page instead of the loading screen when the browser has WebGL turned off.
- **Reference persons** show their height, and **rulers** with tick marks run along the axes.
- **Command palette** to find and run every command.

### Changed

- Styling moved to **Tailwind CSS** (with design tokens for light and dark mode); sizes in `rem` instead of `px`.
- The splash screen is a Vue component and the editor loads as its own bundle behind it.
- Shared logic uses **VueUse** composables; every component carries the `S3d` prefix.
- Code clean-up: readable names and function expressions throughout.

### Fixed

- Missing Tailwind classes after the switch.

## [0.3.0] – 2026-10-16

First version in this repository:

- **Direct modeling** with push/pull: lines, rectangles, circles, arcs, push/pull, move, rotate, scale, offset, follow me, groups and components, tags, guides, dimensions, section planes and solid tools.
- **Local AI copilot** with Ollama or LM Studio: code models write `s3d` scripts, mesh models (LLaMA-Mesh) return geometry; fast mode, setup wizard, Hugging Face model search and a searchable chat history.
- **Script editor** with the `s3d` API (44 commands with reference and examples), 52 ready-made materials and 12 procedural textures.
- **Terrain editor**, **polygon inspector** (exact resolution, more or fewer polygons), **dark mode** and **night scene**.
- Import of SKP, OBJ, STL and glTF/GLB files; export as GLB, glTF, STL, OBJ, PNG and the native `.shap3d.json`.

[Unreleased]: https://github.com/Chris2011/shap3d.ai/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/Chris2011/shap3d.ai/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/Chris2011/shap3d.ai/compare/53dc278...v0.9.0
[0.8.0]: https://github.com/Chris2011/shap3d.ai/compare/15aab26...53dc278
[0.7.0]: https://github.com/Chris2011/shap3d.ai/compare/753a191...15aab26
[0.6.0]: https://github.com/Chris2011/shap3d.ai/compare/8f34310...753a191
[0.5.0]: https://github.com/Chris2011/shap3d.ai/compare/27cb174...8f34310
[0.4.0]: https://github.com/Chris2011/shap3d.ai/compare/699e0ce...27cb174
[0.3.0]: https://github.com/Chris2011/shap3d.ai/commit/699e0ce
