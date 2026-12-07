# Changelog – STEP files

## [1.1.0] – Unreleased · Shap3D.ai 0.16.0

### Added

- **Save as STEP** (_File › Export › STEP_): every group or component with faces becomes a part with its name – closed ones as faceted solids, open ones as surfaces – in millimetres, in the model's coordinates, coloured by their materials; hidden things stay out. Written by the package itself (AP214), no OpenCascade needed; FreeCAD, Fusion and others open it.
- **Scripts**: `s3d.stepText(group?)` returns the model's or a group's STEP text.

## [1.0.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Open STEP files** (`.step`, `.stp`; _File › Import…_ or drop): assemblies as nested groups, parts as groups of faces with their names, colours as model materials (`STEP #rrggbb`), in metres, on the ground at the origin – one undo step.
- Read with OpenCascade as WebAssembly (occt-import-js 0.0.23, LGPL-2.1, shipped as separate files) in a worker, loaded only while a file is read.
- **Scripts**: `s3d.step(text, { at, name })` builds a STEP file's text; the first run reads it in the background and runs the script again.
