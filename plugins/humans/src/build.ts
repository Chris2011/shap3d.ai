// Building humans: s3d.human() makes one from the macro values and the detail sliders, s3d.humanRebuild() – the script
// the panel runs when a slider moves – shapes it again in the same group. Both run inside a script, so a change is one
// undo step. The values live on the group's definition (plugin data), like the terrain's grid. s3d.humanMhm() and
// s3d.humanToMhm() read and write MakeHuman's .mhm files, s3d.humanLook() sets skin, eyes and make-up, s3d.humanWear()
// what it wears.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, Pt, ScriptApi } from '../../../src/scripting/api';
import { lift, lowestOf, readHumanData, readHumanMap, shapeVertices, unpack, type HumanData, type HumanMap } from './data';
import { detailWeights, fromMhm, keepModifiers, toMhm, type Modifiers } from './details';
import { ageOf, targetWeights, valuesOf, type HumanValues } from './macro';
import { EYE_COLOURS, eyeName, lookReady, madeMaterial, prepareLook, skinName, useSkinMesh, type Look } from './look';
import { coveredFaces, fitProxy, parseMhclo, parseObjMesh, type Mhclo, type ObjMesh } from './proxy';
import { hairChains, type HairJoint } from './hairRig';
import { growHair, headOf, hairMaterial, keepHair, type Hair } from './hair';
import { shapeMuscles } from './muscles';
import { makeMouth, mouthRefs, placeMouth } from './mouth';
import { jointsOf } from './rig';
import SLIDERS from './sliders.json';
import { garmentOf, garmentReady, prepareGarment, prepareTopology, proxies, topologyOf, wearable } from './wear';
import { libraryState, storedText } from './library';
import { LIBRARY_PREFIX, isLibraryModifier, parseTarget, targetOn } from './libraryTargets';
import { pluginContext, t } from './runtime';
import { buildBones, keptBones, markRig, rigNow, type BoneAnimation } from './skeleton';

const libraryStoredIds = () => libraryState().stored.map((entry) => entry.id);

export interface HumanStore {
  values: HumanValues;
  /** the detail sliders that are not at their default */
  modifiers?: Modifiers;
  /** skin, eyes and make-up */
  look?: Look;
  /** what it wears – clothes, hair, eyebrows, eyelashes … (library ids) */
  clothes?: string[];
  /** hair of the plugin's own, grown from its settings */
  hair?: Hair;
  /** another topology for the body – a proxy from the library (its id); missing: MakeHuman's base mesh */
  proxy?: string;
  /** a skeleton for the Animation plugin: a group per bone, the body bending with them */
  rig?: boolean;
  /** the muscles drawn under a see-through skin (only with a skeleton) */
  muscles?: boolean;
}

/** every detail slider by tab and group, as MakeHuman lists them (src/sliders.json, made by tools/convert.mjs) */
export const TABS = SLIDERS as { tab: string; groups: { group: string; sliders: { mod: string; label: string }[] }[] }[];
export const KNOWN = new Set(TABS.flatMap(({ groups }) => groups.flatMap(({ sliders }) => sliders.map(({ mod }) => mod))));

/** the human's values, if the instance is one */
export const humanOf = (instance: Instance) => pluginContext().data.get<HumanStore>(instance.definition);

// ---------------------------------------------------------------- the body data, read once
interface BodyData {
  body: HumanData;
  /** the helper meshes clothes, eyes and body parts are fitted to */
  helpers: HumanData;
  map: HumanMap;
  /** the eye mesh – its clear cornea left out: the picture is see-through there, and drawn opaque it would hide the eye */
  eyes: { mhclo: Mhclo; mesh: ObjMesh };
}

