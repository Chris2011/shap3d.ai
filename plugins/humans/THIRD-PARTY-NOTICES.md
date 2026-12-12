# Third-party notices – Humans

## MakeHuman base mesh and macro targets

`assets/makehuman.s3dh`, `assets/details.s3dh` and `src/sliders.json` (and the `.s3dh` files in the built package) are
made from these files of
[makehumancommunity/makehuman](https://github.com/makehumancommunity/makehuman), commit
`a8bc2d54ff0ac92e78ff71431b1023eda42bf482`:

- `makehuman/data/3dobjs/base.obj` – the base mesh hm08 (its body vertices and faces)
- `makehuman/data/targets/macrodetails/**/*.target` – the 348 macro targets
- `makehuman/data/targets/**/*.target` – the 809 targets of the detail sliders (without the expressions)
- `makehuman/data/modifiers/*_sliders.json` – the list of sliders, their groups and labels

They were explicitly released under **CC0 1.0 Universal** by the MakeHuman team in September 2020 (`LICENSE.ASSETS.md`
of that repository): no rights reserved, no attribution required. They are named here as thanks.

The plugin contains no MakeHuman or MPFB code; MakeHuman's code is AGPL and MPFB's GPL, neither is used.
