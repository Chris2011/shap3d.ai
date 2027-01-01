# Changelog – Humans

## [1.26.0] – Shap3D.ai 0.40.0

### Added

- **Teeth, gums and a tongue** in the mouth of every human: 32 teeth of their own shape, the upper ones a little over the lower. They follow every slider, move with the jaw and the tongue's bones – in expressions, lip sync and face recordings – and go into the .glb and .fbx. Teeth or a tongue worn from the library take their place. A human made earlier gets them when it is built again (move a slider).

### Changed

- **The .glb and .fbx export is faster**: each point's skin weights are worked out once instead of for every one of the face's 52 shapes.

## [1.25.0] – Shap3D.ai 0.30.0

### Changed

- **Wet eyes**: the eyes mirror the light like the tear film does – a bright spot of the sun and, on the quality levels _High_ and _Ultra_, the room. Needs Shap3D.ai 0.30.0; older versions show the eyes as before.
- Eyes of a human made earlier become wet when the human is built again (move a slider).

## [1.24.0] – Shap3D.ai 0.25.0

### Changed

- **Stubble, eyebrows and the buzz cut** are made of single pointed hairs instead of small tufts; the buzz cut got hairs of its own over the cap.
- **Hair shines like hair** and looks two or four times as dense on the app's quality levels _High_ and _Ultra_; the model stays as light as before.
- Hair of a human made earlier gets the new picture when the human is built again (move a slider).

## [1.23.0] – Shap3D.ai 0.24.0

### Added

- **Skin of the plugin's own**, without a download: instead of one plain colour, lips, cheeks, nose, ears, knuckles, elbows and knees are redder, palms and soles lighter (above all on dark skin), and all of it is a little uneven. It is worked out on the base mesh, follows every slider, takes make-up from the library, and goes along in the .glb and .fbx as a picture of 1024 pixels.
- Skins – also those from the library – let light in and have **pores**: on the app's quality levels _High_ and _Ultra_ the edge between light and shadow is soft and reddish, thin parts like ears glow with the light behind them, and from near there are pores, fine creases and changing gloss. Demo `docs/demo-skin.js`.

## [1.22.0] – Shap3D.ai 0.22.0

### Added

- **Swinging hair**: with a skeleton, a ponytail, hair that hangs below the chin and a long beard get bones of their own (up to five in a row; loose hair in three parts – back, left and right). _Let it swing_ in the panel or `s3d.humanHairSwing(id, { softness })` works out from the motion in the scene's range how they trail, swing and hang down, keeps them out of head, neck and shoulders, and keys them on every frame – so they play, scrub and go along in the .glb and .fbx. The keys follow the motion there was: press again after changing it; _Hold still_ (`null`) takes them off. Needs the Animation plugin; from 1.6.0 on the hair also follows the figure when the whole of it moves. A human built earlier gets its hair bones when its hairstyle is chosen again. Demo `docs/demo-swing.js`.

## [1.21.0] – Shap3D.ai 0.22.0

### Added

- **Beard, eyebrows and a ponytail**, without a download (_Hair_ in the panel, `s3d.humanHair(id, { beard, beardLength, brows })`): stubble, moustache, goatee or full beard up to 30 cm long, eyebrows from thin to bushy, and the style `ponytail`, gathered at the back of the head. They share the hair's colour, also grow on a bald head (style `bald`), leave the lips free and follow the sliders, the jaw and facial expressions. Another hairstyle keeps beard and eyebrows; another beard comes with its own length. A ponytail does not swing, and a long beard moves with the jaw as one piece. Demo `docs/demo-beard.js`.

## [1.20.0] – Shap3D.ai 0.22.0

### Added

- **Hair without a download** (_Hair_ in the panel, `s3d.humanHair(id, { style, colour, length, curl, volume, fringe })`): five styles – buzz cut, short, bob, long and curly – in any colour, with sliders for length (up to 80 cm), curls and volume and a switch for a fringe. Strands grow from the scalp of the base mesh, are combed from a parting or fall from the crown, and lie on head, neck and shoulders; they become up to 16,000 faces of hair cards with a picture drawn by the plugin. They follow every slider, also on a proxy, and go along in the .glb and .fbx. The same settings always give the same strands. With a skeleton the hair turns with the head as one piece – it does not swing and does not slide over the shoulders. Hair from the library can still be worn instead. Demo `docs/demo-hair.js`.

