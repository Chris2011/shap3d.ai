# Changelog – Analysis

## [Unreleased]

Nothing yet.

## [1.0.0] – 2026-11-30 · Shap3D.ai 0.13.0

### Added

- **Analysis views** (_Plugins › Analysis…_), laid over every visible face and following the model:
  - **Draft** against a pull direction (x, y or z) with a least angle: enough towards the pull green, enough against it blue, too little red.
  - **Zebra** stripes from what the faces reflect – flowing where faces join smoothly, jumping at kinks; curved surfaces (faces meeting under 30°) shaded smooth.
  - **Curvature**: the angle to the smoothly joining neighbours at each corner, blue to red.
- `s3d.analysis(mode, options)` for scripts.

### Changed

- An icon of its own in the plugin manager.