/** the faces of a mesh whose picture is not see-through at their middle */
const opaqueFaces = async (mesh: ObjMesh, picture: Blob) => {
  const bitmap = await createImageBitmap(picture);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const { data: pixels, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const keep = mesh.faces.map((_, face) => {
    const uv = mesh.faceUvs[face];
    if (!uv) {
      return true;
    }
    let u = 0,
      v = 0;
    for (let k = 0; k < uv.length; k += 2) {
      u += uv[k];
      v += uv[k + 1];
    }
    const corners = uv.length / 2;
    const x = Math.min(width - 1, Math.max(0, Math.floor((u / corners) * width)));
    const y = Math.min(height - 1, Math.max(0, Math.floor((1 - v / corners) * height)));
    return pixels[(y * width + x) * 4 + 3] > 127;
  });
  return { ...mesh, faces: mesh.faces.filter((_, face) => keep[face]), faceUvs: mesh.faceUvs.filter((_, face) => keep[face]) };
};
let data: BodyData | null = null;
let failed: Error | null = null;
let loading: Promise<BodyData> | null = null;
/** starts reading the body data (some MB, unpacked in the browser) – the same promise every time */
export const loadHumanData = () =>
  (loading ??= (async () => {
    const files = [
      'makehuman.s3dh',
      'details.s3dh',
      'helpers.s3dh',
      'map.s3dh',
      'eyes/high-poly.mhclo',
      'eyes/high-poly.obj',
      'eyes/brown_eye.png',
    ];
    const [body, details, helpers, map, mhclo, obj, eyePicture] = files.map((file) => pluginContext().assets.blob(file));
    if (!body || !details || !helpers || !map || !mhclo || !obj || !eyePicture) {
      throw new Error(t('humans.errors.noData'));
    }
    const read = readHumanData(await unpack(body));
    // the detail file carries targets only
    for (const [name, target] of readHumanData(await unpack(details)).targets) {
      read.targets.set(name, target);
    }
    const ready: BodyData = {
      body: read,
      helpers: readHumanData(await unpack(helpers)),
      map: readHumanMap(await unpack(map)),
      eyes: { mhclo: parseMhclo(await mhclo.text()), mesh: await opaqueFaces(parseObjMesh(await obj.text()), eyePicture) },
    };
    useSkinMesh({ positions: ready.body.positions, triangles: ready.body.triangles, uvs: ready.map.uvs });
    // the brown eyes everyone starts with
    await prepareLook({}, '#000000');
    return (data = ready);
  })().catch((error: Error) => {
    failed = error;
    throw error;
  }));
export const humanDataReady = () => !!data;

/** the data – or, while it is read, an error a script waits on (retryAfter) and runs again */
const dataNow = () => {
  if (data) {
    return data;
  }
  if (failed) {
    throw failed;
  }
  const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
  error.retryAfter = loadHumanData();
  throw error;
};

// ---------------------------------------------------------------- skin and mesh
const SKINS = { african: [0x5c, 0x3a, 0x2a], asian: [0xd8, 0xaa, 0x84], caucasian: [0xec, 0xc4, 0xab] } as const;
/** a skin colour from the origins */
export const skinOf = (values: HumanValues) => {
  const channel = (k: number) =>
    Math.round(SKINS.african[k] * values.african + SKINS.asian[k] * values.asian + SKINS.caucasian[k] * values.caucasian);
  return '#' + [0, 1, 2].map((k) => channel(k).toString(16).padStart(2, '0')).join('');
};

/** a material of the look into the model (made ahead by prepareLook) – the plain colour when it has no pictures */
const materialOf = (api: ScriptApi, name: string, colour: string) => {
  const { model } = api.editor;
  const made = madeMaterial(name);
  const there = model.materials.find((material) => material.name === name);
  if (!there) {
    model.materials.push(made ?? { name, color: colour, opacity: 1 });
  } else if (made?.image && !there.image) {
    // a skin from before it had a picture
    Object.assign(there, made);
  } else if (made?.wet && there.wet === undefined) {
    // eyes from before they were wet
    there.wet = made.wet;
  }
  return name;
};

/** a look's pictures must be mixed before the build – a script waits for them (retryAfter) and runs again */
const lookNow = (look: Look, colour: string) => {
  if (!lookReady(look, colour)) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = prepareLook(look, colour);
    throw error;
  }
};