## [1.19.1] – Shap3D.ai 0.22.0

### Fixed

- **Save .fbx**: two materials whose names differ only in signs a file name cannot have no longer share one picture.

### Changed

- The FBX format is written by the app's own module, shared with the export of whole models.

## [1.19.0] – Shap3D.ai 0.22.0

### Added

- **Save .fbx** (a button next to _Save .glb_, `s3d.humanFbx(id)`): the same human as a binary FBX 7.4 file – one mesh with its materials and the pictures inside the file, MakeHuman's skeleton with bind pose and skin weights, ARKit's 52 face shapes as blend shapes, and the motion in the scene's range with a key per frame. Centimetres, y up, looking along +z. Written by the plugin itself, no Autodesk code. FBX has no setting for pictures with holes: for hair and clothes whose picture is see-through, switch on cut-out in the engine's material. Checked with three.js' FBX reader, not yet in the engines themselves.

## [1.18.0] – Shap3D.ai 0.22.0

### Added

- **Shapes from the library**: every target (`.target`) in the library gets a slider of its own under the details – the community's animal packs (Animal 01–04), ears, noses, hands or own work. It shapes the body, the helpers and so what is fitted to them (eyes, clothes, proxy, skeleton, the .glb) like a detail slider, 0 … 100 %; a double click takes it off. `s3d.humanTarget(id, libraryId, amount)` does it from scripts. The amounts stay with the human; a target taken out of the library shapes nothing any more. They do not go into a saved .mhm, as MakeHuman would not know them.

## [1.17.0] – Shap3D.ai 0.22.0

### Added

- **ARKit's face shapes**: a saved .glb has Apple's 52 face shapes as morph targets, by their names (eyeBlinkLeft … tongueOut) and in Apple's order – what face tracking, Unreal's Live Link Face and many avatar systems drive. Each is mixed from MakeHuman's face pose units and baked from the face's bones turning, so eyebrows, lashes and the eyes follow; only the points that move are written. `s3d.humanExpression` takes them too: `{ jawOpen: 0.5, mouthSmileLeft: 1 }`. The mixes are set by eye, not ARKit's own shapes; `tongueOut` stays still, as the body has no tongue mesh.

## [1.16.0] – Shap3D.ai 0.22.0

### Added

- **Humans for game engines** (_Save .glb_, `s3d.humanGlb(id)`): a binary glTF file for Unity, Unreal, Godot and Blender with the body, eyes, clothes or proxy and their pictures, MakeHuman's skeleton of 163 joints, at most four skin weights per point, and the human's motion in the scene's range – a key per frame, with IK, poses, expressions and lip sync worked out. Joints that never move get no keys. Y up, metres, looking along +z, standing at the origin. The motion needs Animation 1.5.0; without it, or without a skeleton, the human stands still but has its joints. What was drawn on the group by hand, the swelling of the muscles, and a motion of the whole group do not go along.

## [1.15.0] – Shap3D.ai 0.22.0

### Added

- **Explore the anatomy** (a button under the skeleton, a tool and a command): the bones of every human with a skeleton are drawn as lines over the view, and the bone nearest to the cursor is named – the bones of the anatomy that move with it, in Latin and English, and the joint it turns in with its kind. While the muscles are shown they are named too, each with its side and how long it is now against its rest. A click keeps one marked, so the view can be turned around it; Esc takes the mark off. Everything follows the pose. The bones are lines, not shapes: there are no bone meshes yet. Demo `docs/demo-anatomy.js`.

## [1.14.0] – Shap3D.ai 0.22.0

### Added

- **Muscles swell under the skin**: bend an elbow and the biceps rises, bend a knee and the back of the thigh does – on every human with a skeleton, whether its muscles are shown or not. Each muscle widens by how much shorter it has become between its bones (it keeps its volume) and pushes out the skin and clothes over its belly; a stretched one flattens. More on a muscular body; how strongly is set by eye, not measured. Worked out a moment after a human was shaped, so the sliders stay as quick as before. Needs Shap3D.ai 0.22.0; older versions show humans without it. Demo `docs/demo-bulge.js`.

## [1.13.0] – Shap3D.ai 0.21.0

### Added

