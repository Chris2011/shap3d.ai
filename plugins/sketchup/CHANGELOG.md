# Changelog – SketchUp files plugin

## [1.0.0] – Shap3D.ai (unreleased)

### Added

- A plugin package of its own (`plugins/sketchup`, built with `vite build`, installed via _Plugins › Load plugin folder…_), with [OpenSKP](https://github.com/iamahsanmehmood/openskp) 1.7.0 (MIT) built in – no SketchUp, SDK or converter needed.
- Import of `.skp` files of SketchUp 4 to 2026: faces with holes, edges (soft, smooth and hidden kept), groups, components sharing their definition, materials with colour, opacity and texture, tags and dimensions – as one group at SketchUp's own position.
- Export of the model as `.skp` (SketchUp 2017 format): faces with holes, loose edges, groups, components, materials with picture textures, tags and dimensions.
- Texts in English, German, French, Spanish and Arabic.
