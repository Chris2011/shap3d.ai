# Changelog – Animation plugin

## [1.12.0] – 2027-01-02 · Shap3D.ai 0.41.0

### Added

- **The exploded view as keyframes**: _Add to the timeline_ writes the move to the slider’s position, one second long from the frame shown, so an assembly comes apart and together again in a film and in exported files. In scripts `s3d.animateExplode(group, { frame, to, amount })`.
- **The exploded view in scenes**: a scene keeps how far apart the parts are, and choosing it moves them there – one scene together, one apart, and the slide show takes the assembly to pieces. In scripts `s3d.explode(group, amount, { scene })`. Needs Shap3D.ai 0.41.0.

## [1.11.0] – 2026-12-27 · Shap3D.ai 0.39.0

### Changed

- **Clips that blend keep the way a figure faces**: after a turn in the first clip the second one goes on in the new direction. Until now the figure turned back to that of the second clip. Swaying up to 20° does not count as a turn, and without _Go on from there_ all stays as the clips were made.

### Fixed

- **Points a file hangs on no bone stay in place**, as in the program it comes from. Until now they were given the nearest bones and went along. Points drawn later still get the nearest bones.

## [1.10.0] – 2026-12-26 · Shap3D.ai 0.38.0

### Added

- **Clips go over into each other**: _Blend_ in the panel makes a new clip of the one that plays and another one, with both mixed for as many frames as you say – a walk that becomes a run. Turns take the short way round, and what only one of them moves goes from or to its rest. A figure that walks goes on from where it is instead of sliding back (_Go on from there_, can be switched off). The two clips stay as they are, and the exports take the new one along. For scripts `s3d.animateClip(group, name, { blend, frames, onward, copy })`.
- **Range and cone of lights over time**: both have keys as the brightness does, and the cone of a spot can be set in the panel. For scripts `range` and `angle` of `s3d.animateLight` now are keys at the frame.

### Fixed

- **Undoing a changed key shows at once** in the view and the panel. Until the next frame the value undone went on showing when it had as many digits as the one before.

## [1.9.0] – 2026-12-25 · Shap3D.ai 0.37.0

### Added

- **Clips of your own**: _New clip_ in the panel starts an empty one for the selected group and all in it, beside those of its file; keys the group already has become a clip of their own. The clip that plays can be duplicated, renamed and removed. For scripts `s3d.animateClip(group, name, { add, copy, rename, remove })`.

### Changed

- Keys given to a part that has no clips, in a group that has some, belong to the clip that plays as soon as another one is shown.

### Fixed

- A part without a bone lost the keys of all its clips when a clip was shown that has none for it.
- An imported figure is found by the group its file came in as: a click on it shows its poses and IK chains in the panel, and `s3d.animatePose`, `s3d.animateIk` and `s3d.animateSample` take it. Until now only the figure inside worked.

## [1.8.0] – Shap3D.ai 0.37.0

### Added

- **Clips**: a figure or a machine whose file has several animations keeps them all. The panel lists them for the selected group; a click plays another one, and the timeline takes its length. Changes go into the clip that plays, the others keep their keys. `s3d.animateClip(group, name)` does the same for scripts (`clip` and `clips` in the data format `animation.object`).
- **The FBX, glTF and GLB exports take all clips along**, each as an animation of its own under its name. The one that plays comes first, with the cameras, lights and colours of the timeline; the others move only what has the clip.

## [1.7.0] – Shap3D.ai 0.36.0

### Added

- **Figures from glTF files bend as their file says**: a skin takes the weights that came with the file (`weights` in the data format `animation.object`, written by the import of Shap3D.ai 0.36.0) instead of working them out by distance. Points added later still go by distance.
- **The FBX, glTF and GLB exports take the animation along** (Shap3D.ai 0.36.0): bones, weights, shapes, visibility, the camera of the shots, lights and every frame as the timeline plays it, for Unity, Unreal, Blender or Maya. FBX has colours and opacities over time as well.
- **Shapes (morph targets, blend shapes)**: a group can have named forms its points take on – a smile, a blink, a dent. _Advanced › Shapes_ shows a slider and a key diamond for each one in the selected group and everything in it, so head, eyes and teeth go together. Shapes add up and bend with a skin's bones; only in the view, the model stays as it is. `s3d.animateShape(group, name, …)` makes, sets, keys and removes them (`shapes` in the data format `animation.object`).
- IK chains are listed by their name in the timeline and the curves.

