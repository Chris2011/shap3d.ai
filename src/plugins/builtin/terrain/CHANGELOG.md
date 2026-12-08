# Changelog – Terrain

## [1.4.0] – Unreleased · Shap3D.ai 0.16.0

### Added

- **Stamp into terrain** (as SketchUp's Sandbox _Stamp_, with Landshape's transitions; context menu with a terrain and a group or face selected): the footprint – the group's faces lying flat at its bottom, else its outline seen from above – is pressed flat into the terrain at its bottom, and around it the terrain goes back to its own height over a typed width: _slope_ as a straight embankment, _smooth_ eased in and out. 0 gives a hard edge. One undo step; the terrain stays sculptable.
- **Scripts**: `s3d.terrainStamp(terrain, groupOrOutline, { offset, mode: 'flare' | 'blend', height })`.

## [1.3.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Terrain from contour lines** (as SketchUp's Sandbox _From Contours_; context menu of selected edges, or the command palette): edges at different heights – contour lines from a survey, an import, drawn by hand – are triangulated (Delaunay) and laid onto a height grid over their outline, standing where the lines are. The lines stay; the terrain can be sculpted further with the brush. Slopes show earth, no rock by height.
- **Scripts**: `s3d.terrainFromContours([[p1, p2, …], …], { cell, skirt, name })`.

## [1.2.0]

### Changed

- The terrain window is split into parts (new terrain, brush, surfaces, extras) with the session limits in `useTerrainSession` – it looks and works as before. The values of the surface and water sliders now follow while dragging.
- An icon of its own in the plugin manager.

### Security

- Texts from language files no longer run as markup in the panel: only simple emphasis stays.

### Added

- The height grid is a data format of the app (`terrain.grid`, version 1): other plugins read and write it through the plugin API, and hear when a terrain was sculpted.

## [1.1.0] – 2026-10-20 · Shap3D.ai 0.6.0

### Added

- All texts in English, German, French, Spanish and Arabic.

## [1.0.0] – 2026-10-19 · Shap3D.ai 0.5.0

### Added

- The terrain editor moved from the core into a built-in plugin: the terrain tool with its floating window, the context-menu entries _Edit terrain_ and _Terrain from face_, the command and `s3d.terrain()`.
- Terrains in a model stay intact while the plugin is off; they can be sculpted again once it is on.
