# Humans for Shap3D.ai

A whole person in one click – built from MakeHuman's base mesh and its macro targets, both CC0. Gender, age, muscle, weight, height, proportions and origin sit on sliders; a slider let go shapes the person again, as one undo step. A rebuild of [MPFB](https://extensions.blender.org/add-ons/mpfb/) (MakeHuman for Blender), step 1: written from MakeHuman's documented file formats, without its code.

![Humans: four people of different gender, age, build and origin side by side; the panel with the sliders of the selected one](docs/humans.png)

## Use

_Plugins › Humans…_

- **Add human** places the average person at the origin, **Random human** a random grown-up – or, with a human selected, shapes that one at random.
- **Select** a human: the panel shows its sliders – gender (0 % female … 100 % male), age in years (1 … 90), muscle, weight, height, proportions – and the shares of its origins, which always add up to 100 %.
- **Details**: all 313 of MakeHuman's detail sliders – face, torso, arms and legs, breast and genitals, measures, body shapes and asymmetry – by tab and group. **Symmetric** moves a slider's mirror on the other side too; a double click sets a slider back.
- **Shapes from the library**: each target (`.target`) in the library – the animal packs Animal 01–04, ears, noses … – gets a slider of its own under the details (`s3d.humanTarget(id, libraryId, amount)`).
- **.mhm**: _Open .mhm…_ makes a human from a MakeHuman file, _Save .mhm_ writes the selected one (its body; clothes, skin and eyes follow with later steps).
- Every human is a group standing on the ground, facing −y (front view); its values stay with it, so it can be shaped again later.

## Topology

A proxy from the library takes the place of MakeHuman's base mesh – a low-poly body for scenes with many people (the community's _Very low poly_: 410 faces instead of 26,756), a game model, other details. It follows every slider, keeps the skin and wears the same clothes. `s3d.humanProxy(id, libraryId | null)` does it from scripts.

## Skeleton

**Skeleton for animating** (or `s3d.human({ …, rig: true })`, `s3d.humanRig(id, on)`) gives the human MakeHuman's default skeleton: 163 bones with fingers, toes and face, each a group inside its parent's, in the [Animation plugin](../animation)'s format – pose, key, mirror and IK with it. The joints follow every slider; the body, eyes, clothes and a proxy bend with the bones by MakeHuman's own skin weights, only in the view. Shaping the human again keeps the keys on its bones. Hips, knees, ankles, toes, spine, neck, head and jaw keep to the range of motion of real joints – a knee only bends backwards.

**Poses** come from the library: MakeHuman's poses and motion capture as `.bvh` files, chosen under the skeleton or put on with `s3d.humanPose(id, libraryId | bvhText, { name, frame, all })` – stored as a pose of the rig, and keyed at a frame or as a whole motion.

**Facial expressions** are mixed from MakeHuman's 59 face pose units: smile, laugh, surprised, angry, sad, kiss, wink and neutral of the plugin's own, `.mhpose` expressions from the library, or the units directly – `s3d.humanExpression(id, 'smile', { strength, frame })`.

![Three women with a skeleton side by side: one smiles, one is surprised with her mouth open, one laughs](docs/humans-face.png)

**Lip sync**: `s3d.humanSpeak(id, 'Hello, how are you?', { frame: 1 })` keys the mouth shapes of a text at every frame – or type it under _Speak…_ in the panel.

![Three people saying the same sentence a little apart: one mouth at "you", one at "are", one at "how"](docs/humans-speak.png)

`s3d.humanAnatomy(region?)` lists the anatomical skeleton: the 206 bones of a grown-up by their Latin names (Terminologia Anatomica) with the skeleton bone each moves with, and the joints with their kind and range of motion. Legs, spine, neck, head, jaw and arms of a skeleton keep to those ranges – the arms about each bone's own axes, as they hang slanted.

![A man with a skeleton: his right arm stopped straight up where more was asked, the left arm reaching forward with the elbow bent](docs/humans-arms.png)

**IK at hands and feet**: `s3d.humanIk(id)` puts a ball at each hand and foot that the limb reaches for – move or key the balls, and the arms and legs follow, bending at the elbows and knees only.

![A woman with a skeleton: her left hand reaching up to an orange ball in front of her chest, the right knee lifted to a ball by her foot, small grey markers the elbows and knees bend towards](docs/humans-ik.png)

**Muscles**: `s3d.humanMuscles(id)` draws 47 big muscles of each side under a see-through skin – strands from origin to insertion that follow the body's shape and bend with the skeleton – and lists them with their names, bones and lengths. Simplified courses, no forces.

![Two people with a see-through skin and red muscles: one from the front with an arm and a knee bent, one from behind](docs/humans-muscles.png)

Shown or not, the muscles **swell under the skin** as the joints bend – a biceps rises when the elbow does, more on a muscular body.

![A strong man with one arm raised and its elbow bent, the biceps swollen, the other arm hanging](docs/humans-bulge.png)

**Explore the anatomy** names what the cursor points at: the bones with their joints, and the muscles – while they are shown – with how much they have shortened. A click keeps one marked.

![A man with his muscles and the lines of his bones shown, one fist lifted: his deltoid is marked yellow and named, with its length](docs/humans-anatomy.png)

## For game engines

**Save .glb** (or `s3d.humanGlb(id)`) writes the human for Unity, Unreal, Godot and Blender: body, eyes and clothes with their pictures, the skeleton with its skin weights, and its motion in the scene's range with IK, expressions and lip sync worked out, a key per frame. It needs the Animation plugin (1.5.0) for the motion. Apple's 52 ARKit face shapes go along as morph targets, so face tracking and Live Link Face can drive the face.

