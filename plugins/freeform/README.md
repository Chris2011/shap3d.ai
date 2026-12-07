# Freeform for Shap3D.ai

Subdivision bodies: a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark to the level chosen. The cage stays with the group, so the level can change later and its points, edges and faces can be moved; _To mesh_ keeps the body as it looks and lets the cage go.

![Freeform: a box at the levels 0 to 3, a cylinder and a sphere; the panel with the sphere's levels](docs/freeform.png)

## Use

1. _Freeform_ (tile in the right-hand bar, or _Plugins › Freeform…_): type a size in mm and pick _Box_, _Cylinder_ or _Sphere_. The body stands at the origin, smoothed twice – the size is a box's edge, a cylinder's and a sphere's diameter.
2. With a freeform body selected, its levels 0–4 are buttons: 0 is the cage itself, each level makes four faces of every face (a box: 6, 24, 96, 384, 1536). Each change is one undo step; every copy of a component follows.
3. _Edit cage_ (double-click the body, the button in the panel, or the tool): the selected body shows its cage as dashed lines. Click a point, an edge's middle or a face's centre to grab it, click again where it goes – the app's inference helps, the arrow keys lock an axis (up = blue), or type a distance along the way the pointer went. With Ctrl, a grabbed face is pulled out instead: its copy follows the pointer and new sides join it to where it was – arms, legs and handles grow out of a box this way. An edge clicked with Ctrl turns sharp – a crease, drawn red, that the smoothing keeps (a ring of them gives a flat bottom or a rim; where three meet, a corner stays) – and smooth again with another Ctrl-click. While it runs, the panel offers the modes _Move_, _Pull out_ and _Crease_ – each grabs only what it works on, no Ctrl needed. Each change is one undo step; Esc lets go of what is grabbed, Esc or a click beside the cage ends.
4. _To mesh_ leaves a plain group of faces – it can be pushed, cut and painted like any other, but no longer smoothed again.

Smoothing shrinks a body inside its cage: a box gets round, a cylinder's ends get soft. The sphere's cage is a box sized so the smoothed body comes within 1.5 % of the radius.

## Scripts

```js
const body = s3d.freeform('box', { at: [0, 0, 0], width: 0.4, depth: 0.3, height: 0.25, level: 3 });
s3d.freeform('cylinder', { at: [1, 0, 0], radius: 0.2, height: '50cm', segments: 8 });
s3d.freeformMove(body, [4, 5, 6, 7], [0, 0, '10cm']); // the top face up – see s3d.freeformCage(body)
s3d.freeformExtrude(body, 1, '30cm');                    // face 1 pulled out along its normal
s3d.freeformCrease(body, [[0, 1], [1, 2], [2, 3], [3, 0]]); // the bottom ring sharp: a flat bottom
s3d.freeformLevel(body, 1);
s3d.freeformToMesh(body);
```

Sizes in metres or as text with a unit; levels 0–4. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # Catmull-Clark: closed and outward at every level, the cube's known first step, the sphere's radius
```
