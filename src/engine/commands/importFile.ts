// Opening and importing files: own formats, converted SketchUp files and plugin importers.
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { sceneToEntities, timelineOf } from '../importMesh';
import { joinLines, partLines } from '../importLines';
import { shiftKeys } from '../importRig';
import { readPointers } from '../gltfPointers';
import { cameraTracks } from '../importCameras';
import { lightTracks } from '../importLights';
import { sunTracks } from '../importSun';
import { lookTracks } from '../importLooks';
import { companionLoading } from '../companionFiles';
import type { Editor } from '../editor';
import { newId, type Definition } from '../../core/model';
import type { PlaceTool } from '../../tools/place';
import { pluginImporters, type LoadedScene } from '../../plugins/fileFormats';
import { writeData } from '../../plugins/pluginData';
import { rememberProject } from '../projects';
import { IMAGE_EXTS, importImage } from './importImage';
import { modelHasWork, openModel, openNewTab } from '../modelTabs';
import { t } from '../../i18n';

/** Import mesh files as a component made of faces (coplanar triangles merged). */
/** File extensions the app reads itself; further formats come from plugins (built-in "Importformate": FBX, DAE, 3DS, .blend …). */
export const IMPORT_EXTS = ['skp', 'obj', 'stl', 'glb', 'gltf'];

/** Sends a .skp file to the local converter and returns the resulting .glb. */
const convertLocally = async (ext: 'skp', file: File): Promise<ArrayBuffer> => {
  let response: Response;
  try {
    response = await fetch(`/__convert?from=${ext}`, { method: 'POST', body: file });
  } catch {
    throw new Error(t('import.converterUnreachable'));
  }
  if (response.status === 404) {
    throw new Error(t('import.needsLocalServer'));
  }
  if (response.status === 503) {
    // the local server has no SketchUp SDK – what it says about that is for developers
    throw new Error(t('import.skpNeedsSdk'));
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? t('import.conversionFailed', { status: response.status }));
  }
  return response.arrayBuffer();
};

/** glTF loader that also reads meshoptimizer-compressed files (EXT_meshopt_compression – Tripo, gltfpack …) */
const gltfLoader = (manager?: THREE.LoadingManager) => new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);

/** its scene, with the motions where three.js keeps them */
const gltfScene = async ({ scene, animations, parser }: Awaited<ReturnType<GLTFLoader['parseAsync']>>) => {
  await readPointers(parser, scene, animations);
  scene.animations = animations;
  return scene;
};

/**
 * Loads a foreign 3D file into a three.js scene.
 * upY: the scene comes Y-up and must be turned to our Z-up; scale: known unit factor to metres (null = guess).
 * `companions`: the files that came with it (.mtl, .bin, pictures) – found by the names the file gives.
 */
const loadForeign = async (ext: string, file: File, companions?: File[]): Promise<LoadedScene> => {
  const files = companionLoading(companions);
  try {
    return await readForeign(ext, file, files);
  } finally {
    await files.settled();
  }
};

const readForeign = async (ext: string, file: File, files: ReturnType<typeof companionLoading>): Promise<LoadedScene> => {
  const buf = () => file.arrayBuffer(),
    txt = () => file.text();
  switch (ext) {
    case 'obj': {
      const text = await txt();
      const loader = new OBJLoader();
      // its materials and their pictures, when the .mtl came along
      const mtl = /^mtllib\s+(.+?)\s*$/m.exec(text)?.[1];
      const mtlFile = mtl && (files.find(mtl) ?? files.find(mtl.split(/\s+/)[0]));
      if (mtlFile) {
        const materials = new MTLLoader(files.manager).parse(await mtlFile.text(), '');
        materials.preload();
        for (const material of Object.values(materials.materials) as THREE.MeshPhongMaterial[]) {
          // a grey beside a picture is a left-over of the program (0.588 from 3ds Max, 0.8 from Blender), no tint
          if (material.map && Math.max(...material.color.toArray()) - Math.min(...material.color.toArray()) < 1e-3) {
            material.color.set('#ffffff');
          }
        }
        loader.setMaterials(materials);
      }
      return { object: joinLines(loader.parse(partLines(text))), upY: true, scale: null };
    }
    case 'stl': {
      // STL has no unit; 3D printing and SketchUp write millimetres – only a part under a millimetre then is in metres
      const geometry = new STLLoader().parse(await buf());
      geometry.computeBoundingBox();
      const size = geometry.boundingBox!.getSize(new THREE.Vector3());
      return { object: new THREE.Mesh(geometry), upY: false, scale: Math.max(size.x, size.y, size.z) < 1 ? 1 : 0.001 };
    }
    case 'glb':
      return { object: await gltfScene(await gltfLoader(files.manager).parseAsync(await buf(), '')), upY: true, scale: 1, tints: true };
    // a .gltf with its .bin and pictures beside it
    case 'gltf':
      return { object: await gltfScene(await gltfLoader(files.manager).parseAsync(await txt(), '')), upY: true, scale: 1, tints: true };
    // SketchUp files are converted to glTF by the local converter (tools/convertBridge.ts + SketchUp SDK)
    // (tools/skp/skp2glb.py writes Z-up in metres, like SketchUp itself)
    case 'skp':
      return { object: (await gltfLoader().parseAsync(await convertLocally('skp', file), '')).scene, upY: false, scale: 1 };
  }
  throw new Error(t('import.unsupported', { ext }) + (pluginImporters.has('fbx') ? '' : ` ${t('import.morePlugin')}`));
};

