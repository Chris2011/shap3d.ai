# Decals for Shap3D.ai

A picture – a label, a logo, a sign, a sticker – put onto a surface, also a curved one: round a bottle, onto a box, a wall or a car door. It is projected straight along the surface's facing at the point you click and laid over what the faces show, then saved with the model like any material.

![Decals: a bottle with a red label round its curve and a box with a blue print on its front; the panel](docs/decals.png)

## Use

1. _Plugins › Decals…_ › _Choose picture…_ (PNG with see-through parts works, also JPEG, WebP, SVG).
2. Set its width in mm – the height follows the picture – and a turn if it should not stand upright.
3. Move over the model: an orange outline shows where it goes, a tick marks its top. Click to put it on.

Every face of that group or component the decal reaches, and that faces the same way (within about 80°), gets its own picture: its material – colour or picture – with the decal laid over it. One undo step; undo takes it off again.

Shortcuts: the decal is projected straight, so on a strongly curved surface it stretches towards the sides, as a sticker would not; and a face gets one picture for the whole face, so a small decal on a large face is as sharp as at most 2048 px across that face allows.

## Scripts

Scripts have no `document`: `s3d.decalCanvas(width, height)` gives a canvas to draw on.

```js
const canvas = s3d.decalCanvas(600, 300);
const g = canvas.getContext('2d');
g.fillStyle = '#c92a2a';
g.fillRect(0, 0, 600, 300);
s3d.decal(canvas, [0, -0.04, 0.1], [0, -1, 0], { width: 0.07, name: 'Label' }); // point on the surface, facing
```

See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # the decal's rectangle, where points fall in it, laying colours over
```