- **Muscles** (_Show muscles_ under the skeleton, `s3d.humanMuscles(id, on)`, `s3d.human({ …, rig: true, muscles: true })`): 47 big skeletal muscles on each side, from the temporal muscle to the long toe extensor, under a see-through skin. Each has strands from its origin to its insertion through points beside the bones, placed by their share of the way to the skin – so they follow every body shape, get thicker with the muscle slider, and bend and stretch with the skeleton. `s3d.humanMuscles` returns each one's Latin and English name, region, side, bones and length at rest. The courses are simplified; there are no forces, cross-sections or bulging yet. Shaping a human with its muscles shown takes about half as long again. Demo `docs/demo-muscles.js`.

## [1.12.0] – Shap3D.ai 0.21.0

### Added

- **IK at hands and feet** (_IK at hands and feet_ under the skeleton, `s3d.humanIk(id, on)`): a ball at each hand and foot the arm or leg reaches for, as IK chains of the Animation plugin on the human's rig – the elbows bending back and down, the knees forward, each towards a small marker. Move or key a ball to pose the limb; the balls stand beside the human, named after it ("IK hand.L <id>" …), and `s3d.humanIk` returns each one's name and place, since their keys x, y, z are where they are. `false` takes chains and balls away again. Needs Animation 1.4.0. Demo `docs/demo-ik.js`.
- MakeHuman's twist bones halfway along the upper arm, thigh and shin only turn about themselves now, so IK bends a limb at the elbow and knee.

### Fixed

- An arm's own axes lie along the bone also when it points forward – they lay in the body's plane, so a forearm's were off.
- The elbow may straighten again: MakeHuman's rest pose bends it by about 40°, and its range now counts from in line with the upper arm instead of from that bend.

## [1.11.0] – Shap3D.ai 0.21.0

### Added

- **The arms keep to their joints' range**: shoulder, elbow, forearm and wrist of a human's skeleton get the ranges of real joints, about each bone's own axes – y along the bone, x across it, z back – since the arms hang slanted in MakeHuman's rest pose. The shoulder lifts the arm 170° forward, 50° back and up to straight overhead sideways, counted from hanging straight down; the elbow bends 150° one way only; the forearm turns 85° each way; the wrist bends but does not twist. The axes follow the body's shape when it is built again; limits a bone already has stay. Needs Animation 1.3.0 for the axes (`bone.axes`) – older versions read the limits about the body's axes. Demo `docs/demo-arms.js`.

## [1.10.0] – Shap3D.ai 0.21.0

### Added

