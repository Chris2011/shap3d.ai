# Changelog – STEP files

## [1.0.0] – Unreleased · Shap3D.ai 0.16.0

### Added

- **Open STEP files** (`.step`, `.stp`; _File › Import…_ or drop): assemblies as nested groups, parts as groups of faces with their names, colours as model materials (`STEP #rrggbb`), in metres, on the ground at the origin – one undo step.
- Read with OpenCascade as WebAssembly (occt-import-js 0.0.23, LGPL-2.1, shipped as separate files) in a worker, loaded only while a file is read.
- **Scripts**: `s3d.step(text, { at, name })` builds a STEP file's text; the first run reads it in the background and runs the script again.