## [1.6.0] – Shap3D.ai 0.21.0

### Added

- `s3d.animateSample(rig)` also says where the figure itself is in every frame (`places`: its matrix in the model) _(Humans 1.22.0 lets hair swing with it)_.

## [1.5.0] – Shap3D.ai 0.21.0

### Added

- **A figure's motion frame by frame** for other programs (`s3d.animateSample(rig)`): the matrix of every bone in its parent for each frame of the scene's range, with keys, paths, look-ats and IK worked out _(Humans 1.16.0 exports with it)_.

## [1.4.0] – Shap3D.ai 0.21.0

### Added

- **IK for limbs with twist bones and hinges**: a bone in an IK chain whose limits leave it only a turn about itself (a twist bone halfway along an upper arm or shin) no longer bends – it goes with the bone above, so an arm of four bones bends at the elbow alone, solved exactly. A hinge (a joint that bends mostly about one axis, an elbow or a knee) gets the bone above turned about itself first, so its axis stands across the plane it should bend in – an elbow whose axis is slanted bends instead of being held straight by its limits.

## [1.3.0] – Shap3D.ai 0.21.0

### Added

- **A joint's own axes**: a bone may name the axes of its joint, turned from its group's (`axes`, Euler XYZ in degrees, `s3d.animateBone(group, { …, axes })`) – its limits are then about those axes, so a joint that is not lined up with its group, such as an arm hanging slanted, bends only the way it should. The turn is seen in the joint's axes, each part kept within its range and turned back; posing, tools, IK, stored poses and typed values all keep to it.

## [1.2.0] – Shap3D.ai 0.21.0

### Added

- **Skins**: a group inside a rig marked as a skin (_Advanced › Rig › Skin – bends with the bones_ with the group selected, `s3d.animateSkin`) bends with the rig's bones instead of moving as one piece – a sleeve over an arm bends at the elbow. Each point follows the bones nearest to it, weighted by its distance to them (at most four, near a joint from both); the weights are worked out again only when the skin's shape or the bones' rest change. Only in the view, through the app's `display.skin`: the model keeps its rest shape. Demo `docs/demo-skin.js` with the picture `docs/animation-skin.png`.

### Changed

- Needs Shap3D.ai 0.21.0 or newer (`display.skin`).

## [1.1.0] – Shap3D.ai 0.20.0

### Added

- **Inverse kinematics**: IK chains on a rig (_Advanced › Rig › IK chains_, `s3d.animateIk`). A chain is a tip bone and so many bones up (2: forearm and upper arm); it reaches for a group named as its target, the elbow or knee bending towards a group named as its pole. Move or key the target and the arm follows – no turn needs a key. Two bones are solved exactly (no jitter), longer chains with FABRIK and then turned towards the pole; out of reach the chain points at the target. The bones keep their limits. A weight (0–1, keyable per chain as the channel `ik.<name>` on the rig) mixes IK with the keyed turns, so a hand can let go of a cup. Demo `docs/demo-ik.js` with the picture `docs/animation-ik.png`.

## [1.0.0] – Shap3D.ai 0.10.0 (unreleased)

### Added