/** what it wears must be read before the build – a script waits for it (retryAfter) and runs again */
const clothesNow = (clothes: string[]) => {
  const missing = clothes.filter((id) => !garmentReady(id));
  if (missing.length) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = Promise.all(missing.map(prepareGarment));
    throw error;
  }
};

/** a proxy must be read before the build – a script waits for it (retryAfter) and runs again */
const proxyNow = (proxy: string | undefined) => {
  if (proxy && !topologyOf(proxy)) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = prepareTopology(proxy);
    throw error;
  }
};
/** the library's targets – the animal packs and others: a slider each, modifier "library/<id>" */
export const targetsInLibrary = () => libraryState().stored.filter((entry) => entry.kind === 'target');
/** the detail sliders and the library's targets */
const knownNow = () => new Set([...KNOWN, ...targetsInLibrary().map((entry) => LIBRARY_PREFIX + entry.id)]);

/** the library targets read into the body data, by modifier */
const readTargets = new Set<string>();
/** reads a library target (modifier "library/<id>") into the body data – its offsets on the body and on the helpers */
export const prepareLibraryTarget = async (mod: string) => {
  if (readTargets.has(mod)) {
    return;
  }
  const ready = await loadHumanData();
  const entry = libraryState().stored.find((other) => LIBRARY_PREFIX + other.id === mod);
  if (!entry) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  const path = Object.entries(entry.files).find(([name]) => name.toLowerCase().endsWith('.target'))?.[1];
  const text = path && (await storedText(path));
  if (!text) {
    throw new Error(t('humans.errors.noTarget', { title: entry.title }));
  }
  const offsets = parseTarget(text);
  ready.body.targets.set(mod, targetOn(offsets, ready.map.body));
  ready.helpers.targets.set(mod, targetOn(offsets, ready.map.helpers));
  readTargets.add(mod);
};
/** the library targets must be read before the build – a script waits for them (retryAfter) and runs again */
const libraryTargetsNow = (modifiers: Modifiers) => {
  const known = knownNow();
  // one taken out of the library since shapes nothing any more
  const missing = Object.keys(modifiers).filter((mod) => isLibraryModifier(mod) && known.has(mod) && !readTargets.has(mod));
  if (missing.length) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = Promise.all(missing.map(prepareLibraryTarget));
    throw error;
  }
};

/** a proxy as given – only one the library has */
const keepProxy = (given: string | null | undefined) => (given && proxies().some((entry) => entry.id === given) ? given : undefined);

/** a mesh built into `entities` with its edges soft, and hidden at its rim – clothes and hair cards draw no lines */
const buildQuiet = (entities: Entities, build: () => void) => {
  const before = new Set(entities.edges.keys());
  build();
  for (const edge of entities.edges.values()) {
    if (!before.has(edge.id)) {
      edge.soft = true;
      edge.hidden = entities.facesOfEdge(edge.id).length < 2 || undefined;
    }
  }
};

type Vec3 = [number, number, number];

/** one mesh of the human, and for each of its vertices the base vertices it hangs on with their shares (skin weights) */
export interface BodyPiece {
  vertices: Vec3[];
  faces: number[][];
  faceUvs: (number[] | null)[];
  /** the material of every face */
  material: string;
  smooth: number;
  /** clothes and hair draw no lines */
  quiet?: boolean;
  refs: (index: number) => [number, number][];
  /** muscles and swinging hair hang on bones directly, by name – what is missing to 1 on the base vertices */
  bones?: (index: number) => [string, number][];
}

/** a fitted mesh's vertex hangs on up to three base vertices */
const fittedRefs = (mhclo: Mhclo) => (index: number) => {
  const { v, w } = mhclo.refs[index] ?? { v: [], w: [] };
  return v.map((vertex, k): [number, number] => [vertex, w[k] ?? 0]).filter(([, share]) => share);
};

// i18n-ignore-start – material names
const SEE_THROUGH = { name: 'Skin, see-through', color: '#e8c4ab', opacity: 0.2 };
const MUSCLE = { name: 'Muscle', color: '#a5342c', opacity: 1 };
// wet like the eyes (core 0.30.0)
const TEETH = { name: 'Teeth', color: '#ece3d0', opacity: 1, roughness: 0.35, wet: 0.5 };
const MOUTH = { name: 'Tongue and gums', color: '#b4585a', opacity: 1, roughness: 0.5, wet: 0.5 };
// i18n-ignore-end

