# Changelog – Humans

## [Unreleased]

Nothing yet.

## [1.1.0] – Unreleased · Shap3D.ai 0.17.1

### Added

- **Detail sliders** under _Details_: all 313 of MakeHuman's – face (head, forehead, brows, eyes, nose, mouth, ears, chin, cheeks, neck), torso, hips, stomach, arms, hands, legs and feet, breast and genitals, body measures, body shapes and asymmetry – by tab and group. A dot marks a group with changes; a double click sets a slider back; _Reset details_ all of them.
- **Symmetric** (on by default): a slider on one side moves its mirror on the other side too.
- **.mhm files**: _Open .mhm…_ makes a human from a MakeHuman file (its body – name, macros and sliders), _Save .mhm_ writes the selected one for MakeHuman and MPFB.
- `s3d.human({ …, modifiers })`, `s3d.humanMhm(text)` and `s3d.humanToMhm(id)` for scripts.
- `assets/details.s3dh` (1.3 MB) with the 809 targets of the detail sliders, `src/sliders.json` with their list – both from `tools/convert.mjs`.

## [1.0.0] – 2026-12-12 · Shap3D.ai 0.17.1

### Added

- **Humans** (_Plugins › Humans…_): a whole person in one click from MakeHuman's base mesh and macro targets (CC0) – **Add human** and **Random human**.
- **Sliders** for the selected human: gender, age in years, muscle, weight, height, proportions and the shares of three origins; let go, the human is shaped again as one undo step. A skin colour follows the origins.
- `s3d.human(values, { at, name })` and `s3d.humanRebuild(instanceId, values)` for scripts.
- `tools/convert.mjs` packs MakeHuman's base mesh and its 348 macro targets into `assets/makehuman.s3dh`.
