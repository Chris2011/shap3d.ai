# Sections for fabrication for Shap3D.ai

Cuts a body into plates at a fixed spacing – a stack of layers to cut out with a laser and glue on top of each other, like Rhino's _Sectioning for Fabrication_. The plates are numbered, laid out on the laser's bed and saved as SVG or DXF: outlines red (cut), numbers blue (engrave), in millimetres.

![Sections for fabrication: a ring cut into 6 mm layers, the cuts drawn red over the model; the panel with axis, spacing, bed size and 13 plates on 7 sheets](docs/fabrication.png)

## Use

1. Select the groups to cut – a closed body gives closed plates.
2. _Plugins › Sections for fabrication…_: choose the axis the cuts lie across (blue for a stack of horizontal layers), the spacing – the thickness of your sheet material – and the size of the laser's bed and the gap between plates, all in mm. The settings are saved with the model.
3. While the panel is open, the cuts are drawn red over the model; the panel says how many plates and sheets it makes.
4. _Save SVG_ or _Save DXF_ (or _File › Export_): all sheets one below the other, each plate with its number in the middle of its box. Stack them in that order. The DXF has the layers `CUT`, `ENGRAVE` and `SHEET` (the frames of the sheets – leave that one out).

The cuts lie half a spacing in from each end of the body, so the first and the last plate are full. Holes in a plate (the inside of a ring) are cut too. A plate wider or higher than the bed gets a sheet of its own and sticks out.

### Plates that plug together

_Second stack across the …_ makes two stacks across each other, with slots where they meet: the first is open upwards, the second downwards, half the height each. Set the distance between the plates and the thickness of your material, which is how wide the slots get – a tenth of a millimetre less sits tighter, one more looser (the laser's own cut is not taken off). Set up the first stack, then push the plates of the second in from above. A stack can have up to 100 plates. Up is the third axis, so across red and green the slots run up and down.

A slot runs on to the edge of the plate. Over a cavity or an opening this cuts through what lies beyond it, so a hollow body may come in pieces.

## Scripts

```js
s3d.slices({ axis: 'z', spacing: 0.006, width: 0.6, height: 0.4, gap: 0.005 });
s3d.slices({ axis: 'x', cross: 'y', spacing: 0.04, thickness: 0.004 }); // plug together
```

Sets the sections (in metres) and returns how many plates the selection gives. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # cuts, outlines, positions, layout on sheets, the SVG and the DXF
```