const hairName = ({ colour }: Hair) => `${t('humans.hair.name')} ${colour}`;

/** teeth, gums and tongue on the unshaped body, made once */
let mouth: ReturnType<typeof makeMouth> | null = null;
const mouthNow = ({ helpers, map }: BodyData) => {
  if (!mouth) {
    const slots = new Map(Array.from(map.helpers, (old, k) => [old, k]));
    mouth = makeMouth((index) => {
      const from = slots.get(index)! * 3;
      return [helpers.positions[from], helpers.positions[from + 1], helpers.positions[from + 2]];
    });
  }
  return mouth;
};

/** the muscles of the last shaped body – binding the skin asks for the same ones again right after the build */
let lastMuscles: { key: string; made: ReturnType<typeof shapeMuscles> } | null = null;
const musclesOf = (
  values: HumanValues,
  modifiers: Modifiers,
  vertices: Vec3[],
  triangles: ArrayLike<number>,
  positionOf: (index: number) => Vec3 | undefined,
) => {
  const key = JSON.stringify([values, modifiers]);
  if (lastMuscles?.key !== key) {
    const bones = new Map(
      jointsOf(rigNow(), positionOf).flatMap(({ name, head, tail }) => (head && tail ? [[name, { head, tail }] as const] : [])),
    );
    const height = vertices.reduce((top, vertex) => Math.max(top, vertex[2]), 0);
    lastMuscles = { key, made: shapeMuscles({ vertices, triangles, bones, height, strength: values.muscle }) };
  }
  return lastMuscles.made;
};

/**
 * The shaped body, its eyes and what it wears as meshes – the body's faces under clothes left out – and every base
 * vertex where it is now (MakeHuman's numbers: the body's, the helpers', the tights'), for joints and what is fitted
 */
