# Changelog – Freeform

## [1.4.0] – Unreleased · Shap3D.ai 0.16.0

### Added

- **Double-click a freeform body** (Select tool) to edit its cage – no longer opens its group of triangles. Esc or a click beside the cage ends, the body stays selected. Needs Shap3D.ai 0.16.0 (`events.onOpenInstance`).
- **Modes in the panel** while _Edit cage_ runs: _Move_, _Pull out_ and _Crease_ – each grabs only what it works on (all handles, face centres, edge middles). Ctrl stays the shortcut for pulling out and creasing.

## [1.3.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Creases** (tool _Edit cage_, an edge clicked with Ctrl): the edge stays sharp however often the body is smoothed – shown red on the cage; Ctrl-click again makes it smooth. A ring of creases stays in its plane (a flat bottom, a rim), where three meet a corner stays; a single one fades out at its ends. One undo step.
- **Scripts**: `s3d.freeformCrease(group, [[a, b], …], sharp = true)`.

### Fixed

- The messages for a wrong point or face index name the highest one (“0 to 13”), not “0 to 14 − 1”.

## [1.2.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Pull a face out** (tool _Edit cage_, a face grabbed with Ctrl): the face's copy follows the pointer and new sides join it to where it was – with inference, arrow-key axis locks or a typed distance; one undo step. Arms, legs and handles grow out of a box this way.
- **Scripts**: `s3d.freeformExtrude(group, face, length | [dx, dy, dz])` – a length goes along the face's normal.

## [1.1.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Edit cage** (tool, also _Edit cage_ in the panel): the selected freeform body shows its control cage; a click grabs a point, an edge's middle or a face's centre, a second click puts it down – with the app's inference, arrow-key axis locks or a typed distance along the way the pointer went. Each move is one undo step; the smoothing follows.
- **Scripts**: `s3d.freeformCage(group)` returns the cage's points and faces, `s3d.freeformMove(group, [points], [dx, dy, dz])` shifts cage points.

## [1.0.0] – 2026-12-06 · Shap3D.ai 0.16.0

### Added

- **Freeform bodies** (tile in the right-hand bar, _Plugins › Freeform…_): a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark (written for the package, faces of any number of corners, open borders kept on their curve). New bodies stand at the origin, smoothed twice.
- **Smoothing level 0–4** of the selected body, changeable at any time – the cage and the level are kept with the group; one undo step, every copy follows.
- **To mesh**: the body stays as it looks, a plain group of faces without its cage.
- **Scripts**: `s3d.freeform(kind, { at, width, depth, height, radius, segments, level, name })`, `s3d.freeformLevel(group, level)`, `s3d.freeformToMesh(group)`.
