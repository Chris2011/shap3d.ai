# Changelog – Freeform

## [1.0.0] – Unreleased · Shap3D.ai 0.16.0

### Added

- **Freeform bodies** (tile in the right-hand bar, _Plugins › Freeform…_): a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark (written for the package, faces of any number of corners, open borders kept on their curve). New bodies stand at the origin, smoothed twice.
- **Smoothing level 0–4** of the selected body, changeable at any time – the cage and the level are kept with the group; one undo step, every copy follows.
- **To mesh**: the body stays as it looks, a plain group of faces without its cage.
- **Scripts**: `s3d.freeform(kind, { at, width, depth, height, radius, segments, level, name })`, `s3d.freeformLevel(group, level)`, `s3d.freeformToMesh(group)`.