- **Exploded view** (its tile with its own icon in the right-hand bar – in the animation mode too – or _Plugins › Exploded view…_, also outside the animation mode): the parts of the selected group – or the selected groups – pulled apart from their middle, by a slider (0–100 %) or as an eased move (_Pull apart_, _Put together_). Only in the view (`display.place`), the model stays as it is; after a change the parts are shown apart from where they are now, an undo puts them back. `s3d.explode(group, amount)` for scripts; demo `docs/demo-explode.js` with the picture `docs/animation-explode.png`.
- The Animation and guide tiles only show in the animation mode, so they stay out of the way while modelling. The commands that open them switch to the mode.
- Plainer words in the timeline and the panel: keyframe, curves, _Show all_ instead of key, dope sheet, graph and fit. The guide's last step points to figures with joints.
- The practice scene asks before it replaces a model with something in it.
- I with nothing selected and no camera in the scene says what to do; it no longer makes a camera out of nowhere.
- A plugin package of its own (`plugins/animation`, built with `vite build`, installed via _Plugins › Load plugin folder…_), with its own lint, format, type and text checks; no library.
- Keyframes on groups and components: position (of their pivot), rotation, scale, visibility, a colour of their own and opacity; on material colours and opacity, on cameras (position, target, lens), on lights (position, target, brightness, colour) and on the sun (hour, daylight). The I key keys the selected groups – or, when nothing is selected, the camera if there is one; auto-keying keys every move, turn or scale with the app's tools in the same undo step.
- Curves between keys: constant, linear, Bézier with auto-clamped or free handles, ease in, ease out, ease in and out, back, bounce and elastic; channels that repeat (cycle).
- A timeline under the 3D view: play, pause, frame by frame, key to key, start and end, frame rate, loop, scrubbing on the ruler with the shots marked, zoom and scroll in time; a dope sheet (keys picked, moved, deleted, their curve and handles changed by a right-click) and a graph editor (keys and handles dragged, normalised view).
- Paths (a group or a camera follows the line of another group's edges, turned along it), look-at (a group's front or a camera towards another group), parents through the group hierarchy with a pivot per group.
- Rigs: figures whose bones are groups inside each other. The Joint tool makes a group a bone, the Pose tool turns bones about their joints without opening their groups (in the plane of the screen or about a locked axis), within limits per axis. In the advanced view a bone's name, side and partner, stored poses, keying a pose, mirroring it and going back to rest. The skeleton is drawn over the model while animating; the I key keys bones just posed.
- Cameras made from the view, shots that cut between them, looking through the shot's camera.
- Rendering at a fixed frame rate, frame by frame through the shot's camera at HD, Full HD, square, upright or the view's size: a video (MP4 where the browser can, else WebM, recorded from the drawn frames with `MediaRecorder`) or PNG images in a ZIP; with or without what is drawn over the view.
- The view shows the animation without changing the model, through the app's display API: places with `display.place` (parents included), colours, opacity and visibility with `display.look`, material colours with `display.material`, the sun with `lighting.sun`, lamps with `lighting.set`; keys from the app's tools at the end of the undo step with `events.onUndoStep`. Needs Shap3D.ai 0.10.0 or newer (`shap3d.minAppVersion`).
- The Animation panel with a **simple view** (ready-made movements: spin, bounce, swing, pulse, fade in and out, appear, disappear, follow a path; camera here, fly around, fly closer; the film) and an **advanced view** (every value with a key diamond, pivot, path, look-at, cameras, shots, sun, lights, material colours).
- An **animation mode** (_Model | Animation_ in the top bar) with the timeline, the tools that move things and the panels it needs, and the **animation guide**: eight steps from a practice scene to the first film that tick themselves off.
- Motion paths of the selected animated groups with a dot at each key, the lines things follow, the cameras and lights drawn in the 3D view.
- Scripts: `s3d.animate()`, `s3d.animateKeys()`, `s3d.animatePath()`, `s3d.animateLookAt()`, `s3d.animateCamera()`, `s3d.animateShot()`, `s3d.animateSun()`, `s3d.animateLight()`, `s3d.animateMaterial()`, `s3d.animateScene()`, `s3d.animatePlay()`, `s3d.animateRender()`, `s3d.animateBone()`, `s3d.animatePose()`, `s3d.animateClear()`; five demos (a little film, a robot arm, a jointed puppet, a camera flight, colours and fades) as examples in the script editor and for the README screenshots; the data formats `animation.object` and `animation.scene`.
- Texts in English, German, French, Spanish and Arabic.

### Changed

- An icon of its own in the plugin manager.
