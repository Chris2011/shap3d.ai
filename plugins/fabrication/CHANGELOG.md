# Changelog – Sections for fabrication

## [1.2.0] – 2027-01-02 · Shap3D.ai 0.41.0

### Added

- **Plates that plug together**: _Second stack across the …_ cuts the body across another axis too, and both stacks get slots where they meet – half the height each, as wide as the material is thick –, like the dividers of a crate. The plates are numbered through, each number beside the slots. In scripts `s3d.slices({ axis, cross, spacing, thickness })`.

## [1.1.0] – 2027-01-01 · Shap3D.ai 0.40.0

### Added

- **Save the plates as DXF** (_Save DXF_, _File › Export_) for laser and CNC programs: closed outlines on the layer `CUT`, numbers on `ENGRAVE`, the frames of the sheets on `SHEET`, in mm.

### Changed

- **Outlines have only the points they need**: until now straight sides were cut in pieces wherever two triangles of the body meet.

## [1.0.1] – Shap3D.ai 0.14.0 (unreleased)

### Changed

- An icon of its own in the plugin manager.

## [1.0.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Sections for fabrication** (_Plugins › Sections for fabrication…_): the selected body cut into plates across the red, green or blue axis at a fixed spacing (the plate thickness), half a spacing in from each end. Each cut becomes closed outlines, holes included; open bits are left out.
- The cuts drawn red over the model while the panel is open; how many plates and sheets they make.
- Plates laid out in rows on the laser's bed (width, height, gap) – as many sheets as needed – and saved as SVG in mm: red hairlines to cut, blue numbers to engrave (_Save SVG_, _File › Export_). The settings are saved with the model.
- `s3d.slices({ axis, spacing, width, height, gap })` for scripts.
