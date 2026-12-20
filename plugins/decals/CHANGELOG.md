# Changelog – Decals

## [Unreleased]

Nothing yet.

## [1.0.1] – Unreleased

### Fixed

- A decal on an imported model lies over the picture the model shows there (needs Shap3D.ai 0.26.0 to matter: since then faces keep the texture coordinates of their file).

## [1.0.0] – 2026-11-30 · Shap3D.ai 0.13.0

### Added

- **Decals** (_Plugins › Decals…_): choose a picture, set its width and turn, click a surface – an outline shows where it goes. The picture is projected straight along the surface's facing onto every face of that group it reaches, also round curves, and laid over the faces' colours or pictures; see-through parts stay see-through. Each face gets its own picture, saved with the model. One undo step.
- `s3d.decal(image, at, towards, { width, turn, name })` and `s3d.decalCanvas(width, height)` for scripts.

### Changed

- An icon of its own in the plugin manager.
