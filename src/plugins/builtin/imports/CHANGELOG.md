# Changelog – Import formats

## [1.17.0] – Shap3D.ai 0.41.0

### Added

- **The view as PDF** (_View as PDF_ in the export menu, `s3d.exportPdf({ paper, scale, thick })`): its lines stay sharp at any size, on A4 to A0. In a drawing scale from 1:1 to 1:500, seen in parallel projection, or the whole view fitted to the page. When the model does not fit in the scale, a message says so and names one that does.

## [1.16.0] – Shap3D.ai 0.40.0

### Added

- **Faces and meshes of DXF drawings come in** (`3DFACE`, polyface and grid meshes), each mesh a group on its layer's tag. Until now loose faces were left out and meshes came as tangled lines.
- **DXF export with faces**: _With faces (3D)_ writes the model's faces with their colours and layers, groups and components as blocks, for CAD programs that show 3D. Lines alone stay the default, as laser cutters need them.
- **Texts of DXF drawings come in** as flat letters, each text a group: single and multi-line ones and the attributes of blocks, with their place, height, direction and colour.
- **Colours of DXF drawings come in**: faces in their own colour or their layer's, the tags in the colour of their layers. Layers that are off or frozen come in as hidden tags, and invisible parts, as in dynamic blocks, stay out.
- **Hatches and filled areas of DXF drawings come in** (`HATCH`, `SOLID`, `TRACE`) as faces in their colour, with their holes, one group for each layer. A pattern comes as a lighter tone, not as its strokes.
- **Splines and ellipses of DXF drawings come in** as edges, closed ones as faces: Inkscape, Illustrator and CorelDRAW write every curve as a spline. Until now they were left out.
- **Rows and columns of a DXF block come in whole**, not only the first copy.
- **Lines and curves of FBX files come in** as edges without faces – splines of 3ds Max, NURBS curves of Maya, loose edges of Blender –, and exported FBX files hold such edges.
- **Lines of USD files come in** as edges without faces (`BasisCurves`: straight ones and curves), and exported USDZ files hold such edges. Hair – more than 1,000 curves in one object – stays out.
- **NURBS surfaces of FBX files come in** as faces, as finely as the file says, with their material. Trimmed ones still stay out.
- **The import message says what an FBX file holds and the import leaves out**: hidden parts, coarser levels of detail, trimmed surfaces – also when nothing else is in the file.
- **FBX files hold a second set of texture coordinates**, read and written: a relief, gloss, metal or glow picture that lies otherwise than the colour picture does so in the file too. Until now such pictures stayed out of exported files and lay wrong in imported ones.

### Fixed

- **Umlauts and other signs of older DXF drawings** (before AutoCAD 2007) are read right, in layer names too.
- **The frame and title block of a DXF layout no longer lie over the model**: what is drawn on the sheet stays out, and the message counts it (`PAPERSPACE`). A drawing that is all on the sheet comes in as before.
- **Mirrored arcs, polylines and blocks of DXF drawings lie where they belong**, as do those drawn in an upright plane. Until now mirrored ones landed on the other side of the drawing.
- **Pictures that repeat in an FBX file repeat here too**, moved and turned as the file says. Until now each lay on once. Blender writes the size of a tile where Autodesk's programs write how often it repeats; both are read as they are meant.
- **Hidden groups in FBX files hide what lies in them**, as in Maya and 3ds Max. Until now only the group's own mesh was left out.
- **Levels of detail in FBX files no longer lie on top of each other**: only the finest level of a LOD group comes in.

## [1.15.0] – Shap3D.ai 0.39.0

### Added

