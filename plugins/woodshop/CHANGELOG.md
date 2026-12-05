# Changelog – Woodshop

## [Unreleased]

Nothing yet.

## [1.7.0] – Shap3D.ai 0.15.0 (unreleased)

### Added

- **Pocket holes** (tab _Drill_, _Pocket holes_): clicked on a board's wide face, the holes go in at 15° towards the nearer end and come out in the middle of its thickness – a stepped bore Ø 9.5 mm with a Ø 3.5 mm tip, as a pocket-hole jig drills it. A row runs across the board (_Holes in a row_, _Spacing_). The board becomes a cut body (subtract procedure, still a board in the cut list) and its holes stay changeable in Entity Info. `s3d.drill` takes `pocket: true`. Needs Shap3D.ai 0.15.0 (`context.solids.drill`).

## [1.6.1] – Shap3D.ai 0.14.0 (unreleased)

### Changed

- An icon of its own in the plugin manager.

## [1.6.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **The mortise cut along with the tenon** (_Cut the mortise into the touching board too_, on by default): a tenon also cuts its mortise into the board its end lies against – the same size as the tenon, as deep as it is long (right through when the board is thinner), in the same undo step. The board may sit in other groups and may be hidden – hide it to click the end it covers. Without a board there only the tenon is cut, and the app says so. `s3d.joint` takes `mate: true` (scripts keep it off unless asked).

## [1.5.0] – 2026-11-29 · Shap3D.ai 0.13.0

### Added

- **Nesting as SVG and DXF** (tab _Nesting_, _Save SVG_ / _Save DXF_, and _File › Export_): all sheets of all materials one below the other in millimetres, each with its heading (material, thickness, sheet, usage) and every piece with its name and size. SVG to print or look at; DXF R12 for CAD and CNC – sheets on layer `SHEET`, pieces on `PARTS`, texts on `LABELS`.

## [1.4.0] – 2026-11-28 · Shap3D.ai 0.13.0

### Added

- **Dovetails** (tab _Joints_): _Dovetail – tails_ cuts the gaps between the tails right through the board, on its wide face at the end nearer the pointer – the tails flare towards the end. _Dovetail – pins_ cuts the matching sockets into the end of the mating board, as deep as the tail board is thick. Number of tails and slope in degrees (1:6 ≈ 9.5°, 1:8 ≈ 7°); _The tails' wide end on the other face_ turns the pins round. The same settings on both boards make them fit: what one loses, the other keeps.
- `s3d.joint` takes `kind: 'tails' | 'pins'`, `angle` and `flip`; the joints demo has a dovetail corner (picture `docs/woodshop-dovetail.png`).

### Fixed

- A pocket that touches the end of a board (fingers, tails) sometimes pushed the rest of the face instead of the pocket – now the smallest face round the pocket's corners is taken.

## [1.3.0] – 2026-11-28 · Shap3D.ai 0.13.0

### Added

- **Joints** (tab _Joints_): a **tenon** on the end of a board (it stays in the middle of the thickness with a shoulder at each side, everything around it is pushed back by its length), a **mortise** in a face (a slot along the board round the pointer, as long, wide and deep as set) and a **finger joint** across the end (every other strip cut away; the mating board starts the other way, so the fingers fit into each other). _Cut the joint_ starts the tool: the rectangles follow the pointer on a board, green where they fit, red where not; a click cuts them, one undo step.
- `s3d.joint(board, { at, kind, length, thickness, shoulder, depth, count, startWithFinger })` for scripts, and a demo with all three.

### Changed

- Shorter tab names (_Cut list_, _Sheets_, _Drill_, _Joints_), so four fit side by side.

## [1.2.0] – 2026-11-28 · Shap3D.ai 0.13.0

### Added

- **Drilling** (tab _Drill_): holes into the faces of boards – diameter, depth, and if wished a row of holes a set spacing apart along or across the board. _Drill into a board_ starts the drill: its circles follow the pointer on a board, green where they fit, red where not; a click drills them, one undo step. A depth of at least the board’s thickness drills through, a smaller one leaves a blind hole with a bottom.
- Ready-made holes: dowel 8 mm, shelf-pin row 5 mm in the 32 mm system, hinge cup 35 mm.
- `s3d.drill(board, { at, diameter, depth, count, spacing, along })` for scripts; the demo drills two rows of shelf-pin holes.

## [1.1.0] – 2026-11-27 · Shap3D.ai 0.12.0

### Added

- **Nesting** below the cut list: the boards of each material and thickness laid out on sheets, in strips across the sheet so every cut goes straight through (as on a panel saw). Each sheet is drawn with its pieces (name in the piece, sizes on hover); per material the number of sheets and how much of them becomes boards.
- Sheet length and width, saw cut and edge trim in mm, and whether the grain stays along the sheet (off: pieces may turn when that fits better). Saved with the model, one undo step per change. Default: 2800 × 2070 mm, 4 mm cut, 10 mm trim, grain kept.
- Boards too big for the sheet are named instead of laid out.

## [1.0.0] – 2026-11-27 · Shap3D.ai 0.12.0

### Added

- **Woodshop** (menu _Plugins_, also in the command palette): select groups or components and mark them as boards. All copies of a component are boards then.
- **Board settings**: which way the grain runs (along the longest side or across it) and how many edges get edge banding along and across the grain (0–2 each). Marking, changing and unmarking are one undo step each.
- **Cut list**: all boards in the model, also inside groups, with length (along the grain), width and thickness in their own axes – a turned board keeps its sizes. Equal boards (name, material, sizes, banding) are counted in one line. Material: the group's, else the one most of its faces have. Hidden groups are left out.
- The cut list goes out as CSV (semicolons, sizes in mm, total edge banding per line): _Save CSV_ in the panel or _File › Export as cut list (CSV)_.
- `s3d.board(group, { grain, bandLong, bandShort })` marks a group as a board from a script.
- A plugin package of its own (`plugins/woodshop`) with a demo and a screenshot.
- All texts in English, German, French, Spanish and Arabic.
