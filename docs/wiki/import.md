# Importing from SketchUp, Blender, 3ds Max and others

Drag a file onto the window or use **Menu › Importieren**. Every import becomes one component (one undo step) that sits on the ground at the origin.

| Program / use                                  | Formats                                    | How it works                                                                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SketchUp**                                   | `.skp`                                     | Through the **official SketchUp SDK** library – no SketchUp installation needed (see [setup](#reading-skp-files))                                                                                  |
|                                                | `.dae`, `.kmz`                             | Directly in the browser – SketchUp: **File › Export › 3D Model › COLLADA**                                                                                                                         |
| **Blender**                                    | `.blend`                                   | **Directly in the browser – no Blender needed.** Built-in reader for Blender 2.79 to 5.x, including compressed files                                                                               |
|                                                | `.glb` / `.gltf`, `.fbx`                   | Directly in the browser – Blender: **File › Export**                                                                                                                                               |
| **3ds Max**, Maya, Cinema 4D                   | `.fbx`, `.3ds`, `.obj`                     | Directly in the browser. 3ds Max's own `.max` format can only be read by 3ds Max itself – export to FBX there                                                                                      |
| **BIM** (Revit, ArchiCAD, Allplan, SketchUp …) | `.ifc`                                     | Directly in the browser with the plugin package [IFC](plugin-packages.md#the-ifc-plugin) – IFC 2x3, IFC 4 and IFC 4.3, with the spatial structure, IFC classes as tags and property sets           |
| 3D printing                                    | `.stl`, `.3mf`, `.amf`                     | Directly in the browser (3MF/AMF in millimetres)                                                                                                                                                   |
| Scanners, AR, web                              | `.ply`, `.usdz` / `.usd`, `.wrl` / `.vrml` | Directly in the browser                                                                                                                                                                            |
| Logos, lettering, laser templates              | `.svg`                                     | Directly in the browser – closed shapes become flat faces on the ground in their fill colour, ready to push/pull; mm/cm/inch drawings keep their size                                              |
| Surveys, point clouds                          | `.xyz`, `.pts`                             | Directly in the browser – the points become a sculptable terrain at the origin (built-in plugin Terrain)                                                                                           |
| CAD drawings                                   | `.dxf` (ASCII)                             | Directly in the browser – lines, polylines, circles and arcs as edges in a group, closed outlines as faces, layers as tags; unit from the drawing (else mm). Blocks, splines and text are left out |
| Pictures (floor plans, photos)                 | `.png`, `.jpg`, `.webp`, `.gif`, `.bmp`    | Directly in the browser – a component with the picture on one flat face (1 m wide), to trace over; scale it to its real size                                                                       |

OBJ, STL, glTF/GLB and SketchUp are read by the app itself. IFC comes from the plugin package [IFC](plugin-packages.md#the-ifc-plugin), all other formats in the table from the [built-in plugin](plugins.md#built-in-plugins) **Importformate**: its readers (about 400 KB) are only loaded the first time such a file is imported, and it can be switched off in the plugin manager.

What the importer takes care of:

- **Units**: read from the file where it says (Collada `<unit>`, FBX through [ufbx](https://github.com/ufbx/ufbx), which also turns its axes, 3MF/AMF millimetres). Otherwise anything bigger than 100 units is treated as centimetres (or millimetres beyond 10,000). The import message tells you which unit was used.
- **Orientation**: Y-up formats are turned to the app's Z-up world.
- **Structure and materials**: every named node becomes its own group, nested as in the file and turned as its node is (a slanted part keeps its axes), with the node's own values (glTF `extras`, FBX user properties) as its attributes – scripts read them with `s3d.groups()` and `g.attribute(key)` –, its cameras as scenes, what is hidden in an FBX file stays out, of levels of detail that lie on each other (an FBX LOD group, or names like `Tree_LOD0`, `Tree_LOD1`) only the finest comes in, collision bodies of game files (`UCX_Crate_01` beside `Crate`, `Crate-colonly`) stay out, lines (glTF, OBJ, Collada, FBX with its curves) become edges without faces (GLB, glTF, OBJ and FBX exports write them back), NURBS surfaces in an FBX file become faces (not trimmed ones), and material colours and transparency are kept. Faces exported twice (front and back, as SketchUp does) become one face with a back material.
- **Figures** (glTF, GLB, FBX): a skeleton comes in as groups inside each other, one per bone, and the meshes bend with the weights of the file. The [Animation plugin](plugin-packages.md#the-animation-plugin) poses and keys the bones; without it the figure stands as the file holds it. The animations of the file come in as keys on the bones: the first one is on the timeline, the others are clips – the panel of the Animation plugin lists them for the selected figure. Morph targets (blend shapes) come in too: _Advanced › Shapes_ of the Animation plugin has a slider for each and shows their keys. An in-between shape of an FBX file is a shape of its own ("Smile 50 %").
- **Moving parts** (glTF, GLB, FBX): without a skeleton, each node that moves becomes a group with keys, which turns about the node's own origin (the hinge of a door, the hub of a wheel).
- **Pictures**: textures inside the file come in and lie on the faces as the file says. A picture that lies next to the file (OBJ with `.mtl`, a `.gltf` with its `.bin`, many FBX) comes in when you pick or drop it together with the file – it is found by its name. Without it the material keeps a neutral tone.
- **Vertex colours** (scans, PLY, glTF `COLOR_0`, FBX, OBJ `v x y z r g b`): the colours run from corner to corner within each face, and stay in place when you cut or join it. Entity Info shows their mean as a plain colour, so a colour is not a material of its own. Over a picture they tint it (glTF only; in other formats the picture takes their place). Painting a face replaces them. GLB, glTF, OBJ and FBX exports hold them; USDZ gets the mean. Normal, roughness, metalness and ao pictures come along too, as do the values of metal and glossy materials and what glows by itself; all show in _Materials › Physical_. A picture that lies otherwise than the colour picture (its own texture coordinates or repetition) does so here too; one such second way per material. Pictures with see-through parts keep their holes, also when these are a picture of their own (white stays, black is cut out).
- **Limits**: a model above 200,000 triangles is made coarser to fit; small parts stay as they are.

## Blender files

`.blend` files are read by a built-in reader (`src/core/blend/`) that understands Blender's self-describing file format directly, so neither Blender nor a server is needed. It handles:

- **Versions:** Blender 2.79 to 5.x, including the new Blender 5 file header and the 5.0 attribute storage.
- **Compression:** files saved with zstd or gzip.
- **Content:** mesh objects with their transforms (including parents), and material colours and transparency.

Modifiers and geometry nodes are not evaluated – the stored base mesh is imported (apply modifiers in Blender if you need the final shape). Meshes linked from other `.blend` files are skipped with a note. It was tested against the official Blender test files of the Blender Asset Tracer project.

## Reading .skp files

`.skp` is a closed format, so it is read with Trimble's official **SketchUp SDK**. The SDK is just a library; SketchUp itself does not have to be installed. Because a browser cannot load native libraries, the dev/preview server includes a small local converter (`tools/convertBridge.ts` + `tools/skp/skp2glb.py`). It runs the SDK on your computer and hands glTF back to the app; nothing is uploaded anywhere.

1. Download the free SketchUp SDK for your system from [developer.sketchup.com](https://developer.sketchup.com). A Trimble ID and accepting Trimble's SDK terms are required.
2. Unpack it to `tools/sketchup-sdk/`, or point `SKETCHUP_SDK` at the folder. Python 3.8+ must be available as `python`, standard library only.
3. Restart `npm run dev` and drop a `.skp` file onto the window.

Groups, components, transforms and material colours are taken over; the SDK's mesh helper triangulates the faces. Without the SDK the app explains what is missing, and the DAE export always works as a fallback. In a purely static deployment (only `dist/` on a web server) the converter is not available. The SDK is licensed by Trimble and must not be committed to this repository (`tools/sketchup-sdk/` is git-ignored).
