# Changelog – Parametric components

## [Unreleased]

Nothing yet.

## [1.0.0] – 2026-11-30 · Shap3D.ai 0.13.0

### Added

- **Parametric components** (_Plugins › Parametric components…_): a component keeps its build function and its values; selected, its values show in the panel – lengths, counts, a material – and a change builds it again, every copy with it, as one undo step. Values stay within their bounds.
- **Ready ones** to place: shelf, table, fence and stairs.
- **Show code** opens the build function in the script editor; the code runs only when a value changes, never on opening a model.
- `s3d.parametric(name, parameters, build, values)` and `s3d.parametricRebuild(instanceId, values, build)` for scripts.

### Changed

- An icon of its own in the plugin manager.