export interface ImportOptions {
  onCreated?: (definition: Definition) => void;
  place?: boolean;
  /** the user opened the file: with work in the model, ask whether it goes into a new model or into this one */
  ask?: boolean;
  /** files picked or dropped with it – its .mtl, .bin and pictures */
  companions?: File[];
}

/** where a file goes: a new model (a tab of its own, the one shown stays as it is) or this one – null: cancelled */
const askWhere = async (editor: Editor, name: string) => {
  if (!modelHasWork(editor)) {
    return 'here';
  }
  const choice = await editor.choose(t('import.where.title', { name }), t('import.where.text'), [
    { id: 'here', label: t('import.where.here') },
    { id: 'new', label: t('import.where.new') },
  ]);
  if (choice === 'new') {
    openNewTab(editor, name.replace(/\.[^.]+$/, ''));
  }
  return choice;
};

/**
 * opens a file; what the parsers throw on a broken file ("Invalid typed array length") becomes a sentence.
 * `options.onCreated` runs inside the import's undo step with the new component, and `options.place` lets the user place it with the
 * mouse instead of putting it on the origin – neither for formats a plugin imports itself or for a model file.
 */
export const importFile = async (editor: Editor, file: File, options: ImportOptions = {}) => {
  try {
    await importFileUnchecked(editor, file, options);
  } catch (error) {
    if (
      error instanceof TypeError ||
      error instanceof RangeError ||
      error instanceof SyntaxError ||
      /THREE\./.test(String((error as Error)?.message))
    ) {
      console.error(error);
      throw new Error(t('import.unreadable', { name: file.name }));
    }
    throw error;
  }
};