export const bodyPieces = (
  values: HumanValues,
  modifiers: Modifiers,
  look: Look,
  clothes: string[] = [],
  proxy?: string,
  muscles?: boolean,
  hair?: Hair,
) => {
  const { body, helpers, map, eyes } = dataNow();
  libraryTargetsNow(modifiers);
  clothesNow(clothes);
  proxyNow(proxy);
  const garments = clothes.map((id) => garmentOf(id)!).sort((a, b) => a.mhclo.zDepth - b.mhclo.zDepth);
  const covered = new Set(garments.flatMap((garment) => garment.mhclo.deleteVerts));
  const colour = skinOf(values);
  const skin = muscles ? SEE_THROUGH.name : skinName(look, colour);
  const weights = { ...targetWeights(values), ...detailWeights(modifiers, values) };
  const positions = shapeVertices(body, weights);
  const helperPositions = shapeVertices(helpers, weights);
  // the feet on z = 0, the helpers lifted with the body
  const by = -lowestOf(positions);
  lift(positions, by);
  lift(helperPositions, by);
  const vertices: Vec3[] = [];
  for (let k = 0; k < positions.length; k += 3) {
    vertices.push([positions[k], positions[k + 1], positions[k + 2]]);
  }
  // every base vertex by MakeHuman's number – the body's, the helpers' and the tights' – for what is fitted to them
  const where = new Map<number, Vec3>();
  map.body.forEach((old, k) => where.set(old, vertices[k]));
  map.helpers.forEach((old, k) => where.set(old, [helperPositions[k * 3], helperPositions[k * 3 + 1], helperPositions[k * 3 + 2]]));
  // the tights hang on the body's triangles
  for (const { index, corners, weights: shares, offset } of map.tights) {
    const point: Vec3 = [offset[0], offset[1], offset[2]];
    corners.forEach((corner, k) => {
      point[0] += vertices[corner][0] * shares[k];
      point[1] += vertices[corner][1] * shares[k];
      point[2] += vertices[corner][2] * shares[k];
    });
    where.set(index, point);
  }
  const positionOf = (index: number) => where.get(index);
  const pieces: BodyPiece[] = [];
  const topology = proxy ? topologyOf(proxy) : undefined;
  if (topology) {
    // another topology instead of the base mesh's faces: fitted like clothes, in the skin, by its own UVs
    const gone = coveredFaces(topology.mhclo, topology.mesh.faces, covered);
    const kept = topology.mesh.faces.map((_, index) => index).filter((index) => !gone.has(index));
    pieces.push({
      vertices: fitProxy(topology.mhclo, positionOf),
      faces: kept.map((index) => topology.mesh.faces[index]),
      faceUvs: kept.map((index) => topology.mesh.faceUvs[index]),
      material: skin,
      smooth: 60,
      refs: fittedRefs(topology.mhclo),
    });
  } else {
    const faces: number[][] = [];
    const faceUvs: (number[] | null)[] = [];
    for (let k = 0; k < body.triangles.length; k += 3) {
      const triangle = [body.triangles[k], body.triangles[k + 1], body.triangles[k + 2]];
      // under clothes that cover it, the skin would poke through
      if (covered.size && triangle.some((vertex) => covered.has(map.body[vertex]))) {
        continue;
      }
      faces.push(triangle);
      faceUvs.push(Array.from(map.uvs.subarray(k * 2, k * 2 + 6)));
    }
    pieces.push({ vertices, faces, faceUvs, material: skin, smooth: 60, refs: (index) => [[map.body[index], 1]] });
  }
  pieces.push({
    vertices: fitProxy(eyes.mhclo, positionOf),
    faces: eyes.mesh.faces,
    faceUvs: eyes.mesh.faceUvs,
    material: eyeName(look),
    smooth: 60,
    refs: fittedRefs(eyes.mhclo),
  });
  // teeth and tongue – unless it wears some from the library
  const { teeth, gums, tongue } = mouthNow(dataNow());
  const worn = new Set(clothes.map((id) => libraryState().stored.find((entry) => entry.id === id)?.kind));
  for (const [kind, mesh, material] of [
    ['teeth', teeth, TEETH],
    ['teeth', gums, MOUTH],
    ['tongue', tongue, MOUTH],
  ] as const) {
    if (!worn.has(kind)) {
      pieces.push({
        vertices: placeMouth(mesh, positionOf),
        faces: mesh.faces,
        faceUvs: mesh.faces.map(() => null),
        material: material.name,
        smooth: 60,
        quiet: true,
        refs: mouthRefs(mesh),
      });
    }
  }
  // what it wears, fitted the same way, the lower layers first
  for (const garment of garments) {
    pieces.push({
      vertices: fitProxy(garment.mhclo, positionOf),
      faces: garment.mesh.faces,
      faceUvs: garment.mesh.faceUvs,
      material: garment.material.name,
      smooth: 180,
      quiet: true,
      refs: fittedRefs(garment.mhclo),
    });
  }
  let hairJoints: HairJoint[] = [];
  if (hair) {
    const { refs, hangs, ...mesh } = growHair(hair, body.positions, body.triangles, vertices);
    const chains = hairChains({ vertices: mesh.vertices, hangs }, headOf(body.positions, vertices));
    hairJoints = chains.joints;
    pieces.push({
      ...mesh,
      material: hairName(hair),
      smooth: 180,
      quiet: true,
      refs: (index) => refs[index].map(([vertex, share]) => [map.body[vertex], share]),
      bones: (index) => chains.weights.get(index) ?? [],
    });
  }
  if (muscles) {
    const made = musclesOf(values, modifiers, vertices, body.triangles, positionOf);
    pieces.push({
      vertices: made.vertices,
      faces: made.faces,
      faceUvs: made.faces.map(() => null),
      material: MUSCLE.name,
      smooth: 180,
      quiet: true,
      refs: () => [],
      bones: (index) => made.weights[index],
    });
  }
  return {
    pieces,
    positionOf,
    garments,
    colour,
    hairJoints,
    muscles: () => musclesOf(values, modifiers, vertices, body.triangles, positionOf),
  };
};