- **The sun of an FBX file comes in**: a directional light becomes the sun of an empty model, with its motion over time.
- **Vertex colours of FBX files come in**, and an exported FBX file holds the colours that run within a face.
- **Exported FBX files hold the normal, roughness and metalness pictures** of their materials, where Blender keeps them. FBX has no place for ao pictures and the wet layer. Pictures on the second texture coordinates stay out.
- **Metalness from Blender's and our own FBX files comes in**, its picture too.
- **Pictures with holes keep them in FBX files** (hair, leaves), written and read. Until now the holes came back black. A separate picture for them is read too.
- **Glowing materials** come in from FBX files and go into them, with their colour, strength and picture. FBX has no place for a colour over a glow picture.
- **TGA pictures of FBX files come in.** Until now the material got a neutral tone.

## [1.14.0] – Shap3D.ai 0.38.0

### Added

- **Lights of FBX files come in**: point lights and spots with their place, direction, colour, strength and cone – and what moves or changes over time comes as keys. Suns, area and volume lights are left out.
- **The zoom of an FBX camera comes in** over time.
- **Colour and opacity of FBX materials over time come in.** Where a picture gives the colour, only the opacity does.
- **The cone of a spot over time** goes into an FBX file and comes in from one.
- **An animated sun goes into an FBX file** as a directional light, with its turn and strength over time.

## [1.13.0] – Shap3D.ai 0.37.0

### Added

- **All takes of an FBX file come in**: the first one that moves something is on the timeline, the others are clips the Animation plugin (1.8.0) switches to. Until now all but the first were lost.
- **The FBX export writes every clip** as a take of its own under its name: first what the timeline plays, then the others.

## [1.12.0] – Shap3D.ai 0.36.0

### Added

- **Figures from FBX files bring their skeleton along**: the bones become groups inside each other, the meshes bend with the weights of the file, as figures from glTF do. The Animation plugin (1.7.0) poses, keys and mirrors them. A point keeps its four strongest bones.
- **Figures from FBX files bring their animation along** as keys on the bones, on the timeline of the Animation plugin. A file with several takes brings the first one that moves the figure; motions longer than 20,000 frames are cut off.
- **Moving parts of FBX files keep moving**: a door or a wheel without a skeleton comes in as a group with keys.
- **What an FBX file shows and hides over time** comes in as visibility keys, on parts and on the meshes of a figure. Until now a mesh hidden at the start was left out altogether.
- **Shapes of FBX files** (blend shapes, morph targets) come in with their names, strengths and keys, on figures and on plain meshes. An in-between shape is a shape of its own, named after its place: "Smile 50 %".
- **The FBX export writes what bends and moves** when the Animation plugin (1.7.0) is on: a figure's bones, standing at their joints, the weights of its skins, its shapes, and the animation with a key per frame – as the view plays it, inverse kinematics, paths and look-at worked out. What is hidden for some frames and the camera of the shots, with its flight and its zoom, go along too, and so do the lights of the animation and the colours and opacities of groups and materials over time. A group with a colour of its own gets a material of its own; on a picture only its opacity changes.

### Fixed

- Figures from FBX files stand as their bones hold them, not as their points are stored.

## [1.11.0] – Shap3D.ai 0.35.0

### Added

- **The FBX export writes the attributes of groups and components as user properties**, which 3ds Max, Maya and Blender show on their objects. Importing the file again gives them back.

### Changed

- **The FBX export writes faces whole.** A wall is one face with four corners in 3ds Max, Maya or Blender instead of two triangles, so it can be edited there. Faces with holes stay triangles, FBX knows no holes.
- **The FBX export writes a component placed many times once.** Its copies share the mesh, so files get smaller and 3ds Max, Maya, Blender or Unity see them as instances.

## [1.10.0] – Shap3D.ai 0.34.0

### Added

- **The FBX export writes the scenes as cameras** – where they stand, where they look and their field of view – so 3ds Max, Maya, Blender or Unreal open the file with the views of the model. `s3d.exportFbx()` does the same. Importing the file again gives the scenes back.

## [1.9.0] – Shap3D.ai 0.33.0

### Changed

- FBX nodes hand their place and turn to their groups, so a part turned in 3ds Max, Maya or Blender keeps its axes.

## [1.8.0] – Shap3D.ai 0.32.0

