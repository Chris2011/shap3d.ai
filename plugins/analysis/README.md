# Analysis for Shap3D.ai

Three views laid over every visible face, following the model as you work – to check a part before it is moulded, cast or printed, and how smoothly its surfaces join.

| Draft                                                                                                   | Zebra                                                                                                     |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ![Draft: a cup with sloped sides green, a block with straight walls red, a dome green above and blue below](docs/analysis.png) | ![Zebra: stripes flowing round the dome and the cup, jumping at the block's edges](docs/analysis-zebra.png) |

## Views

_Plugins › Analysis…_, then:

- **Draft** – can the part come out of a mould along the pull direction (blue axis by default)? Faces sloping at least the least draft (1° by default) towards the pull are green, as much against it blue (the other mould half), anything steeper red: it would stick. Also tells where a 3D print needs support.
- **Zebra** – stripes as the faces reflect them. Where faces join smoothly the stripes flow on; at a kink they jump. Faces meeting at less than 30° are shaded as one curved surface.
- **Curvature** – how strongly curved surfaces turn: the angle to the smoothly joining neighbours at each corner, blue flat to red 15° or more. Sharp edges (30° and more) are meant and do not count.

The views do not change the model; _Off_ takes them away.

## Scripts

```js
s3d.analysis('draft', { least: 2, pull: 'z' }); // 'draft', 'zebra', 'bend' or 'off'
s3d.analysis('zebra', { stripes: 10 });
```

See `docs/demo.js` and `docs/demo-zebra.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # draft, colours, smoothing and curvature at the corners
```
