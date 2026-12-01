# Changelog – Comments

## [Unreleased]

Nothing yet.

## [1.0.1] – Shap3D.ai 0.14.0 (unreleased)

### Changed

- An icon of its own in the plugin manager.

## [1.0.0] – 2026-11-28 · Shap3D.ai 0.13.0

### Added

- **Comments in the model**: numbered pins with a text, set with _Add comment_ and a click on the model; each one remembers the view it was written in. Saved with the model, every change one undo step.
- The pins over the view: orange while open, grey when done, ringed when picked, paler where the model hides them; the comment tool picks a pin by a click.
- The panel (tile in the right-hand bar, _Plugins › Comments…_): open comments first, newest first; replies (Enter), _Look at it_ (the camera flies back), _Done_ / _Open again_, _Edit_, _Delete_ (asks first), _Show done ones_.
- _Copy as Markdown_ and _File › Export as comments (Markdown)_.
- `s3d.comment(text, { at, view, resolved, replies })` for scripts.
- All texts in English, German, French, Spanish and Arabic.