const importFileUnchecked = async (editor: Editor, file: File, { onCreated, place, ask, companions }: ImportOptions) => {
  const ext = file.name.split('.').pop()!.toLowerCase();
  const pluginImporter = pluginImporters.get(ext);
  // a 3D file (not a model file, not a picture to trace): asked first where it goes, nothing is overwritten
  const isGeometry = ext !== 'json' && ext !== 'max' && !IMAGE_EXTS.includes(ext);
  if (ask && isGeometry && !(await askWhere(editor, file.name))) {
    return;
  }
  if (pluginImporter?.import) {
    await pluginImporter.import(file, editor);
    editor.invalidate();
    return;
  }
  // a picture: a component with the picture on one face, to trace over
  if (IMAGE_EXTS.includes(ext)) {
    await importImage(editor, file, { onCreated, place });
    return;
  }
  if (ext === 'json') {
    const json = JSON.parse(await file.text());
    if (typeof json.format === 'string' && json.format.startsWith('shap3d/')) {
      // already open: its tab; else asked whether it replaces the model shown or gets a tab of its own
      if (await openModel(editor, json, file.name.replace(/\.(shap3d|formwerk|suv)\.json$|\.json$/i, ''))) {
        void rememberProject(editor);
      }
      return;
    }
    throw new Error(t('import.unknownJson'));
  }
  if (ext === 'max') {
    throw new Error(t('import.maxFile'));
  }
  // plugins may only read the file (loadScene) – the conversion below is the same for every format
  const {
    object: obj,
    upY,
    scale: fixedScale,
    tints,
    leftOut,
  } = pluginImporter?.loadScene ? await pluginImporter.loadScene(file, companions) : await loadForeign(ext, file, companions);
  // unit guess for formats without reliable units (cm/mm are common in FBX and 3DS)
  let scale = fixedScale ?? 1,
    unitNote = '';
  if (fixedScale == null) {
    // no unit in the file: objects bigger than 100 units are almost always modelled in cm (or mm)
    obj.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
    const big = Math.max(size.x, size.y, size.z);
    if (big > 10000) {
      scale = 0.001;
      unitNote = ` (${t('import.detectedMillimetres')})`;
    } else if (big > 100) {
      scale = 0.01;
      unitNote = ` (${t('import.detectedCentimetres')})`;
    }
  } else if (ext === 'stl' && fixedScale === 0.001) {
    unitNote = ` (${t('units.millimetres')})`;
  } else if (ext === 'fbx' && Math.abs(fixedScale - 1) > 1e-6) {
    unitNote =
      fixedScale === 0.01
        ? ` (${t('units.centimetres')})`
        : fixedScale === 0.001
          ? ` (${t('units.millimetres')})`
          : Math.abs(fixedScale - 0.0254) < 1e-6
            ? ` (${t('units.inches')})`
            : '';
  }
  // our world is Z-up in metres
  const conv = new THREE.Matrix4().makeScale(scale, scale, scale);
  if (upY) {
    conv.premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  }
  const base = file.name.replace(/\.[^.]+$/, '');
  // the faces are made in a worker – the app stays usable meanwhile
  const statusBefore = editor.ui.status;
  editor.ui.status = t('statusbar.building');
  const info = await sceneToEntities(obj, editor.model, conv, base, { tints }).finally(() => {
    editor.ui.status = statusBefore;
  });
  const [motion] = info.motions;
  let toPlace: Definition | undefined;
  editor.commit('undo.import', () => {
    const root = info.build();
    if (!root.edges.size && !root.instances.size) {
      throw new Error(t('import.noFaces'));
    }
    // put it on the ground, centred on the origin
    const box = root.bounds();
    const shift = new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -(box.min.y + box.max.y) / 2, -box.min.z);
    for (const vertex of root.vertices.values()) {
      vertex.position.applyMatrix4(shift);
    }
    root.invalidateHash();
    for (const instance of root.instances.values()) {
      instance.matrix.premultiply(shift);
      shiftKeys(instance, new THREE.Vector3().setFromMatrixPosition(shift));
    }
    const def = editor.model.newDefinition(editor.model.uniqueDefName(base), true, root);
    onCreated?.(def);
    const moved = (point: number[]) => new THREE.Vector3().fromArray(point).applyMatrix4(shift).toArray();
    const lights = place ? [] : info.lights;
    const flying = place ? [] : info.cameras.flatMap(({ name, states }) => (states ? [{ name, states }] : []));
    const sun = place ? null : info.sun;
    if (sun) {
      Object.assign(editor.model.settings, sun.settings);
    }
    if (motion || lights.length || flying.length || info.looks.size || sun?.states) {
      const timeline = timelineOf(editor.model);
      const by = new THREE.Vector3().setFromMatrixPosition(shift);
      const cameras = flying.map(({ name, states }, number) => ({
        id: newId(),
        name: name || t('scenes.defaultName', { number: number + 1 }),
        tracks: cameraTracks(states, by, timeline.start),
      }));
      // the film is seen through the first one, unless it has its shots already
      const [seen] = timeline.shots.length ? [] : cameras;
      const shots = seen ? [{ id: newId(), name: seen.name, frame: timeline.start, camera: seen.id }] : timeline.shots;
      const made = lights.map((light, number) => ({
        id: newId(),
        name: light.name || t('import.light', { number: number + 1 }),
        kind: light.kind,
        range: light.states[0].range,
        angle: light.states[0].angle,
        shadow: false,
        tracks: lightTracks(light, by, timeline.start),
      }));
      // a new timeline without a motion gets the length of an empty one
      const lengths = [
        ...[...lights, ...flying].map(({ states }) => states.length),
        sun?.states?.length ?? 0,
        ...[...info.looks.values()].map((look) => Object.values(look)[0].length),
      ];
      const last = Math.max(motion?.end ?? 0, ...lengths.map((length) => timeline.start + length - 1));
      const looks = Object.fromEntries([...info.looks].map(([name, look]) => [name, { tracks: lookTracks(look, timeline.start) }]));
      const end = last > timeline.start ? Math.max(timeline.end, last) : timeline.end > timeline.start ? timeline.end : 120;
      writeData(editor, 'animation', null, {
        ...timeline,
        end,
        cameras: [...timeline.cameras, ...cameras],
        shots,
        ...(sun?.states && { sun: { tracks: sunTracks(sun.states, timeline.start) } }),
        lights: [...timeline.lights, ...made],
        materials: { ...timeline.materials, ...looks },
      });
    }
    if (place) {
      // shortcut: placed by hand, the file's cameras and lights would miss it – they come only when it lies where the import puts it
      toPlace = def;
      return;
    }
    // the file's cameras as scenes, moved with the model
    for (const camera of info.cameras) {
      editor.model.scenes.push({
        id: newId(),
        name: camera.name || t('scenes.defaultName', { number: editor.model.scenes.length + 1 }),
        camera: { position: moved(camera.position), target: moved(camera.target), fov: camera.fov, ortho: camera.ortho },
      });
    }
    const inst = editor.entities.addInstance(def, new THREE.Matrix4(), '');
    editor.select([{ kind: 'instance', id: inst.id }]);
  });
  const counts = [t('import.triangles', { count: info.triangles })];
  if (info.lines) {
    counts.push(t('import.lines', { count: info.lines }));
  }
  if (info.linesSkipped) {
    counts.push(t('import.linesSkipped', { count: info.linesSkipped }));
  }
  if (info.groups) {
    counts.push(t('import.groups', { count: info.groups }));
  }
  if (info.materials) {
    counts.push(t('import.materials', { count: info.materials }));
  }
  if (info.bones) {
    counts.push(t('import.bones', { count: info.bones }));
  }
  if (motion) {
    counts.push(t(info.motions.length > 1 ? 'import.motions' : 'import.motion', { name: motion.name, count: info.motions.length }));
  }
  if (info.simplifiedFrom) {
    counts.push(t('import.simplified', { count: info.simplifiedFrom }));
  }
  const coarser = info.coarser + (leftOut?.coarser ?? 0);
  if (coarser) {
    counts.push(t('import.coarser', { count: coarser }));
  }
  if (leftOut?.hidden) {
    counts.push(t('import.hidden', { count: leftOut.hidden }));
  }
  if (leftOut?.unread) {
    counts.push(t('import.unread', { count: leftOut.unread }));
  }
  if (info.collision) {
    counts.push(t('import.collision', { count: info.collision }));
  }
  if (info.cameras.length && !toPlace) {
    counts.push(t('import.cameras', { count: info.cameras.length }));
  }
  if (info.lights.length && !toPlace) {
    counts.push(t('import.lights', { count: info.lights.length }));
  }
  if (info.sun && !toPlace) {
    counts.push(t('import.sun'));
  }
  editor.toast(
    `${file.name}${unitNote}: ${counts.join(', ')}` + (info.skipped ? ` – ${t('import.skipped', { count: info.skipped })}` : ''),
  );
  if (toPlace) {
    (editor.tools.get('place') as PlaceTool).start(toPlace);
    return;
  }
  editor.zoomExtents();
};

/** what only comes along with a 3D file */
export const COMPANION_EXTS = ['mtl', 'bin', 'tga'];

/**
 * Several files picked or dropped at once: the 3D file among them is imported, the others (.mtl, .bin, pictures) are
 * what it asks for. Pictures alone: the first one, to trace over.
 */
export const importFiles = (editor: Editor, files: File[], options: ImportOptions = {}) => {
  const extOf = (file: File) => file.name.split('.').pop()!.toLowerCase();
  const main =
    files.find((file) => !COMPANION_EXTS.includes(extOf(file)) && !IMAGE_EXTS.includes(extOf(file))) ??
    files.find((file) => !COMPANION_EXTS.includes(extOf(file))) ??
    files[0];
  return importFile(editor, main, { ...options, companions: files.filter((file) => file !== main) });
};