/**
 * The shaped body, its eyes and what it wears into `entities`, smooth – the body's pictures lie on by its UVs – and,
 * with `rig`, its skeleton: a group per bone, inside its parent's, keeping the keys `keep` has by bone name
 */
const buildBody = (
  api: ScriptApi,
  entities: Entities,
  values: HumanValues,
  modifiers: Modifiers,
  look: Look,
  clothes: string[] = [],
  proxy?: string,
  rig?: { keep: Map<string, BoneAnimation> },
  muscles?: boolean,
  hair?: Hair,
) => {
  const { pieces, positionOf, garments, colour, hairJoints } = bodyPieces(values, modifiers, look, clothes, proxy, muscles, hair);
  lookNow(look, colour);
  if (rig) {
    rigNow();
  }
  const context = pluginContext();
  for (const material of [TEETH, MOUTH, ...(muscles ? [SEE_THROUGH, MUSCLE] : [])]) {
    if (!api.editor.model.material(material.name)) {
      api.editor.model.materials.push({ ...material });
    }
  }
  if (!muscles) {
    materialOf(api, skinName(look, colour), colour);
  }
  materialOf(api, eyeName(look), '#ffffff');
  if (hair) {
    const { materials } = api.editor.model;
    const there = materials.find((material) => material.name === hairName(hair));
    if (!there) {
      materials.push(hairMaterial(hair.colour, hairName(hair)));
    } else if (!there.hair) {
      // hair from before it had single hairs and shone
      Object.assign(there, hairMaterial(hair.colour, hairName(hair)));
    }
  }
  for (const garment of garments) {
    if (!api.editor.model.material(garment.material.name)) {
      api.editor.model.materials.push(garment.material);
    }
  }
  for (const piece of pieces) {
    const mesh = {
      vertices: piece.vertices,
      faces: piece.faces,
      faceMaterials: piece.faces.map(() => piece.material),
      faceUvs: piece.faceUvs,
    };
    const build = () => context.meshes.build(entities, mesh, { smooth: piece.smooth });
    if (piece.quiet) {
      buildQuiet(entities, build);
    } else {
      build();
    }
  }
  if (rig) {
    buildBones(api, positionOf, rig.keep, hairJoints);
  }
};

/** values given to a script: 0…1 each, or `years` for the age; `modifiers` the detail sliders by name */
type GivenValues = Partial<Record<keyof HumanValues, number>> & {
  years?: number;
  modifiers?: Record<string, number>;
  look?: Look;
  clothes?: string[];
  hair?: Partial<Hair> | null;
  proxy?: string | null;
  rig?: boolean;
  muscles?: boolean;
};

/** clothes as given – only what the library has and can be worn, each once */
export const keepGarments = (given: string[] | undefined) => keepClothes(given);
const keepClothes = (given: string[] | undefined) => {
  const known = new Set(wearable().map((entry) => entry.id));
  return [...new Set((Array.isArray(given) ? given : []).filter((id) => known.has(id)))];
};

/** a look as given – library ids that are not kept and unknown eye colours left out */
const keepLook = (given: Look | undefined): Look => {
  const stored = new Set(libraryStoredIds());
  const look: Look = {};
  if (given?.skin && stored.has(given.skin)) {
    look.skin = given.skin;
  }
  if (given?.eyes && (given.eyes in EYE_COLOURS || stored.has(given.eyes)) && given.eyes !== 'brown') {
    look.eyes = given.eyes;
  }
  const makeup = (given?.makeup ?? [])
    .filter(({ id, strength }) => stored.has(id) && Number(strength) > 0)
    .map(({ id, strength }) => ({ id, strength: Math.min(1, Number(strength)) }));
  if (makeup.length) {
    look.makeup = makeup;
  }
  return look;
};
const fromScript = (given: GivenValues = {}) => valuesOf({ ...given, ...(given.years != null ? { age: ageOf(given.years) } : {}) });

