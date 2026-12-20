# Changelog – Photogrammetry

## [Unreleased]

Nothing yet.

## [1.4.1] – Unreleased

### Fixed

- **Photo onto selected faces** lies right on faces of an imported model with pictures (since Shap3D.ai 0.26.0 they keep the texture coordinates of their file).

## [1.4.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Changed

- **Photo onto selected faces** leaves what other faces hide from the camera white, instead of giving it the colours of the face in front (tested on a grid of 16 px, so the edge of a hidden part is a little blocky).
- An icon of its own in the plugin manager.

## [1.3.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Photo onto selected faces**: with a photo matched, the selected faces of the open group take its colours – each face its own picture (up to 1024 px), cut from the photo where the camera sees it and laid flat on the face as the app lays pictures. One undo step. A face hidden behind another takes the front one's colours.
- **The matched photo is saved with the model**: photo (scaled to at most 2048 px) and lines come back when the model is opened again, and undo and redo take back a drag or a new length.

## [1.2.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Match photo** (like SketchUp's _Match Photo_): choose a photo, drag two red and two green lines onto edges that run along two square directions, the orange point onto their corner and the blue one to a known length along red – the camera follows: its focal length and turn from the vanishing points, its place and the scale from the origin and the length. The photo lies over the view (opacity in the panel) to trace over until the camera moves; a photo turned about its view is shown turned to fit. The photo is not saved with the model.

## [1.1.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Fewer triangles…** in the panel: opens _Polygons & Points_, which simplifies the selected scan to a share of its points – a scan has far more triangles than needed. Needs Shap3D.ai 0.13.0 (plugins may open the app's panels).

## [1.0.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Scans** (_Plugins › Photogrammetry…_), the first part of models from photos and scans: a scan from RealityScan, Polycam, Meshroom or COLMAP comes in with _File › Import_ (OBJ, PLY, glTF with its texture); the panel says how to give it its real size with the Tape Measure.
- **Level on its floor**: three clicks on the scan's floor turn it so that floor lies flat on the ground – the shortest turn, so it keeps its heading; the first point stays where it is across the ground. One undo step.
- **Take floor plan**: the scan cut at a height (1 m by default) – the lines, open where the scan has gaps, as edges in a new group at that height, to trace walls over. One undo step.
- `s3d.levelScan(group, a, b, c)` and `s3d.floorPlan(group, height)` for scripts.
