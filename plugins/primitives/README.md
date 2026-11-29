# Basic shapes for Shap3D.ai

A catalog of basic shapes – cylinder, sphere, half sphere, cone, pyramid, wedge, torus, tube, barrel roof and gear – with their sizes, placed with a click. Every shape is built by an s3d script, so you can open it in the script editor, change it and run it again.

![Basic shapes: all ten shapes of the catalog in two rows; the panel with the tiles and the sizes of the chosen shape](docs/primitives.png)

## Use

1. _Basic shapes_ (tile in the right-hand bar, or _Plugins › Basic shapes…_): pick a shape and type its sizes in mm – radius, height, segments; edge and sides of a pyramid; outer and inner radius of a tube; teeth, module, thickness and bore of a gear.
2. _Place_, then click in the model: the shape stands where you click – on a face, an edge, a point or the ground, as the app's inference finds it. Click again for another one; Esc stops. Each shape is one undo step.
3. _Open as script_ opens the s3d code of the chosen shape in the script editor (standing on the origin).

The round shapes use the app's own calls (`s3d.cylinder`, `s3d.sphere` …), so the polygon panel can still change their segments. The barrel roof is a half cylinder lying along the green axis, as wide as given and half as high. The gear has straight teeth: pitch circle module × teeth / 2, tips one module above it, roots 1.25 modules below; a bore wider than the root circle allows is left out.

## Scripts

```js
s3d.shape('cylinder', { at: [0, 0, 0], radius: 0.2, height: 0.5 });
s3d.shape('gear', { at: [1, 0, 0], teeth: 24, module: 0.004, thickness: 0.015, bore: 0.012 });
```

Sizes in metres; what is left out comes from the catalog's defaults. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # the shapes: closed solids, volumes, the scripts they make
```
