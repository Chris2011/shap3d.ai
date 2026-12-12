# Changelog – Humans

## [Unreleased]

Nothing yet.

## [1.0.0] – Unreleased · Shap3D.ai 0.17.1

### Added

- **Humans** (_Plugins › Humans…_): a whole person in one click from MakeHuman's base mesh and macro targets (CC0) – **Add human** and **Random human**.
- **Sliders** for the selected human: gender, age in years, muscle, weight, height, proportions and the shares of three origins; let go, the human is shaped again as one undo step. A skin colour follows the origins.
- `s3d.human(values, { at, name })` and `s3d.humanRebuild(instanceId, values)` for scripts.
- `tools/convert.mjs` packs MakeHuman's base mesh and its 348 macro targets into `assets/makehuman.s3dh`.