- **Lip sync** (_Speak…_ under the skeleton, `s3d.humanSpeak(id, text, { frame, rate, strength })`): a human with a skeleton speaks a text – every sound becomes a mouth shape (viseme, after Preston Blair's set: MBP, AI, E, O, U, WQ, FV, L, etc, rest) mixed from MakeHuman's face pose units, `rate` sounds a second at the scene's frame rate, keyed at every frame from `frame` on and back to rest at the end. Letters are read by simple rules, letter groups first (`sch`, `th`, `oo`, `ph` …), so it fits English and German roughly, not by phonemes. Demo `docs/demo-speak.js`.

## [1.9.1] – Shap3D.ai 0.21.0

### Fixed

- The expressions demo (`docs/demo-face.js`) looked at the top of the head: it now shows three women side by side – smiling, surprised, laughing – with the picture `docs/humans-face.png` in the README.

## [1.9.0] – Shap3D.ai 0.21.0

### Added

- **Facial expressions** (_Expression…_ under the skeleton, `s3d.humanExpression(id, expression, { strength, name, frame })`): mixed from MakeHuman's 59 face pose units – brows, lids, eyes, cheeks, nose, lips, jaw and tongue, each the turns of the face's bones. Eight of the plugin's own (smile, laugh, surprised, angry, sad, kiss, wink, neutral), an `.mhpose` from the library or its text, or the units' weights directly. Stored as a pose of the rig – face bones only, so a body pose stays – and keyed at a frame if asked; from the panel shown at frame 1 while the human has no keys yet. Demo `docs/demo-face.js`.
- `assets/face.s3dh` (4 KB) from MakeHuman's `face-poseunits.bvh` and `.json` (CC0).

## [1.8.0] – Shap3D.ai 0.21.0

### Added

- **Poses from BVH files** (_Pose from the library…_ under the skeleton, `s3d.humanPose(id, libraryId | bvhText, { name, frame, all, at })`): MakeHuman's poses and motion capture from the library put on a human's skeleton. Each one is stored as a pose of its rig – the Animation plugin applies, keys and mirrors it – and from the panel shown at frame 1 while the human has no keys yet; a script keys it at any frame, or every frame of a motion from there on (`all: true`). BVH files are read with any channel order; MakeHuman's are Z up, facing −Y, with each joint turned about the body's axes, as the skeleton's bones are. Joints the skeleton does not have (metatarsals of older files) are left out.

## [1.7.0] – Shap3D.ai 0.21.0

### Added

- **The anatomical skeleton** (`s3d.humanAnatomy(region?)`): the 206 bones of a grown-up by their Latin names (Terminologia Anatomica) and English names, region and side – skull 22, ear 6, hyoid 1, spine 26, thorax 25, shoulder girdle 4, arms 6, hands 54, pelvis 2, legs 8, feet 52 – each with the bone of the skeleton it moves with; and the joints with their kind (ball, hinge, pivot, saddle, condyloid, plane, cartilaginous, fixed) and range of motion (neutral-zero method).
- **Joints keep to their range**: hips, knees, ankles, toes, spine, neck, head and jaw of a human's skeleton get the ranges of real joints as limits – a knee only bends backwards, a hip lifts the thigh 120° forward and 20° back. Limits a bone was given by hand stay. The arms stay free for now: in MakeHuman's rest pose they hang slanted, so their joints' axes are not the body's.

## [1.6.0] – Shap3D.ai 0.21.0

### Added

- **Skeleton for animating** (_Skeleton for animating_ in the panel, `s3d.human({ …, rig: true })`, `s3d.humanRig(id, on)`): MakeHuman's default skeleton – 163 bones with fingers, toes and face – as groups inside the human, one per bone inside its parent's, written in the Animation plugin's data format, so that plugin poses, keys, mirrors and solves IK on them. The joints sit where MakeHuman has them on every body: the middles of vertices of the base mesh and its joint helpers, shaped by every slider. The body, its eyes, clothes and a proxy bend with the bones by MakeHuman's own skin weights (fitted meshes mix those of the base vertices they hang on) through the app's `display.skin` – bound again whenever a human is built, opened or undone. Shaping it again keeps the bones' keys, limits and partners. Demo `docs/demo-rig.js` with the picture `docs/humans-rig.png`.
- `assets/rig.s3dh` (220 KB) from MakeHuman's `default.mhskel` and `default_weights.mhw` (CC0); `helpers.s3dh` now also carries the joint helpers and their targets (3.3 MB instead of 1.9 MB).

### Changed

- Needs Shap3D.ai 0.21.0 or newer (`display.skin`).

## [Unreleased]

Nothing yet.

## [1.5.0] – Unreleased · needs Shap3D.ai 0.20.0

### Added

- **Topology** (panel, _Look_): a proxy from the library – a low-poly body for scenes with many people, a game model, a body with other details – takes the place of MakeHuman's base mesh. It is fitted like clothes, follows every slider, keeps the skin and wears the same clothes; its faces under clothes are left out too. _MakeHuman base mesh_ brings the original back. The community's _Very low poly_ draws 410 faces instead of 26,756.
- `s3d.humanProxy(id, libraryId | null)`, and `proxy` in `s3d.human` / `s3d.humanRebuild`.

## [1.4.0] – 2026-12-13 · needs Shap3D.ai 0.20.0

### Added

- **Clothes, hair and body parts** (panel, _Clothes, hair and body parts_): anything from the library with an `.mhclo` – clothes, shoes, hair, eyebrows, eyelashes, teeth, tongue, hats … – is put on with one choice and taken off with ✕. Each piece is fitted to the body and follows every slider; the skin under it (its `delete_verts`) is left out, so nothing pokes through and fewer faces are drawn. Layers go on in their order (`z_depth`), their edges stay soft and draw no lines; see-through parts of hair cards are cut out (Shap3D.ai 0.20.0).
- Pictures whose name the material gives but the download does not have (the community's site renames uploads) are found among the asset's other pictures.
- `s3d.humanWear(id, [libraryId, …])`, and `clothes` in `s3d.human` / `s3d.humanRebuild`.
- `tools/convert.mjs`: all helper meshes but the tights in `assets/helpers.s3dh` (now 2 MB, with the skirt); the tights – a copy of the body most clothes hang on – hang on the body's nearest triangles in `assets/map.s3dh` (format 2), instead of 6.6 MB of targets.

## [1.3.0] – 2026-12-13 · needs Shap3D.ai 0.19.0

### Added

- **Eyes**: every human has MakeHuman's eyes, fitted into its head – they follow every slider. Their clear cornea is left out (it is see-through in the picture), which also keeps them light.
- **Look** in the panel: **Skin** – the colour of the origins, or a skin from the library (an `.mhmat` with its pictures and normal map, laid on by the body's texture coordinates); **Eyes** – brown, blue, green, grey, hazel, amber or dark brown (MakeHuman's eye, its iris coloured), or eyes from the library; **Make-up** – pictures from the library laid over the skin, each with its strength. One undo step each; humans with the same look share its material.
- **Texture coordinates** of the body and the eyes from MakeHuman's meshes, so skins from the community fit.
- `.mhmat` materials read (colour, opacity, shininess, diffuse and normal map).
- `s3d.humanLook(id, { skin, eyes, makeup })`, and `look` in `s3d.human` / `s3d.humanRebuild`.
- `tools/convert.mjs` also writes `assets/helpers.s3dh` (the helper meshes eyes, eyelashes, teeth, tongue and hair are fitted to, 0.4 MB), `assets/map.s3dh` (MakeHuman's vertex numbers and the body's texture coordinates, 0.25 MB) and copies MakeHuman's high-poly eye with its brown material to `assets/eyes/`.

## [1.2.0] – 2026-12-13 · needs Shap3D.ai 0.18.0

### Added

- **Library** (second tab of the panel): **Search online** reads MakeHuman's community index (about 3,400 assets) and searches it by title, category, author and description, by kind – clothes, hair, eyebrows, eyelashes, eyes, teeth, tongue, skins, materials, targets, poses, expressions, proxies, rigs, models – with their pictures, licence and author. **Download** keeps an asset with all its files in the browser (IndexedDB) – usable offline from then on. Nothing is fetched without a click; the files come through the app's local service, as MakeHuman's servers send no CORS headers.
- **Load zip… / Load folder…**: asset packs, a MakeHuman installation's `data` folder or own work come into the library – one asset per main file (`.mhclo`, `.mhmat`, `.target`, `.proxy`, `.mhskel`, `.bvh`, `.mhpose`, `.mhm`) with the mesh, material and pictures it names; licence, author and name from its own lines. More than 200 MB asks first.
- **My library**: the kept assets with picture, kind, licence and author; a model (`.mhm`) becomes a human with one click; ✕ removes an asset (files another asset shares stay).
- `s3d.humanLibrary(kind?)` lists the kept assets for scripts.

Clothes, skins and the other assets are put on the human in the next steps.

## [1.1.0] – 2026-12-12 · Shap3D.ai 0.17.1

### Added

- **Detail sliders** under _Details_: all 313 of MakeHuman's – face (head, forehead, brows, eyes, nose, mouth, ears, chin, cheeks, neck), torso, hips, stomach, arms, hands, legs and feet, breast and genitals, body measures, body shapes and asymmetry – by tab and group. A dot marks a group with changes; a double click sets a slider back; _Reset details_ all of them.
- **Symmetric** (on by default): a slider on one side moves its mirror on the other side too.
- **.mhm files**: _Open .mhm…_ makes a human from a MakeHuman file (its body – name, macros and sliders), _Save .mhm_ writes the selected one for MakeHuman and MPFB.
- `s3d.human({ …, modifiers })`, `s3d.humanMhm(text)` and `s3d.humanToMhm(id)` for scripts.
- `assets/details.s3dh` (1.3 MB) with the 809 targets of the detail sliders, `src/sliders.json` with their list – both from `tools/convert.mjs`.

## [1.0.0] – 2026-12-12 · Shap3D.ai 0.17.1

### Added

- **Humans** (_Plugins › Humans…_): a whole person in one click from MakeHuman's base mesh and macro targets (CC0) – **Add human** and **Random human**.
- **Sliders** for the selected human: gender, age in years, muscle, weight, height, proportions and the shares of three origins; let go, the human is shaped again as one undo step. A skin colour follows the origins.
- `s3d.human(values, { at, name })` and `s3d.humanRebuild(instanceId, values)` for scripts.
- `tools/convert.mjs` packs MakeHuman's base mesh and its 348 macro targets into `assets/makehuman.s3dh`.
