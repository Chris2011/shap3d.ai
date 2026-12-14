# Third-party notices – Humans

## MakeHuman base mesh and macro targets

`assets/makehuman.s3dh`, `assets/details.s3dh`, `assets/helpers.s3dh`, `assets/map.s3dh`, `assets/rig.s3dh`, `assets/face.s3dh`, `assets/eyes/` and
`src/sliders.json` (and these files in the built package) are
made from these files of
[makehumancommunity/makehuman](https://github.com/makehumancommunity/makehuman), commit
`a8bc2d54ff0ac92e78ff71431b1023eda42bf482`:

- `makehuman/data/3dobjs/base.obj` – the base mesh hm08 (its body vertices and faces)
- `makehuman/data/targets/macrodetails/**/*.target` – the 348 macro targets
- `makehuman/data/targets/**/*.target` – the 809 targets of the detail sliders (without the expressions)
- `makehuman/data/modifiers/*_sliders.json` – the list of sliders, their groups and labels
- `makehuman/data/3dobjs/base.obj` again for `assets/helpers.s3dh` and `assets/map.s3dh`: the helper meshes (skirt, eyes, eyelashes, teeth, tongue, hair, genitals), the tights hung on the body, the joint helpers and the body's texture coordinates
- `makehuman/data/eyes/high-poly/high-poly.mhclo`, `high-poly.obj`, `materials/brown.mhmat`, `materials/brown_eye.png` – copied unchanged to `assets/eyes/`
- `makehuman/data/poseunits/face-poseunits.bvh` and `face-poseunits.json` – the face pose units, for `assets/face.s3dh`
- `makehuman/data/poses/tpose.bvh` – copied unchanged to `test/fixtures/` for the tests
- `makehuman/data/rigs/default.mhskel` and `default_weights.mhw` – the default skeleton and its skin weights, for `assets/rig.s3dh`

They were explicitly released under **CC0 1.0 Universal** by the MakeHuman team in September 2020 (`LICENSE.ASSETS.md`
of that repository): no rights reserved, no attribution required. They are named here as thanks.

The plugin contains no MakeHuman or MPFB code; MakeHuman's code is AGPL and MPFB's GPL, neither is used.
