# Parametric components for Shap3D.ai

Components that keep how they are built and their values – width, height, count, material … – and build themselves again when one changes. Every copy follows, each keeps its place. Like SketchUp's dynamic components, without a separate formula language: the build is an `s3d` script.

![Parametric components: two copies of a shelf with six boards and a white plinth; the panel with the shelf's width, depth, height, boards and material, and the ready components](docs/parametric.png)

## Use

_Plugins › Parametric components…_

- **Place** a ready one – shelf, table, fence, stairs – at the origin; it is selected.
- **Select** a parametric component: the panel lists its values (lengths in mm, counts, a material from the model). Change one and the component is built again – one undo step, every copy with it.
- **Show code** opens the build function in the script editor.

## Own components

```js
s3d.parametric(
  'Plinth',
  [
    { name: 'width', label: 'Width', type: 'length', default: 1.2, min: 0.2, max: 3 },
    { name: 'material', label: 'Material', type: 'material', default: '' },
  ],
  (p) => {
    const plinth = s3d.box([0, 0, 0], p.width, 0.5, 0.4);
    if (p.material) plinth.material(p.material);
  },
);
```

Parameter types: `length` (metres, shown in mm), `count` (whole numbers) and `material` (a material's name, `''` for none); `min` and `max` bound them. The build function gets the values as `p` and builds at the component's origin. `s3d.parametricRebuild(instanceId, values, build)` builds a component again from a script – it is what the panel runs. See `docs/demo.js`.

## Safety

A parametric component carries the code it is built with, saved in the model. It runs only when someone changes a value (or runs a script), never when the model is opened – through the app's script runner, like any script. In a model from someone else, look at the code first (_Show code_).

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # values within bounds, the rebuild script
```
