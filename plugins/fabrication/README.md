# Sections for fabrication for Shap3D.ai

Cuts a body into plates at a fixed spacing – a stack of layers to cut out with a laser and glue on top of each other, like Rhino's _Sectioning for Fabrication_. The plates are numbered, laid out on the laser's bed and saved as SVG or DXF: outlines red (cut), numbers blue (engrave), in millimetres.

![Sections for fabrication: a ring cut into 6 mm layers, the cuts drawn red over the model; the panel with axis, spacing, bed size and 13 plates on 7 sheets](docs/fabrication.png)

## Use

1. Select the groups to cut – a closed body gives closed plates.
2. _Plugins › Sections for fabrication…_: choose the axis the cuts lie across (blue for a stack of horizontal layers), the spacing – the thickness of your sheet material – and the size of the laser's bed and the gap between plates, all in mm. The settings are saved with the model.
3. While the panel is open, the cuts are drawn red over the model; the panel says how many plates and sheets it makes.
4. _Save SVG_ or _Save DXF_ (or _File › Export_): all sheets one below the other, each plate with its number in the middle of its box. Stack them in that order. The DXF has the layers `CUT`, `ENGRAVE` and `SHEET` (the frames of the sheets – leave that one out).

The cuts lie half a spacing in from each end of the body, so the first and the last plate are full. Holes in a plate (the inside of a ring) are cut too. A plate wider or higher than the bed gets a sheet of its own and sticks out.

## Scripts

```js
s3d.slices({ axis: 'z', spacing: 0.006, width: 0.6, height: 0.4, gap: 0.005 });
```

Sets the sections (in metres) and returns how many plates the selection gives. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # cuts, outlines, positions, layout on sheets, the SVG and the DXF
```
