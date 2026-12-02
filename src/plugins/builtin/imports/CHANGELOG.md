# Changelog – Import formats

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