### Added

- FBX cameras come along – where they stand, where they look and their field of view – and become scenes.

## [1.7.0] – Shap3D.ai 0.31.0

### Added

- FBX files keep their node tree – groups in groups, as in 3ds Max, Maya or Blender – and the user properties of their nodes become the groups' attributes.

## [1.6.0] – Unreleased

### Changed

- **FBX is read by [ufbx](https://github.com/ufbx/ufbx)** (MIT, v0.25.0, as WebAssembly of 263 KB, loaded with the first FBX) instead of three.js' FBXLoader: binary and ASCII files from version 6100 on, every axis and unit the file names turned right (no more guessing centimetres), and normal, roughness, metalness and ao pictures besides the colour one. Reading Ted (8625 triangles) takes 50 ms.
- The source (`ufbx/ufbx.c`, `ufbx.h`, `glue.c`) lies beside the plugin; `node scripts/build-ufbx.mjs <zig>` builds the wasm again.

## [1.5.0] – Unreleased

### Added

- Pictures that lie next to an **FBX, Collada, 3DS or VRML** file come in when you pick or drop them together with it – found by their file name, whatever folder the file names.

## [1.4.0] – Unreleased

### Added

- Pictures inside **FBX, Collada, KMZ, 3MF, USDZ** files come in with their faces. The import used to read the materials before their pictures had loaded, so they stayed grey. A picture that only lies next to the file cannot be read: such a material keeps a neutral tone.

## [1.3.0] – Unreleased

### Added

- Export as **FBX** (_File › Export › FBX_, `s3d.exportFbx()`): the whole model as a binary FBX 7.4 file for Unity, Unreal, Maya and Blender. Groups and components stay a tree with their names and places, the faces of each are one mesh with a material per colour or texture, and the pictures – own images, the procedural textures and baked shader materials – lie inside the file. Centimetres, y up. As in the glTF export hidden things stay out and faces come as triangles with hard edges. Written by the app itself, no Autodesk code. Checked with three.js' FBX reader, not yet in the programs themselves.

## [1.2.0] – Unreleased

### Added

- Export as **USDZ** (Apple AR, Pixar USD).
- Export as **DXF** (_File › Export › DXF_): every visible edge as a line in millimetres, where it lies in the model, on the layer of its tag (edges without one: the tag of their group, else layer 0) – for CAD programs, laser cutters and CNC. Hidden and soft edges, hidden groups and hidden tags stay out; groups and components come out as plain lines, faces are left out. Read back by the DXF import.
- Export of the **view as SVG**: the visible edges and outlines of the 3D view as vector lines, with a choice of width.
- Import of **DXF** (ASCII, from CAD programs): lines, polylines (with their arcs), circles and arcs become edges in a new group, closed flat outlines faces; each layer becomes a tag. The unit comes from the drawing (`$INSUNITS`), without one it is read as millimetres. **Blocks become components**, placed where the drawing inserts them – moved, turned and scaled, blocks inside blocks too –, so changing one door changes them all. Splines, ellipses, text and hatches are left out and named in the message.
- Import of **SVG** (logos, lettering, laser templates): every closed shape becomes a flat face on the ground, holes stay open, in its fill colour – ready to push/pull. A drawing in mm, cm or inches keeps its size (from `width` and `viewBox`), plain pixels count as 1/96 inch. Open paths without a closed shape are left out.

### Changed

- An icon of its own in the plugin manager.

## [1.1.0] – 2026-10-20 · Shap3D.ai 0.6.0

### Added

- All texts in English, German, French, Spanish and Arabic.

## [1.0.0] – 2026-10-19 · Shap3D.ai 0.5.0

### Added

- Import of FBX, Collada, KMZ, 3DS, PLY, 3MF, AMF, VRML, USD/USDZ and Blender files as a built-in plugin. The three.js loaders and the Blender reader load only on the first import; the app turns the scene into faces, guesses the units and places it.