/** s3d.human – a human group standing at `at` (default the origin), facing −y; returns it */
export const human = (api: ScriptApi, given: GivenValues = {}, opts: { at?: Pt; name?: string } = {}): GroupHandle => {
  const values = fromScript(given);
  const modifiers = keepModifiers(given.modifiers, knownNow());
  const look = keepLook(given.look);
  const clothes = keepClothes(given.clothes);
  const proxy = keepProxy(given.proxy);
  const rig = given.rig ? true : undefined;
  const muscles = rig && given.muscles ? true : undefined;
  const hair = keepHair(given.hair);
  dataNow();
  lookNow(look, skinOf(values));
  libraryTargetsNow(modifiers);
  clothesNow(clothes);
  proxyNow(proxy);
  if (rig) {
    rigNow();
  }
  const group = api.group(opts.name ?? t('humans.name'), (inner) =>
    buildBody(api, inner.ents, values, modifiers, look, clothes, proxy, rig ? { keep: new Map() } : undefined, muscles, hair),
  );
  pluginContext().data.set(group.inst.definition, { values, modifiers, look, clothes, hair, proxy, rig, muscles } satisfies HumanStore);
  if (rig) {
    markRig(group.inst, true);
  }
  return opts.at ? group.move(opts.at) : group;
};

/** s3d.humanMhm – a human from the text of a MakeHuman .mhm file (its body; clothes, skin … come later); returns it */
export const humanMhm = (api: ScriptApi, text: string, opts: { at?: Pt; name?: string } = {}): GroupHandle => {
  const read = fromMhm(String(text ?? ''));
  return human(api, { ...read.values, modifiers: read.modifiers }, { name: read.name || undefined, ...opts });
};

/** an instance anywhere in the model by its id */
export const findInstance = (root: Entities, id: number): Instance | null => {
  for (const instance of root.instances.values()) {
    if (instance.id === id) {
      return instance;
    }
    const found = findInstance(instance.definition.entities, id);
    if (found) {
      return found;
    }
  }
  return null;
};

/** s3d.humanRebuild – the human of instance `id` shaped again with `given` values (the rest kept); returns them */
export const humanRebuild = (api: ScriptApi, id: number, given: GivenValues = {}): HumanValues => {
  const instance = findInstance(api.editor.model.root, id);
  const store = instance && humanOf(instance);
  if (!instance || !store) {
    throw new Error(t('humans.errors.notHuman'));
  }
  const values = fromScript({ ...store.values, ...given });
  const modifiers = keepModifiers({ ...store.modifiers, ...given.modifiers }, knownNow());
  const look = keepLook(given.look ? { ...store.look, ...given.look } : store.look);
  const clothes = keepClothes(given.clothes ?? store.clothes);
  // null takes a proxy off again, undefined keeps it
  const proxy = keepProxy(given.proxy === undefined ? store.proxy : given.proxy);
  const rig = (given.rig ?? store.rig) ? true : undefined;
  const muscles = rig && (given.muscles ?? store.muscles) ? true : undefined;
  // null takes the hair off; another style or beard comes with its own settings, colour and face stay
  const sameStyle = !given.hair?.style || given.hair.style === store.hair?.style;
  const worn = store.hair && {
    ...(sameStyle
      ? store.hair
      : { colour: store.hair.colour, beard: store.hair.beard, beardLength: store.hair.beardLength, brows: store.hair.brows }),
    ...((given.hair?.beard ?? store.hair.beard) === store.hair.beard ? {} : { beardLength: undefined }),
  };
  const hair = given.hair === undefined ? store.hair : keepHair(given.hair && { ...worn, ...given.hair });
  lookNow(look, skinOf(values));
  libraryTargetsNow(modifiers);
  clothesNow(clothes);
  proxyNow(proxy);
  if (rig) {
    rigNow();
  }
  // the bones' keys, limits and partners stay when the body is shaped again
  const keep = keptBones(instance.definition.entities);
  const fresh = api.group(instance.definition.name, (inner) =>
    buildBody(api, inner.ents, values, modifiers, look, clothes, proxy, rig ? { keep } : undefined, muscles, hair),
  );
  // the new body goes into the human's own definition: it keeps its place, its name and its copies
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  api.editor.model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, { values, modifiers, look, clothes, hair, proxy, rig, muscles } satisfies HumanStore);
  if (rig !== store.rig) {
    markRig(instance, !!rig);
  }
  return values;
};

