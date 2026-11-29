# Woodshop for Shap3D.ai

Woodworking: mark groups and components as boards – which way the grain runs and which edges get edge banding – and get the cut list of the whole model. Equal boards are counted in one line, sizes are taken in each board's own axes (a turned board keeps its sizes), length is the side along the grain, and the edge banding is added up. The cut list goes out as CSV for spreadsheets and cutting services, and nesting lays the boards of each material and thickness out on sheets – to save as SVG or DXF.

![Woodshop: a bookcase from oak boards, the left side selected; the panel with its board settings and the cut list](docs/woodshop.png)

![Drilling: two rows of shelf-pin holes inside the bookcase’s right side; the panel’s Drill tab with diameter, depth, row and the ready-made holes](docs/woodshop-drill.png)

![Joints: a rail with a tenon beside the stile with its mortise, and two boards with finger joints cut the opposite way round; the panel’s Joints tab](docs/woodshop-joints.png)

![Dovetails: the tails cut through the one board, the matching pin sockets in the end of the other](docs/woodshop-dovetail.png)

![Nesting: the same bookcase; the panel lays its oak boards out on one sheet and the white back panel on another](docs/woodshop-nesting.png)

## Use

1. Build the boards as groups or components (a box drawn and pushed, then _Make group_).
2. _Plugins › Woodshop…_: select one or more of them and click _Mark as board_. All copies of a component are boards then.
3. Set the grain (along the longest side or across it) and the banded edges along and across the grain (0–2 each).
4. The tab _Cut list_ lists every board in the model, also inside groups; hidden groups are left out. _Save CSV_ or _File › Export as cut list (CSV)_ writes it with sizes in mm.
5. The tab _Nesting_: sheet size, saw cut and edge trim in mm, and whether the grain stays along the sheet. The boards are laid out in strips across the sheet, so every cut goes straight through (as on a panel saw); each sheet is drawn with its pieces, and the panel says how many sheets each material needs and how much of them becomes boards. The settings are saved with the model. _Save SVG_ and _Save DXF_ (also under _File › Export_) put all sheets into one file in mm – DXF R12 with the layers `SHEET`, `PARTS` and `LABELS` for CAD and CNC.

6. The tab _Drill_: diameter, depth and a row of holes (count, spacing, along or across the board) – or one of the ready-made holes (dowel, shelf pins in the 32 mm system, hinge cup). _Drill into a board_, then click on a board’s face: green circles show where the holes fit. A depth of at least the board’s thickness drills through. Drilling into a component drills all its copies.

7. The tab _Joints_: a tenon (length, thickness, shoulder), a mortise (length, width, depth) or a finger joint (fingers and gaps, depth = the mating board’s thickness, starting with a finger or a gap). _Cut the joint_, then click on a board: on its end for a tenon or fingers, on a face for a mortise. A tenon cuts its mortise into the board its end touches as well (_Cut the mortise into the touching board too_) – hide that board first, so the end can be clicked. Cut the mating finger board with the other start. _Dovetail – tails_ on the wide face near the end, _Dovetail – pins_ on the end of the mating board – same number of tails and slope on both.

The material of a line is the group's material, else the one most of its faces have.

## Scripts

```js
const side = s3d.box([0, 0, 0], 0.018, 0.4, 1.8).material('Eiche hell');
s3d.board(side, { grain: 'length', bandLong: 1, bandShort: 0 });
s3d.joint(side, { at: [0.009, 0.2, 1.8], kind: 'fingers', count: 5, depth: 0.019 });
s3d.drill(side, { at: [0, 0.037, 0.1], diameter: 0.005, depth: 0.012, count: 10, spacing: 0.032 });
```

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # the checks of the cut list and the nesting
```

## Planned

Pocket holes, finger joints and dovetails that find their mating board by themselves, shop drawings through LayOut, SVG and DXF.
