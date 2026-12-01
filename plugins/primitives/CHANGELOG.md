# Changelog – Basic shapes

## [Unreleased]

Nothing yet.

## [1.0.1] – Shap3D.ai 0.14.0 (unreleased)

### Changed

- An icon of its own in the plugin manager.

## [1.0.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **A catalog of basic shapes** (tile in the right-hand bar, _Plugins › Basic shapes…_): cylinder, sphere, half sphere, cone, pyramid, wedge, torus, tube, barrel roof and gear, each with its sizes in mm (and segments, sides or teeth).
- _Place_: the shape stands where you click – on a face, an edge, a point or the ground, with the app's inference markers. Each one is one undo step.
- _Open as script_: the s3d code that builds the chosen shape, in the script editor. The round shapes use the app's own calls, so the polygon panel can still change their segments.
- The barrel roof (a half cylinder lying along the green axis) and the spur gear (straight teeth by module, a round bore) are closed solids.
- `s3d.shape(kind, { at, …sizes })` for scripts.
