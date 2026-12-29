# Changelog – Languages

## [1.0.5] – Unreleased

### Added

- German, French, Spanish and Arabic texts for the hatch patterns of section cuts (_Styles_), for big imported meshes made coarser, for importing PDF pages, for dimensioned sketches, and for the quality levels of the view and the benchmark, and for materials light goes into and hair.
- The description of `s3d.mesh` names texture coordinates and colours that run from point to point in all languages.
- German, French, Spanish and Arabic texts for the `maps` option of `s3d.material` and its two error messages.
- German, French, Spanish and Arabic texts for the wet layer of materials (_Materials › Physical_, `wet` in `s3d.material`).
- German, French, Spanish and Arabic texts for materials that glow (_Materials › Physical_, `glow` and `glowColor` in `s3d.material`).
- German, French, Spanish and Arabic texts for levels of detail, collision bodies, hidden parts and unreadable surfaces left out on import, and for the lines it brings along.
- German, French, Spanish and Arabic texts for `s3d.groups`, `g.attributes()` and `g.attribute()`.
- German, French, Spanish and Arabic texts for the cameras an import makes scenes of.
- German, French, Spanish and Arabic texts for the skeleton, the animations, the lights and the sun an import brings along.

## [1.0.4] – 2026-11-28

### Added

- German, French, Spanish and Arabic texts for ambient occlusion in the Styles panel, the rotation grips of the Move tool (tooltip and status line), switching snapping on and off, moving with the arrow keys, rounding corners with the 2-point arc, rectangles aligned with an edge, leaning against a face when rotating, moving from an outline edge, cancelling a running action with undo, and procedures with the Copy along tool.
- Plainer German and English texts for beginners in the status line and messages; the German texts say "du" everywhere. French, Spanish and Arabic keep their wording, apart from the new messages about solids, opening files, scripts and greyed-out buttons.
- "New tab" in the main menu in all languages (it showed its message key).
- German, French, Spanish and Arabic texts for versions of a model (_Model info › Versions_, _File › Save version…_) for the History panel of the procedures, for shells and for the Hole tool and the sizes of its holes in Entity Info, for the 3D printing check and for importing pictures.

### Changed

- The translation editor is split into parts (toolbar, new language, progress, filters, areas, text row, footer); filtering, placeholders and the area counts are pure functions in `translationRows.ts`, the live preview is `useLanguagePreview`. It looks and works as before. The language menu uses the menu items of the app. Saving waits with `useDebounceFn` (VueUse); switching the plugin off still writes a waiting change first.
- An icon of its own in the plugin manager.

## [1.0.3] – 2026-10-25 · Shap3D.ai 0.10.0

### Added

- German, French, Spanish and Arabic text for the switch between the model and the workspaces of plugins in the top bar.
- German, French, Spanish and Arabic texts for shader materials in the Materials panel and in scripts.
- German, French, Spanish and Arabic texts for own image textures in the Materials panel (image, width, height, offset, rotation).
- German, French, Spanish and Arabic texts for plugin bundles in the plugin manager and for the messages of plugin data formats.

## [1.0.2] – 2026-10-25 · Shap3D.ai 0.9.0

### Added

- German, French, Spanish and Arabic texts for the tape measure's guide point mode (status line and instructor), the scene tabs, the outliner sorted by tags, _To scenes…_ in the Tags panel and the purge reminder when saving.

### Fixed

- The template for new languages (`template.json` and the editor's _Template_ button) only holds the texts of the core and of this plugin – other plugins, built-in or not, bring their own language files.

## [1.0.1] – 2026-10-22 · Shap3D.ai 0.7.0

### Added

- Translations for the new switches of the ground grid (axes, labels) in German, French, Spanish and Arabic.

## [1.0.0] – 2026-10-20 · Shap3D.ai 0.6.0

### Added

- German, French, Spanish and Arabic (right-to-left) for the app; English is built in and the fallback.
- The language switch in the top bar and a _Language: …_ command per language.
- The translation editor: areas, search, progress, live preview and _where is this text?_, import and export of language files (JSON) and a template for new languages.
