# Photogrammetry for Shap3D.ai

Models from photos and scans: **match a photo** to set the camera and trace over it, and read in **scans** – from RealityScan, Polycam, Meshroom or COLMAP – and makes them usable to model on: level a scan on its floor and take its floor plan at a height as edges, to trace walls over. Building a model from photos through a local service is planned.

![Photogrammetry: a scanned room levelled on its floor, its floor plan at 1 m as edges; the panel with the steps](docs/photogrammetry.png)

## Match a photo

1. _Plugins › Photogrammetry…_ › _Choose photo…_. The photo lies over the view with two red and two green dashed lines, an orange and a blue point.
2. Drag the red lines onto two edges along one direction (say a wall's top and bottom), the green ones onto two along the direction square to it, the orange point onto the corner where they meet and the blue one onto a point along red whose distance from the corner you know. Type that distance in the panel.
3. The camera follows while you drag: the model's axes now sit on the photo. Draw over it – the photo stays until you orbit, pan or zoom; _Drag the lines_ brings it back.
4. _Photo onto selected faces_: the faces you drew take the photo's colours, each its own picture. Faces hidden behind others in the photo take the front ones' colours – colour only what the camera sees.

The photo (at most 2048 px) and the lines are saved with the model. Shortcut: the photo's centre is taken as where the camera looked (true for photos that are not cropped).

## Read in a scan

1. _File › Import_ the scan: OBJ, PLY or glTF, with its texture. Select it (one group or component).
2. Its size: open the group, measure a distance you know with the Tape Measure and type its real length – the app scales the group to it.
3. _Plugins › Photogrammetry…_ › _Level on its floor_, then click three points spread over the scan's floor: the scan turns so that floor lies flat on the ground. It keeps its heading (the shortest turn), and the first point stays where it is across the ground.
4. Too many triangles? _Fewer triangles…_ opens the app's _Polygons & Points_ panel, which simplifies the selected scan.
5. _Take floor plan_ at a height (1 m by default, like a floor plan's cut): the lines where that height cuts the scan – open where it has gaps – come as edges in a new group at that height.

## Scripts

```js
s3d.levelScan(scan, [0.2, 0.1, 0.03], [3.1, 0.2, 0.15], [0.4, 2.8, 0.09]);
const lines = s3d.floorPlan(scan, 1.0);
```

Points and heights in metres. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # levelling and the cut lines
```