/** s3d.humanToMhm – the human of instance `id` as the text of an .mhm file */
export const humanToMhm = (api: ScriptApi, id: number): string => {
  const instance = findInstance(api.editor.model.root, id);
  const store = instance && humanOf(instance);
  if (!instance || !store) {
    throw new Error(t('humans.errors.notHuman'));
  }
  return toMhm(instance.name || instance.definition.name, store.values, store.modifiers ?? {});
};

/** s3d.humanLook – skin, eyes and make-up of the human of instance `id` (the rest of its look kept); returns the look */
export const humanLook = (api: ScriptApi, id: number, look: Look = {}): Look => {
  humanRebuild(api, id, { look });
  const instance = findInstance(api.editor.model.root, id);
  return (instance && humanOf(instance)?.look) ?? {};
};

/** the look's materials made ahead – the panel calls it before it runs the script */
export const prepareHumanLook = (store: HumanStore, look: Look) => prepareLook(keepLook({ ...store.look, ...look }), skinOf(store.values));

/** s3d.humanWear – what the human of instance `id` wears, as a list of library ids (replacing the old one); returns it */
export const humanWear = (api: ScriptApi, id: number, clothes: string[] = []): string[] => {
  humanRebuild(api, id, { clothes: Array.isArray(clothes) ? clothes : [] });
  const instance = findInstance(api.editor.model.root, id);
  return (instance && humanOf(instance)?.clothes) ?? [];
};

/**
 * s3d.humanHair – hair for the human of instance `id`, grown from a style and settings (those given change, the rest
 * stays; null takes it off); returns all its settings
 */
export const humanHair = (api: ScriptApi, id: number, hair: Partial<Hair> | null = {}): Hair | null => {
  humanRebuild(api, id, { hair });
  const instance = findInstance(api.editor.model.root, id);
  return (instance && humanOf(instance)?.hair) ?? null;
};

/** s3d.humanRig – a skeleton for the human of instance `id` (false takes it off again); returns whether it has one */
export const humanRig = (api: ScriptApi, id: number, on = true): boolean => {
  humanRebuild(api, id, { rig: !!on });
  const instance = findInstance(api.editor.model.root, id);
  return !!(instance && humanOf(instance)?.rig);
};

/**
 * s3d.humanMuscles – the muscles of the human of instance `id` with a skeleton, drawn under a see-through skin and
 * bending with it (false takes them off again); returns each one's names, region, side, bones and length at rest (m)
 */
export const humanMuscles = (api: ScriptApi, id: number, on = true) => {
  const instance = findInstance(api.editor.model.root, id);
  if (instance && humanOf(instance) && !humanOf(instance)!.rig) {
    throw new Error(t('humans.errors.noRig'));
  }
  humanRebuild(api, id, { muscles: !!on });
  return on ? lastMuscles!.made.list.map((entry) => ({ ...entry })) : [];
};

/** s3d.humanProxy – another topology for the human of instance `id`: a proxy from the library, null for the base mesh */
export const humanProxy = (api: ScriptApi, id: number, proxy: string | null = null): string | null => {
  humanRebuild(api, id, { proxy });
  const instance = findInstance(api.editor.model.root, id);
  return (instance && humanOf(instance)?.proxy) ?? null;
};

/**
 * s3d.humanTarget – how much of a library target (an animal shape, an ear, a nose …) the human of instance `id` takes,
 * 0…1 (0 takes it off); returns the amount kept
 */
export const humanTarget = (api: ScriptApi, id: number, target: string, amount = 1): number => {
  const mod = LIBRARY_PREFIX + String(target);
  if (!knownNow().has(mod)) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  humanRebuild(api, id, { modifiers: { [mod]: Number(amount) } });
  const instance = findInstance(api.editor.model.root, id);
  return (instance && humanOf(instance)?.modifiers?.[mod]) ?? 0;
};