**Save .fbx** (or `s3d.humanFbx(id)`) writes the same as a binary FBX 7.4 file, in centimetres with y up and the pictures inside. FBX cannot say that a picture has holes: switch on cut-out (alpha clip, masked) in the engine's material for hair and clothes that need it.

![A woman with MakeHuman's skeleton waving: her left arm raised, the bones drawn over the body, the timeline with the keyed poses](docs/humans-rig.png)

## Clothes, hair and body parts

Anything from the library with an `.mhclo` – clothes, shoes, hair, eyebrows, eyelashes, teeth, hats … – is put on with one choice and taken off with ✕. It is fitted to the body and follows every slider; the skin it covers is left out. See-through parts of hair cards are cut out.

**Hair** also grows without a download: choose a style – buzz cut, short, bob, long, curly or ponytail –, a colour, length, curls, volume and a fringe, or use `s3d.humanHair(id, { style: 'long', colour: '#6a4126', length: 0.5 })`; `null` takes it off. It follows the sliders and turns with the head.

![Five people with buzz cut, short hair, a bob, long hair and curls, each in another colour](docs/humans-hair.png)

**Beard and eyebrows** grow the same way: stubble, moustache, goatee or full beard with its length, and eyebrows from thin to bushy, in the hair's colour – `s3d.humanHair(id, { beard: 'full', beardLength: 0.04, brows: 0.6 })`, also on a bald head. They follow the jaw and facial expressions.

**Swinging**: with a skeleton and the Animation plugin, _Let it swing_ or `s3d.humanHairSwing(id, { softness: 0.6 })` works out how ponytail, long hair and a long beard follow the motion and keys it on bones of their own, so it goes into the .glb and .fbx too. Do it again after changing the motion.

![Three people turning their heads, ponytail, long hair and beard swinging behind](docs/humans-swing.png)

![Stubble, a moustache, a ponytail, a goatee and a long grey full beard](docs/humans-beard.png)

## Look

- **Skin**: the colour of the origins, or a skin from the library – its pictures lie on by the body's texture coordinates, its normal map gives the pores.
- **Skin** has lips, red cheeks and knuckles and lighter palms without a download; on the app's quality levels _High_ and _Ultra_ (_Display_ panel) light goes into it and it has pores:

![Three faces of different origins close up in the finest quality](docs/humans-skin.png)

- **Eyes**: MakeHuman's eyes, fitted into the head and following every slider; brown, blue, green, grey, hazel, amber or dark brown, or eyes from the library.
- **Teeth, gums and tongue**: 32 teeth and a tongue in the mouth of every human. They follow every slider, the jaw and the tongue's bones, so they show in smiles, in lip sync and in the .glb and .fbx. Teeth or a tongue from the library take their place.
- **Make-up**: pictures from the library laid over the skin, each with its strength.

## Library

The panel's second tab. **Search online** reads MakeHuman's community index – about 3,400 clothes, hair, skins, eyes, targets, poses, proxies, rigs and models, each with its picture, licence (CC0 or CC-BY) and author – and **Download** keeps one with all its files in the browser, offline from then on. **Load zip…** and **Load folder…** take asset packs, the `data` folder of a MakeHuman installation or own files in MakeHuman's formats. A model (`.mhm`) from the library becomes a human with one click; clothes, skins and the rest are put on in the next steps.

Online search needs the app's local service (`npm run dev` or `npm run preview`): MakeHuman's servers send no CORS headers, so the files come through it – it lets only those servers through. Nothing is fetched without a click. CC-BY assets want their author named wherever they are used.

## Scripts

```js
const man = s3d.human({ gender: 1, years: 40, muscle: 0.7, height: 0.8 }, { at: [0, 0, 0] });
const child = s3d.human({ gender: 0, years: 8 }, { at: [1, 0, 0] });
s3d.humanRebuild(man.inst.id, { weight: 0.8, modifiers: { 'nose/nose-hump-decr|incr': 0.6 } });
const copy = s3d.humanMhm(s3d.humanToMhm(man.inst.id), { at: [2, 0, 0] });
for (const asset of s3d.humanLibrary('hair')) console.log(asset.title, asset.license, asset.author);
s3d.humanLook(man.inst.id, { eyes: 'blue', skin: s3d.humanLibrary('skin')[0]?.id });
s3d.humanWear(
  man.inst.id,
  s3d
    .humanLibrary('hair')
    .slice(0, 1)
    .map((asset) => asset.id),
);
```

Each value is 0 … 1, 0.5 the average; `years` stands for `age`. The origins `african`, `asian` and `caucasian` are shares. `modifiers` holds detail sliders by MakeHuman's names (as in `src/sliders.json`): −1 … 1 for a pair like `nose/nose-hump-decr|incr`, 0 … 1 for a single one.

## The data

`assets/makehuman.s3dh` holds MakeHuman's base mesh (hm08, its 13,380 body vertices) and all 348 macro targets – the
universal ones and those for origin, height and proportions – in metres, packed small (about 14 MB); `assets/details.s3dh`
the 809 targets of the detail sliders (1.3 MB), `src/sliders.json` their list. They are made by
`tools/convert.mjs` from a checkout of [makehumancommunity/makehuman](https://github.com/makehumancommunity/makehuman)
(see the comment at its top). Both are CC0 – see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Build

```bash
cd plugins/humans
npm run build
```

Then _Plugins › Load plugin folder…_ and pick `plugins/humans/dist`.

## Next steps

The anatomy's meshes and the other muscles with their forces – see
the plan in the repository.
